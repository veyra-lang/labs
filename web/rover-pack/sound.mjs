// Sound: the motors, the turbines and the mix.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
//
// sound/motors.vey makes the motors and tire contact on the audio thread, engines.mjs
// says what each engine is, crank.mjs what it does between two frames, rack.mjs
// brings the numbers there. The game keeps its suspension and collision effects.
import { button, soundLab } from './sound-lab.mjs'
import { library } from './sound/presets.mjs'
import { crank } from './sound/crank.mjs'
import { onRoom, play } from './sound/cues.mjs'
import { engineOf } from './sound/engines.mjs'
import { rack as makeRack } from './sound/rack.mjs'
import { contact, edge, footprint } from './sound/road.mjs'
import { audience, spatial } from './sound/spatial.mjs'
import { soundMap, laboratory, roomState } from './sound/locations.mjs'
import { roomReturn } from './sound/return.mjs'
import { preview } from './sound/preview.mjs'
import { displayEngine } from './sound/ignition.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/** The top speed of a loadout of the old garage, for builds that do not say it. */
function oldTop(loadout = {}) {
  const h = 0.82 + 0.36 * (loadout.gear ?? 0.5)
  return [8.98, 8.52, 10.64][loadout.motor | 0] * h * (loadout.tires === 3 ? 0.862 : 1)
}

export function sound(host, pack) {
  const effects = pack.sound // the cues of radio.mjs
  const saving = () => pack.profile?.touch?.saver || (pack.perf?.level ?? 1) < 0.7
  const phone = () => pack.touch?.handheld
  const seats = () => (saving() ? 3 : phone() ? 4 : 7)
  const rack = makeRack({ full: () => (saving() ? 1 : phone() ? 2 : 3) })
  const heard = audience()
  const book = library(pack.garage?.store)
  pack.reloadSounds = () => {
    const next = library(pack.garage.store)
    book.slots.splice(0, book.slots.length, ...next.slots)
    for (const key of Object.keys(book.tones)) delete book.tones[key]
    Object.assign(book.tones, next.tones)
  }
  const riders = [] // per rover: its crank and what the ear needs
  let grid = null
  let pedal = 0
  let desk = null
  let trial = null
  let road = null
  const space = roomState()
  const garage = laboratory('garage', 0, 0.17, 1.65)
  const listener = {}
  const live = () => !!(road && host.race())
  const soundsInRoom = new Set(['horn', 'ship', 'duck', 'knock', 'burner', 'launch', 'fit'])
  function shade(car, b) {
    if (!road || !Number.isFinite(car.s)) return
    const distance = clamp((b.distance - 3) / 12)
    const crossing = Math.abs(space.cover - road.coverAt(car.s)) * distance
    // A car beyond the portal loses its treble first. Retain a clear
    // throttle and tyre attack on the camera target at short range.
    b.hz *= 1 - 0.61 * crossing
    b.gain *= 1 - 0.35 * crossing + 0.07 * space.cover * distance
  }
  function venue(context, bus) {
    master(context)
    const current = desk
    const tap = context.createGain()
    // The native race signal has not passed its own compressor yet.
    tap.gain.value = 0.58
    bus.race.connect(tap).connect(current.room.input)
    return {
      update() {},
      pause() {
        current.room.reset()
      },
      dispose() {
        tap.disconnect()
        current.room.dispose()
      },
    }
  }
  function acoustics(car) {
    if (!desk || !road || !car) return
    const m = host.stage()?.camera?.matrixWorld?.elements
    if (m) {
      listener.x = m[12]
      listener.y = m[13]
      listener.z = m[14]
      listener.matrix = m
    }
    road.sample(car, m ? listener : null, space)
    desk.room.update(space, !host.settings().muted)
  }

  function riderOf(i) {
    const race = host.race()
    if (race !== grid) {
      grid = race
      riders.length = 0
    }
    let r = riders[i]
    const loadout = race?.players?.[i]?.loadout
    if (!r || r.loadout !== loadout) {
      const build = loadout?.build ?? { engine: 'electric', turbine: 1 }
      r = riders[i] = {
        loadout,
        build,
        crank: crank(build),
        top: { gear: undefined, top: oldTop(loadout) },
        where: { gain: 1, far: 3, ground: 0.0008, spin: 0, burn: 0, lite: 0, patch: footprint() },
        jet: build.turbine | 0,
        blip: 0.4 + i * 0.31,
        slot: -1,
      }
      if (race && !race.results && race.countdown > 1.2) r.crank.start(0.15 + ((i * 7) % 6) * 0.22)
    }
    return r
  }

  /** What a rover that waits for the green light does with its throttle. */
  function waiting(i, race, r, time) {
    if (race.countdown <= 0 || race.results) return undefined
    if (i === race.me) return pedal
    // The others play with the throttle, more and more towards the start.
    const t = race.countdown + r.blip
    const beat = t * (0.9 + 0.13 * (i % 3))
    const on = beat - Math.floor(beat)
    void time
    return race.countdown < 0.5 ? 0.55 : on < 0.24 && race.countdown < 4 ? 0.45 + 0.1 * (i % 4) : 0
  }

  function ride(cars, time, dt) {
    const race = host.race()
    if (!race?.players) return
    const actual = race.results ? null : race.local?.actual
    for (let i = 0; i < cars.length; i++) {
      // Even before the worklet is ready, a mass start only needs the
      // engines around the listener, plus the driver being followed.
      if (i !== race.me && (rack.ready || cars.length > 31) && !heard.has(i)) continue
      const car = cars[i]
      const r = riderOf(i)
      const motor = actual?.motor?.(i)
      // A race that drives without the builds has no gears for this engine.
      r.top.gear = motor && motor.id === r.build.engine ? motor.gear : undefined
      if (motor?.top) r.top.top = motor.top
      r.crank.step(dt, car, r.top, race.countdown > 0 ? waiting(i, race, r, time) : undefined)
      const jet = pack.parts?.turbine?.(i)
      const burns = car.boost > 0 && r.jet ? 1 : 0
      const ease = 1 - Math.exp(-dt * (burns ? 7 : 1.2))
      r.where.spin = jet?.spin ?? r.where.spin + (burns - r.where.spin) * ease
      r.where.burn = r.jet ? (jet ? jet.burn : burns) : 0
      if (burns && !r.burns && i === race.me && !rack.ready) pack.cue?.('burner')
      r.burns = burns
      if (!r.jet) r.where.spin = 0
      const tone = book.tones[r.crank.engine.id]
      r.where.body = (tone?.body ?? 0) / 100
      r.where.edge = (tone?.edge ?? 0) / 100
      r.where.crackle = (tone?.crackle ?? 0) / 100
      const faults = pack.smash?.view?.rovers[i]?.model?.kit?.faults
      const damage = faults?.damage
      r.where.hurt = damage?.engine ?? 0
      r.where.vane = Math.max(damage?.left ?? 0, damage?.right ?? 0)
      const burst = faults?.jet ?? 0
      if (burst > 0.2 && !(r.flash > 0.2) && r.slot >= 0) rack.bang(r.slot, 0.65 + burst * 0.74)
      r.flash = burst
    }
  }

  const effectsOf = pack.effects
  pack.effects = (cars, me, time, dt) => {
    acoustics(cars[me])
    ride(cars, time, dt)
    return effectsOf(cars, me, time, dt)
  }
  const inputOf = pack.input
  pack.input = (race, input) => {
    pedal = clamp(input.throttle || 0)
    return inputOf(race, input)
  }

  /**
   * The motor of one rover for the sound code of the game: it makes one when a
   * rover comes near and stops it when it is gone. `to` is a node that already
   * has the volume of motors and the place in the room.
   */
  function motor(context, to, loadout, i, roadTo, focus) {
    const fuel = !engineOf(loadout?.build).electric
    let slot = -1
    let gone = false
    let previous = null,
      next = 0,
      shift = 0
    return {
      fuel,
      /** How much of the recorded motor of the game stays. */
      get bed() {
        return slot < 0 || !rack.ready ? 1 : fuel ? 0 : 0.3
      },
      get roadBed() {
        return slot >= 0 && rack.ready ? 0.18 : 1
      },
      update(car, ear, doppler = 1, dt = 1 / 60) {
        const r = riderOf(i)
        const w = r.where
        w.roadTo = roadTo
        w.focus = focus
        const t = (host.race()?.race?.tick ?? 0) / 120
        contact(w.patch, car, pack.weather?.race, t, loadout?.tires, dt)
        w.patch.speed *= doppler
        const x = car.x - ear.x
        const y = car.y + 0.23 - ear.y
        const z = car.z - ear.z
        const flat = Math.sqrt(x * x + z * z)
        w.far = Math.sqrt(flat * flat + y * y)
        // The second way to the ear goes over the road.
        const tall = clamp(ear.y - car.y, 0.4, 6)
        w.ground =
          (Math.sqrt(flat * flat + (tall + 0.3) ** 2) -
            Math.sqrt(flat * flat + (tall - 0.3) ** 2)) /
          343
        if (slot < 0 && rack.ready && !gone) slot = rack.take(r, r.build, to, r.crank.at, w)
        if (slot >= 0) {
          r.slot = slot
          if (focus && roadTo) {
            const hit = edge(w.patch)
            const now = context.currentTime
            if (hit && previous !== hit && now > next) {
              play(context, roadTo, hit)
              next = now + 0.24
            }
            if (r.crank.at.shift > 0.4 && shift <= 0.4) play(context, to, 'clutch')
            previous = hit
            shift = r.crank.at.shift
          }
          rack.set(slot, r.crank.at, w)
        }
      },
      stop() {
        gone = true
        if (slot >= 0) rack.drop(slot, to)
        if (riders[i]?.slot === slot) {
          riders[i].slot = -1
          riders[i].where.roadTo = null
        }
        slot = -1
      },
    }
  }

  /** Everything meets here: the game, the music, the effects. Nothing clips. */
  function master(context) {
    if (desk?.context === context) return desk.input
    desk?.room.dispose()
    const input = context.createGain()
    const guard = context.createDynamicsCompressor()
    guard.threshold.value = -4
    guard.knee.value = 3
    guard.ratio.value = 18
    guard.attack.value = 0.002
    guard.release.value = 0.09
    const trialBus = context.createGain()
    trialBus.connect(input)
    // The browser lifts the output of a compressor; this takes the lift back.
    const trim = context.createGain()
    trim.gain.value = 0.77
    // What is still too high after that bends softly instead of being cut.
    const bend = context.createWaveShaper()
    bend.curve = Float32Array.from({ length: 4097 }, (_, k) => {
      const x = (k / 2048 - 1) * 2
      const a = Math.abs(x)
      return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28))
    })
    const half = context.createGain()
    half.gain.value = 0.5
    input.connect(guard).connect(trim).connect(half).connect(bend).connect(context.destination)
    const game = context.createGain()
    game.connect(input)
    // The effects of the game itself: clicks, starting lamps, its horn.
    const effects = context.createGain()
    effects.connect(input)
    const acoustics = roomReturn(
      context,
      input,
      saving() || phone() || host.stage?.()?.quality === 0,
    )
    trialBus.connect(acoustics.input)
    const impacts = context.createGain()
    impacts.connect(input)
    impacts.connect(acoustics.input)
    const physical = context.createGain()
    physical.connect(impacts)
    desk = {
      context,
      input,
      guard,
      trialBus,
      game,
      effects,
      until: 0,
      room: acoustics,
      impacts,
      physical,
    }
    onRoom(context, room)
    return input
  }
  /** Motors and road step back to `left` of their loudness for some seconds. */
  function room(at, left, seconds) {
    if (!desk) return
    const gain = desk.game.gain
    at = Math.max(at, desk.context.currentTime)
    const end = Math.max(desk.until, at + seconds)
    desk.until = end
    gain.cancelScheduledValues(at)
    gain.setTargetAtTime(left, at, 0.012)
    gain.setTargetAtTime(1, end, 0.14)
  }
  /** Motors, wheels, road and wind of the game. */
  function game(context) {
    master(context)
    return desk.game
  }
  function level() {
    if (!desk) return
    const s = host.settings()
    desk.trialBus.gain.setTargetAtTime(
      s.muted ? 0 : (s.motors ?? 0.78) * 0.9,
      desk.context.currentTime,
      0.02,
    )
    if (s.muted) desk.room.mute()
    desk.physical.gain.setTargetAtTime(
      s.muted ? 0 : (s.effects ?? 0.77) * 0.62,
      desk.context.currentTime,
      0.02,
    )
    desk.effects.gain.setTargetAtTime(
      s.muted ? 0 : (s.effects ?? 0.77) * 0.62,
      desk.context.currentTime,
      0.02,
    )
  }

  const display = displayEngine(
    host,
    pack,
    rack,
    () => desk,
    build => book.tones[engineOf(build).id],
    () => {
      trial?.cut()
      trial = null
      level()
      desk?.room.update(garage, true)
    },
  )
  pack.sound = Object.assign(
    context => {
      master(context)
      level()
      void rack.wake(context).then(() => display.wake(context))
      effects?.(context)
    },
    {
      master,
      display,
      game,
      /** For a hard hit: room(0.7, 0.15) lets it through the roar. */
      room: (left, seconds) => room(0, left, seconds),
      motor,
      venue,
      spatial: (context, to, headphones) => spatial(context, to, headphones, shade),
      shelter: () => (road ? space.cover : pack.weather?.now?.inside ? 1 : 0),
      field: () => ({ kind: desk?.room.kind ?? 'dry', ...space }),
      impacts(context) {
        master(context)
        return desk.impacts
      },
      button,
      audience(cars, me, ear, dt) {
        // Advance once per frame, even when car zero is out of earshot.
        pack.perf?.audience?.()
        heard.select(cars, me, ear, seats(), dt, pack.perf?.crowd?.time)
      },
      hear: heard.has,
      rolling: i => rack.ready && (riders[i]?.slot ?? -1) >= 0,
      send: () => rack.send(),
      /** An effect of the game itself: a click, a starting lamp, the horn. */
      cue(context, to, samples, name, at) {
        level()
        return play(
          context,
          soundsInRoom.has(name) ? desk.physical : desk.effects,
          name,
          undefined,
          at,
          samples && { shot: (_, ...all) => samples.shot(to, ...all) },
        )
      },
      ride,
      /** The rev counter of a rover in the race. */
      tach: i => riderOf(i).crank.at,
      preview(build, how) {
        display.stop()
        trial?.cut()
        level()
        desk?.room.update(garage, !host.settings().muted)
        return (trial = preview(rack, () => desk?.trialBus, build, {
          ...how,
          tone: book.tones[engineOf(build).id],
        }))
      },
      rack,
    },
  )
  if (pack.acts && host.ui) soundLab(host, pack, book)
  const beginOf = pack.begin
  pack.begin = race => {
    display.stop()
    trial?.stop()
    heard.reset()
    pedal = 0
    return beginOf(race)
  }
  const unmount = pack.unmount
  pack.unmount = () => {
    desk?.room.reset()
    road = null
    grid = null
    riders.length = 0
    heard.reset()
    unmount?.()
  }
  // The flame and its bang belong together.
  let ears = false
  const listen = () => {
    if (ears || !pack.parts?.on) return
    ears = true
    pack.parts.on(e => {
      const slot = riders[e.rover]?.slot ?? -1
      if (e.kind === 'pop') rack.bang(slot, 0.5 + 0.8 * (e.power ?? 0.5))
      else if (e.kind === 'backfire') rack.bang(slot, 1.1 + 0.9 * (e.power ?? 0.5))
    })
  }
  const oldCue = pack.cue
  pack.cue = (name, value) => {
    if (!desk || !soundsInRoom.has(name)) return oldCue?.(name, value)
    level()
    if (!live()) desk.room.update(garage, !host.settings().muted)
    return desk.context.state === 'running' && play(desk.context, desk.physical, name, value)
  }
  const mountOf = pack.mount
  pack.mount = stage => {
    listen()
    road = soundMap(stage.track)
    desk?.room.reset()
    return mountOf(stage)
  }
}
