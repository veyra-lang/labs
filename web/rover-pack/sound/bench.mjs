// A listening bench for the same engine, contact, sky and acoustic space
// used during play. It has its own graph so lab exports contain only SFX.
import { spec as performanceOf } from '../upgrades.mjs'
import { voices } from '../weathersound.mjs'
import { crank } from './crank.mjs'
import { audition, warm } from './cues.mjs'
import { rack } from './rack.mjs'
import { contact, edgeSound, footprint } from './road.mjs'
import { spatial } from './spatial.mjs'
import { roomReturn } from './return.mjs'
import { laboratory, roomState } from './locations.mjs'

const TAU = Math.PI * 2
const EAR = { x: 0, y: 1.15, z: 0 }
const unit = x => Math.max(0, Math.min(1, x))
const degrees = Math.PI / 180

/** All distances in metres. The sample delay follows these same points. */
export function position(p, t, out = {}) {
  const speed = p.speed / 3.6
  const pass = p.motion === 'pass'
  const orbit = p.motion === 'orbit'
  const radius = p.distance
  const omega = orbit ? Math.min(2.8, speed / radius) : 0
  const turn = p.angle * degrees + t * omega
  const span = Math.max(1, Math.min(22, 1.8 * speed))
  const theta = ((t - 2) * speed) / span
  const x = pass ? span * Math.sin(theta) : 0
  const vx = pass ? speed * Math.cos(theta) : 0
  const s = Math.sin(turn),
    c = Math.cos(turn)
  out.x = x * c + radius * s
  out.y = p.height + 0.23
  out.z = x * s - radius * c
  out.vx = (vx + omega * radius) * c
  out.vy = 0
  out.vz = (vx + omega * radius) * s
  return out
}

export function motion(p, t, out = {}) {
  const u = t % 8
  const ramp = p.motion === 'run'
  // Clutch take-up, a pull through the gears, a lift and a braking zone.
  const pull = unit((u - 0.18) / 4.3)
  const coast = unit((u - 5.12) / 2.55)
  const speed = ramp ? pull * (1 - coast) : 1
  out.speed = (p.speed / 3.6) * speed
  out.throttle = (p.throttle / 100) * (ramp ? unit((u - 0.12) * 3) * unit((5.12 - u) * 7) : 1)
  out.brake = ramp && u > 5.72 && u < 7.62 ? 0.79 : 0
  out.boost = ramp && u > 3.31 && u < 4.8
  return out
}

export function sky(p, t, out = { wind: [0, 0] }, room = laboratory(p.place, t)) {
  const power = p.weatherLevel / 100
  const gust = 0.7 + 0.19 * Math.sin(t * 1.07) + 0.1 * Math.sin(t * 2.25)
  const storm = p.weather === 'storm'
  out.rain = p.weather === 'rain' || storm ? power : 0
  out.snowfall = p.weather === 'snow' ? power : 0
  out.dust = p.weather === 'dust' ? power : 0
  out.gale = p.weather === 'clear' ? 0 : gust * power
  out.wind[0] = out.gale * 7 * Math.sin(0.57 * t + 0.9)
  out.wind[1] = out.gale * 5 * Math.cos(0.53 * t)
  out.thunder = storm && power > 0 ? Math.floor((t + 5.3) / 6.5) : 0
  out.thunderX = Math.sin(7 * out.thunder)
  out.thunderZ = Math.cos(7 * out.thunder)
  out.thunderNear = 0.8
  out.shelter = room.cover
  out.inside = room.cover > 0.5
  return out
}

/** Stereo PCM with short fades at the cut, playable outside the game. */
export function waveFile(left, right, rate) {
  const n = Math.min(left.length, right.length)
  const raw = new ArrayBuffer(44 + n * 4)
  const view = new DataView(raw)
  const s = (at, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i))
  }
  const u16 = (a, b) => view.setUint16(a, b, true)
  const u32 = (a, b) => view.setUint32(a, b, true)
  s(0, 'RIFF')
  u32(4, 36 + n * 4)
  s(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, 2)
  u32(24, rate)
  u32(28, rate * 4)
  u16(32, 4)
  u16(34, 16)
  s(36, 'data')
  u32(40, n * 4)
  for (let i = 0; i < n; i++) {
    const fade = unit(Math.min(i, n - 1 - i) / (rate * 0.006))
    for (let channel = 0; channel < 2; channel++) {
      const sample = (channel ? right[i] : left[i]) || 0
      view.setInt16(
        44 + i * 4 + channel * 2,
        Math.round(32767 * Math.max(-1, Math.min(1, sample * fade))),
        true,
      )
    }
  }
  return raw
}

export function listen(read) {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext
  if (!Audio) throw Error('Sound preview is unavailable in this browser.')
  const context = new Audio({ latencyHint: 'interactive' })
  const ready = context.resume()
  const sound = rack()
  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = -13
  limiter.knee.value = 9
  limiter.ratio.value = 7
  limiter.attack.value = 0.002
  limiter.release.value = 0.1
  const master = context.createGain()
  master.gain.value = 0
  const meter = context.createAnalyser()
  meter.fftSize = 1024
  const samples = new Float32Array(meter.fftSize)
  const spectrum = new Uint8Array(meter.frequencyBinCount)
  const source = context.createGain()
  const space = spatial(context, limiter, read().headphones)
  source.connect(space.input)
  const reverb = roomReturn(context, limiter)
  space.output.connect(reverb.input)
  const room = roomState()
  const skyBus = voices(context, limiter)
  const engine = context.createGain()
  const road = context.createGain()
  engine.connect(source)
  road.connect(source)
  // Same ceiling as the game mix. A sudden impact or a hot imported tone
  // cannot clip the recorded stereo samples before they reach WAV export.
  const half = context.createGain()
  half.gain.value = 0.5
  const safe = context.createWaveShaper()
  safe.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i - 2048) / 1024
    return Math.abs(x) < 0.7
      ? x
      : Math.sign(x) * (0.7 + 0.28 * Math.tanh((Math.abs(x) - 0.7) / 0.28))
  })
  limiter.connect(half).connect(safe).connect(master).connect(meter).connect(context.destination)
  const where = {
    gain: 1,
    far: 2,
    ground: 0.0007,
    roadTo: road,
    spin: 0,
    burn: 0,
    focus: true,
    patch: footprint(),
  }
  const car = { wheels: Array.from({ length: 6 }, () => ({ load: 1 })) }
  const weather = { wind: [0, 0] }
  const numbers = { rpm: 0, top: 1, gear: 1, x: 0, z: 0, doppler: 1, level: -90, speed: 0 }
  const controls = {}
  const options = { top: 9 }
  let slot = -1
  let done = false
  let timer = 0
  let tape = null
  let feed = null
  let last = 0
  let engineId = ''
  let motionId = ''
  let placeId = '',
    entered = 0
  let unitOf = null
  let since = 0
  let blast = 0
  let lift = 0
  let key = false
  let headphones = read().headphones
  function tick() {
    if (done) return
    const p = read()
    const now = context.currentTime
    const dt = Math.min(0.09, Math.max(0.001, now - last))
    last = now
    const id = p.engine + p.stage + p.turbine
    if (id !== engineId || key) {
      unitOf = crank(p)
      if (key) unitOf.start()
      key = false
      options.top = performanceOf(p).free
      engineId = id
      if (slot >= 0) sound.refit(slot, p, unitOf.at, where)
    }
    if (p.motion !== motionId) {
      since = now
      motionId = p.motion
    }
    const t = now - since
    motion(p, t, controls)
    position(p, t, car)
    if (p.place !== placeId) {
      placeId = p.place
      entered = now
    }
    const range = Math.hypot(car.x, car.y - EAR.y, car.z)
    laboratory(p.place, now - entered, p.lane / 100, range, room, p.reflections / 100)
    sky(p, t, weather, room)
    car.speed = controls.speed
    car.drive = now < lift ? 0 : controls.throttle
    car.brake = controls.brake
    car.surface = p.surface
    const slip = p.slip / 100
    const wet = Math.max(p.wet / 100, 0.76 * weather.rain)
    for (let i = 0; i < 6; i++) {
      const w = car.wheels[i]
      w.omega = (car.speed / 0.105) * (1 + slip * 0.32 + 0.002 * i)
      w.surface = p.surface
      w.slip = slip
      w.wet = wet
      w.snow = 0.95 * weather.snowfall
    }
    if (headphones !== p.headphones) {
      headphones = p.headphones
      space.mode(headphones)
    }
    const doppler = space.move(EAR, car, car.x, car.y, car.z, now, 1.15)
    const distance = space.position.distance
    where.far = p.doppler ? distance : p.distance
    where.ground = (Math.hypot(distance, 0.64) - distance) / 343
    where.hurt = p.hurt / 100
    where.vane = p.hurt / 100
    where.body = p.body / 100
    where.edge = p.edge / 100
    where.crackle = p.crackle / 100
    where.burn = p.turbine && (now < blast || controls.boost) ? 1 : 0
    where.spin += (where.burn - where.spin) * (1 - Math.exp(-dt * (where.burn ? 8 : 1.6)))
    contact(where.patch, car, null, t, 0, dt)
    if (p.doppler) where.patch.speed *= doppler
    const at = unitOf.step(dt, car, options)
    if (slot < 0) slot = sound.take(car, p, engine, at, where, true)
    if (slot >= 0) sound.set(slot, at, where)
    sound.send()
    engine.gain.setTargetAtTime(p.engineGain / 100, now, 0.022)
    road.gain.setTargetAtTime(p.roadGain / 100, now, 0.022)
    reverb.update(room)
    numbers.room = room.name
    numbers.first = Math.min(room.left, room.right, room.t ? room.top : Infinity) * 1000
    numbers.decay = room.decay
    numbers.engine = reverb.kind
    skyBus.update(weather, p.worldGain / 100)
    master.gain.setTargetAtTime(p.level / 100, now, 0.02)
    numbers.rpm = at.rpm
    numbers.top = unitOf.engine.top
    numbers.gear = at.gear + 1
    numbers.speed = car.speed * 3.6
    numbers.x = car.x
    numbers.z = car.z
    numbers.doppler = p.doppler ? doppler : 1
  }
  function endTake() {
    if (!tape) return
    master.disconnect(tape)
    tape.disconnect()
    tape.port.onmessage = null
    tape = null
    feed?.disconnect()
    feed = null
  }
  return {
    meter,
    samples,
    spectrum,
    numbers,
    async start() {
      await Promise.all([ready, sound.wake(context), reverb.ready])
      if (done) return
      if (!sound.ready)
        throw Error('Full sound needs AudioWorklet. Open the game in a current browser over HTTPS.')
      warm(context)
      tick()
      timer = setInterval(tick, 1000 / 60)
    },
    trigger(action) {
      if (done) return
      const t = context.currentTime
      if (action === 'jet') blast = t + 1.26
      else if (action === 'lift') lift = t + 0.72
      else if (action === 'start') key = true
      else if (action === 'bang') sound.bang(slot, 1.2)
      else if (action === 'surface')
        void audition(context, road, edgeSound(read().surface) ?? 'launch')
      else void audition(context, source, action)
    },
    record(seconds, complete) {
      endTake()
      tape = new AudioWorkletNode(context, 'rover-take', {
        channelCount: 2,
        channelCountMode: 'explicit',
        processorOptions: { frames: Math.round(context.sampleRate * seconds) },
      })
      feed = context.createGain()
      feed.gain.value = 0
      master.connect(tape).connect(feed).connect(context.destination)
      tape.port.onmessage = ({ data }) => {
        endTake()
        if (!done) complete(waveFile(data.left, data.right, context.sampleRate))
      }
    },
    stop() {
      if (done) return
      done = true
      clearInterval(timer)
      endTake()
      master.gain.cancelScheduledValues(context.currentTime)
      master.gain.setTargetAtTime(0, context.currentTime, 0.009)
      setTimeout(() => {
        skyBus.stop()
        reverb.dispose()
        space.dispose()
        sound.close()
        context.close().catch(() => {})
      }, 55)
    },
  }
}
