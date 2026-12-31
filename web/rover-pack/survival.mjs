// The survival rule: the road closes in with every lap, and the last rover of
// each lap is out. Called once, after the hooks in pack.mjs exist.
//
//   survival/road.mjs     how a road closes: numbers of the circuit
//   survival/rule.mjs     the rule around the simulation, for page and server
//   survival/list.mjs     circuits that suit it
//   survival/row.mjs      where the barriers stand
//   survival/barrier.mjs  one barrier: its mesh and its shader
//   survival/closing.mjs  all barriers of a circuit in the scene
//   survival/drone.mjs    carries off who is out
//   survival/board.mjs    the race display
//   survival/dust.mjs     dust of the wheels
//
// Everything shown follows from the rule and a tick, so live races, races of
// the network and replays show the same.
import { HZ } from './race.mjs'
import { board } from './survival/board.mjs'
import { closing } from './survival/closing.mjs'
import { carried, drones, GONE } from './survival/drone.mjs'
import { noise } from './survival/noise.mjs'
import { survival as rule } from './survival/rule.mjs'

const NOBODY = []
const FAR = 4000 // metres: out of every picture, off the map, too far to hear

export function survival(host, pack) {
  const ruleOf = race => race?.local?.actual?.survival ?? null
  const api = (pack.survival = { ruleOf })
  let view = null
  let shown = null // the race display

  // ---- the rule ----
  /** Called before turbo and goods are put around a race. */
  pack.ruled = (race, track, plan, laps) =>
    plan.rule === 'survival' ? rule(race, track, { laps }) : race
  /** Does this race end now? By its rule, or because the player has seen enough. */
  pack.over = race => !!race.over || enough
  let enough = false
  /** The results know on which lap a rover was out. */
  pack.rank = (race, rows) => {
    const now = race.survival
    if (now) for (const row of rows) if (now.outAt(row.index)) row.out = now.lapOf(row.index)
    return rows
  }
  /** Whose results these are: who is out may have watched somebody else to the end. */
  pack.self = (race, me) => {
    const now = ruleOf(race)
    if (now) pack.rank({ survival: now }, race.results)
    return race.self ?? me
  }
  const begin = pack.begin
  pack.begin = race => {
    const now = ruleOf(race)
    // Fewer rovers need fewer laps.
    if (now) race.laps = now.laps
    enough = false
    race.self = undefined
    // The same race again on the stage that stands.
    if (view && now && view.stage.track === race.track) view.now = now
    return begin(race)
  }

  // ---- the scene ----
  const mount = pack.mount
  pack.mount = stage => {
    clear()
    mount(stage)
    const race = host.race()
    const now = ruleOf(race)
    if (!now) return
    view = {
      stage,
      now,
      road: closing(host, stage, now.plan),
      drones: drones(host, stage),
      put: stage.players.map(() => ({ on: false, x: 0, y: 0, z: 0, bx: 0, by: 0, bz: 0 })),
      at: stage.players.map(() => ({ t: -1, x: 0, y: 0, z: 0, yaw: 0, side: [1, 0] })),
    }
    api.view = view
  }
  function clear() {
    view?.road.dispose()
    view?.drones.dispose()
    view = api.view = null
  }
  const unmount = pack.unmount
  pack.unmount = () => {
    unmount()
    clear()
  }

  const pose = { lift: 0, aside: 0, swing: 0, gone: false }
  /** Rovers that are out leave the picture before the others are drawn. */
  const stand = pack.stand
  pack.stand = (cars, me, cam) => {
    if (view) {
      view.cam = cam
      if (cam !== 4) carry(cars, me)
    }
    stand?.(cars, me, cam)
  }
  /** The tick that the picture shows. */
  function shownTick() {
    const race = host.race()
    if (!race) return 0
    return host.screen() === 'replay' ? (race.at ?? 0) : race.race.tick
  }
  function carry(cars, me) {
    const { now, put, at, stage } = view
    const tick = shownTick()
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]
      const p = put[i]
      const o = at[i]
      // The same picture again, not a new one from the race: start from what it was.
      if (p.on && c.x === p.x && c.y === p.y && c.z === p.z) {
        c.x = p.bx
        c.y = p.by
        c.z = p.bz
      }
      p.on = false
      const out = now.outAt(i)
      o.t = out && tick >= out ? (tick - out) / HZ : -1
      if (o.t < 0) continue
      p.on = true
      p.bx = c.x
      p.by = c.y
      p.bz = c.z
      o.x = c.x
      o.y = c.y
      o.z = c.z
      o.yaw = c.heading ?? c.yaw
      // Away from the road, on the side where it stands.
      const a = stage.track.sample(c.s, 0).yaw
      const side = c.d < 0 ? -1 : 1
      o.side[0] = Math.cos(a) * side
      o.side[1] = Math.sin(a) * side
      carried(o.t, pose)
      if (pose.gone && i !== me) {
        c.x += FAR
        c.y -= 90
      } else {
        c.x += o.side[0] * pose.aside
        c.y += pose.lift
        c.z += o.side[1] * pose.aside
        c.roll += pose.swing
      }
      p.x = c.x
      p.y = c.y
      p.z = c.z
    }
  }

  const effects = pack.effects
  pack.effects = (cars, me, time, dt) => {
    effects(cars, me, time, dt)
    if (!view) return
    const { now, road, at, stage } = view
    const alone = view.cam === 4 // the picture of the results
    const tick = shownTick()
    const heard = road.update(now, tick, time, cars[me], dt, alone ? cars[me] : null)
    view.drones.update(alone ? NOBODY : at, time)
    listen(heard, cars[me], at, dt)
    // Who has flown away is not drawn at all.
    for (let i = 0; i < cars.length; i++) {
      carried(Math.max(0, at[i].t), pose)
      if (at[i].t >= 0 && pose.gone && !alone) stage.models[i].root.visible = false
    }
  }

  // Barriers shake when a rover runs into them.
  pack.smash?.on(e => {
    const car = view && e.kind === 'blow' && e.with === 'wall' && host.race()?.race.cars[e.rover]
    if (car) view.road.hit(car.x, car.z, Math.min(1.6, e.speed / 4))
  })

  // ---- sound ----
  let sounds = null
  const sound = pack.sound
  pack.sound = context => {
    sound(context)
    sounds?.stop()
    const { settings } = host
    const to = pack.sound.master?.(context) ?? context.destination
    sounds = noise(context, to, () => (settings().muted ? 0 : settings().effects))
  }
  Object.assign(pack.sound, sound)
  let warned = 0
  function listen(heard, car, at, dt) {
    if (!sounds || dt <= 0) return
    if (heard.step !== warned) {
      if (heard.step > warned && heard.since < 40) sounds.beeps()
      warned = heard.step
    }
    let fly = 0
    for (const o of at)
      if (o.t > 0 && o.t < GONE) {
        const far = Math.hypot(o.x - car.x, o.z - car.z)
        fly = Math.max(fly, Math.min(1, o.t * 2, (GONE - o.t) * 1.2) / (1 + far * far * 0.02))
      }
    sounds.update(host.screen() === 'award' ? 0 : heard.roll, fly)
    if (heard.knock > 0.06) sounds.knock(heard.knock)
  }
  api.down = () => sounds?.down()
  api.two = () => sounds?.two()

  // ---- the race display ----
  const hud = pack.hud
  pack.hud = (race, base) => {
    const all = hud(race, base)
    const now = ruleOf(race)
    shown = now && race.plan ? board(host, race, pack, now) : null
    if (!shown) return all
    const mine = shown
    return (state, countdown, net, quiet) => {
      all(state, countdown, net, quiet)
      mine.update(countdown)
    }
  }
  /** survivor:1 the next one, survivor:-1 the one before, survivor:0 on to another race. */
  // The host of a private room turns the rule on and off. The server knows the laps
  // of the rule; without it the circuit has its own laps again.
  addEventListener('change', event => {
    const room = pack.net?.room
    if (event.target.id !== 'room-survival' || !room?.isHost) return
    host
      .net()
      ?.configure(
        room.rule ? { rule: null, laps: host.list[room.track].laps } : { rule: 'survival' },
      )
  })
  pack.acts.survivor = value => {
    const race = host.race()
    if (!race || !shown?.mode) return
    if (value !== '0') return shown.mode === 'watch' && shown.follow(Number(value))
    // This race counts as it is: its results come first, then the next one.
    enough = true
    const on = () => {
      if (host.race() !== race) return
      if (!race.results) requestAnimationFrame(on)
      else pack.acts[race.plan?.course ? 'restart' : 'next-race']()
    }
    requestAnimationFrame(on)
  }
  addEventListener('keydown', event => {
    if (!shown?.mode || host.screen() !== 'race' || event.repeat) return
    const step = { ArrowLeft: '-1', ArrowRight: '1', KeyA: '-1', KeyD: '1' }[event.code]
    if (step) pack.acts.survivor(step)
    else if (event.code === 'Enter' && !host.race()?.net) pack.acts.survivor('0')
  })
}
