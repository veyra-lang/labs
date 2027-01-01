// The new rover simulation for the game, a server and tests.
//
// `rover(binary, track, options)` answers with the same object as the old
// simulation of the game: cars, inputs, step, save, load, tick, data. It has no
// browser code, and rover.wasm calls nothing from outside, so every engine
// computes the same bits.
//
// New: players[i].chassis (the kind of a rover, see CHASSIS), race.contacts
// (what was touched in the last tick), race.place, race.retire, race.edge, and
// the input arrays data.solid, data.outer and data.ground.
import { frames } from './frame.mjs'
import { startingGrid } from './start.mjs'

const ACROSS = 65
const SPOKES = 8
export const MAX_ROVERS = 201
const HEAD = 12
const MAGIC = 0x52563031
// The bot decides on turbo using the previous tick's road grip before
// underwheel lays the weather for the next tick.
// Rows per active driver. A time trial only stores the one rover on the road.
const SAVED = { body: 1, wheel: SPOKES, mast: 4, cargo: 1, mood: 9 }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const unit = (v, other = 0) => (Number.isFinite(v) ? clamp(v, 0, 1) : other)
const pick = (v, most) => (Number.isInteger(v) && v >= 0 && v <= most ? v : 0)

// What the parts of the original garage do.
const GRIP = [
  [1.06, 0.94, 0.82, 0.53, 0.42, 0.48, 0.29, 0.72, 0.89],
  [0.91, 0.86, 0.81, 0.78, 0.87, 0.65, 0.34, 0.68, 0.94],
  [0.87, 0.83, 0.77, 0.51, 0.58, 0.92, 0.78, 0.64, 0.81],
  [0.85, 0.79, 0.71, 0.91, 0.94, 0.86, 0.47, 0.62, 0.89],
]
const DRAG = [0.022, 0.033, 0.039, 0.159, 0.192, 0.118, 0.016, 0.045, 0.066]
const SINK = [1, 0.78, 0.85, 0.58]

/** A loadout of the original game as numbers of the simulation. */
export function numbers(l = {}) {
  const tires = pick(l.tires, 3)
  const motor = pick(l.motor, 2)
  const battery = pick(l.battery, 2)
  const gear = 0.82 + 0.36 * unit(l.gear, 0.5)
  const wing = l.wing ? 1 : 0
  const guard = l.guard ? 1 : 0
  const mass =
    27.1 +
    [0, 0.82, 0.59, 3.55][tires] +
    [0, 1.98, 1.14][motor] +
    [0, 1.65, 3.63][battery] +
    0.23 * wing +
    1.19 * guard
  const torque = [26.9, 33.8, 24.6][motor] / gear
  return {
    mass,
    torque,
    free: [8.98, 8.52, 10.64][motor] * gear * (tires === 3 ? 0.862 : 1),
    range: [93, 133, 185][battery] / [1, 1.16, 1.12][motor],
    springs: unit(l.springs, 0.5),
    bias: unit(l.bias, 0.5),
    drag: [0, 0.019, 0.016, 0.034][tires],
    wing,
    plate: guard,
    tread: tires,
    grip: GRIP[tires],
    sink: SINK[tires],
  }
}

/** The rover that everybody starts with. A kind changes what it names. */
export const CHASSIS = {
  wheels: [
    [-0.235, -0.286],
    [0.235, -0.286],
    [-0.235, 0],
    [0.235, 0],
    [-0.235, 0.286],
    [0.235, 0.286],
  ],
  radius: 0.105,
  tread: 0.026,
  mass: 27.1,
  heavy: 0.205,
  body: { wide: 0.273, long: 0.391, low: 0.045, high: 0.61, waist: 0.235 },
  agile: 1,
  travel: 1,
  air: 1,
}

/** A kind from anywhere, with every number inside its limits. */
export function chassis(c = {}) {
  const num = (v, a, b, other) => (Number.isFinite(v) ? clamp(v, a, b) : other)
  const from = Array.isArray(c?.wheels) ? c.wheels : []
  let wheels = from.filter(w => Array.isArray(w) && w.slice(0, 2).every(Number.isFinite))
  if (wheels.length < 4 || wheels.length > SPOKES) wheels = CHASSIS.wheels
  const radius = num(c?.radius, 0.07, 0.16, CHASSIS.radius)
  const body = {}
  const limits = {
    wide: [0.18, 0.4],
    long: [0.24, 0.6],
    low: [0.02, 0.36],
    high: [0.35, 1],
    waist: [0.12, 0.4],
  }
  for (const k in limits) body[k] = num(c?.body?.[k], ...limits[k], CHASSIS.body[k])
  return {
    wheels: wheels.map(([x, z, r]) => [
      clamp(x, -0.4, 0.4),
      clamp(z, -0.6, 0.6),
      num(r, 0.07, 0.16, radius),
    ]),
    radius,
    tread: num(c?.tread, 0.01, 0.08, CHASSIS.tread),
    mass: num(c?.mass, 14, 60, CHASSIS.mass),
    heavy: num(c?.heavy, 0.1, 0.5, CHASSIS.heavy),
    body,
    agile: num(c?.agile, 0.7, 1.4, 1),
    travel: num(c?.travel, 0.5, 2, 1),
    air: num(c?.air, 0.5, 1.6, 1),
  }
}

// ---- memory ----------------------------------------------------------------

const modules = new WeakMap()
function compiled(binary) {
  const key = binary?.bytes || binary
  if (modules.has(key)) return modules.get(key)
  const module = key instanceof WebAssembly.Module ? key : new WebAssembly.Module(key)
  const section = WebAssembly.Module.customSections(module, 'veyra')[0]
  if (!section) throw Error('Build rover.wasm with metadata.')
  const { arrays } = JSON.parse(new TextDecoder().decode(section))
  const made = { module, arrays: arrays.filter(a => a.name.includes('.') || a.storage === 'byte') }
  modules.set(key, made)
  return made
}

function open({ module, arrays }, count) {
  const api = new WebAssembly.Instance(module, {}).exports
  const memory = api.memory.buffer
  const data = {}
  const parts = []
  let size = 0
  for (const a of arrays) {
    if (a.storage === 'byte') {
      data[a.name] = new Uint8Array(memory, a.offset, a.size)
      continue
    }
    const [group, name] = a.name.split('.')
    const Kind = a.ty === 'real' ? Float32Array : Int32Array
    ;(data[group] ??= {})[name] = new Kind(memory, a.offset, a.size)
    const rows = group === 'race' ? 1 : SAVED[group] * count
    if (!rows) continue
    if (rows > a.size) throw RangeError('This simulation cannot fit the starting grid.')
    parts.push({ bytes: new Uint8Array(memory, a.offset, rows * 4), at: HEAD + size })
    size += rows * 4
  }
  return { api, data, parts, size }
}

// ---- the road ----------------------------------------------------------------

const grounds = new WeakMap()
/** Height and surface of the road as a grid: one row per node. */
export function groundOf(track) {
  if (grounds.has(track)) return grounds.get(track)
  const n = track.nodes.length
  if (n < 16 || n > 1536) throw RangeError('A circuit needs 16 to 1536 nodes.')
  const most = Math.max(...track.nodes.map(q => q.width))
  const across = Math.min(ACROSS - 1, 2 * Math.ceil(most / 0.19))
  const y = new Float32Array(n * ACROSS)
  const kind = new Uint8Array(n * ACROSS)
  for (let i = 0; i < n; i++) {
    const { s, width } = track.nodes[i]
    for (let k = 0; k <= across; k++) {
      const p = track.sample(s, ((k * 2) / across - 1) * width)
      y[i * ACROSS + k] = near(p.y, 16)
      kind[i * ACROSS + k] = p.surface
    }
  }
  const made = { y, kind, across }
  grounds.set(track, made)
  return made
}

// Circuits are made with sin and cos, which differ between browsers in the last
// bit. Rounded to a fraction of a hair every engine gets the same circuit.
const near = (v, bits) => Math.round(v * 2 ** bits) / 2 ** bits

function lay(data, track) {
  const { nodes, boosts = [] } = track
  const ground = groundOf(track)
  data.ground.y.set(ground.y)
  data.kind.set(ground.kind)
  const r = data.route
  nodes.forEach((q, i) => {
    r.x[i] = near(q.x, 14)
    r.z[i] = near(q.z, 14)
    r.tx[i] = near(Math.cos(q.yaw), 20)
    r.tz[i] = near(Math.sin(q.yaw), 20)
    r.yaw[i] = near(q.yaw, 18)
    r.curve[i] = near(q.curve ?? 0, 18)
    r.width[i] = r.open[i] = near(q.width, 14)
    r.rough[i] = q.surface
    r.soft[i] = q.soft ? 1 : 0
  })
  boosts.forEach((b, i) => {
    data.pad.s[i] = near(b.s, 12)
    data.pad.d[i] = near(b.d, 12)
    data.pad.extent[i] = near(b.length * 0.5, 12)
    data.pad.width[i] = near(b.width * 0.5, 12)
  })
  return ground
}

function equip(data, players, seed) {
  let a = (seed ^ 890480481) >>> 0
  const dice = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) >>> 8) / 16777216
  const { kit, rubber, shape, hub, film, mood } = data
  film.hold.fill(1)
  film.wade.fill(1)
  mood.grip.fill(1)
  const n = players.length
  players.forEach(({ spec, frame }, i) => {
    for (const k of ['mass', 'torque', 'free', 'range', 'springs', 'bias', 'drag', 'wing', 'plate'])
      kit[k][i] = spec[k]
    kit.tread[i] = spec.tread
    kit.style[i] = (((i * 5 + ((seed >>> 0) % 6)) % 6) + dice()) / 6
    kit.lane[i] = (((i + n - 1) % n) % 2 === 0 ? -1 : 1) * (0.44 + 0.53 * dice())
    for (let k = 0; k < 9; k++) {
      rubber.grip[9 * i + k] = spec.grip[k]
      rubber.drag[9 * i + k] = DRAG[k] * (k >= 3 && k <= 5 ? spec.sink : 1)
    }
    // Parts add their mass to the rover of the garage, the kind adds the rest.
    shape.mass[i] = frame.mass - CHASSIS.mass
    shape.wheels[i] = frame.wheels.length
    shape.heavy[i] = frame.heavy
    shape.agile[i] = frame.agile
    shape.travel[i] = frame.travel
    shape.air[i] = frame.air
    for (const k in frame.body) shape[k][i] = frame.body[k]
    shape.spanX[i] = Math.max(...frame.wheels.map(w => Math.abs(w[0])))
    shape.spanZ[i] = Math.max(...frame.wheels.map(w => Math.abs(w[1])))
    frame.wheels.forEach(([x, z, r], w) => {
      const k = i * SPOKES + w
      hub.x[k] = x
      hub.z[k] = z
      hub.radius[k] = r
      hub.half[k] = frame.tread
    })
  })
}

// ---- the race ------------------------------------------------------------------

// All lanes of one table have the same accessor functions. The hidden
// index is the only difference, and object spreads still copy every value.
const INDEX = Symbol('row')
function rows(columns) {
  const fields = {}
  for (const [key, column] of Object.entries(columns))
    fields[key] = {
      enumerable: true,
      get() {
        return column[this[INDEX]]
      },
    }
  const row = (fields[INDEX] = { value: 0 })
  return i => {
    row.value = i
    return Object.create(Object.prototype, fields)
  }
}

function car(data, read, i, tires, count) {
  const out = read.body(i)
  out.tires = tires
  out.wheels = Array.from({ length: count }, (_, w) =>
    Object.assign(read.wheel(i * SPOKES + w), {
      hub: [data.hub.x[i * SPOKES + w], data.hub.z[i * SPOKES + w]],
      radius: data.hub.radius[i * SPOKES + w],
    }),
  )
  const cargo = read.cargo(i)
  Object.defineProperty(out, 'cargo', {
    enumerable: true,
    get: () => (out.lid === 2 ? cargo : null),
  })
  out.mast = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0 }))
  Object.defineProperties(out, {
    mastX: { enumerable: true, get: () => out.mast[4].x },
    mastZ: { enumerable: true, get: () => out.mast[4].z },
  })
  return out
}

function masts({ mast }, cars) {
  for (let i = 0; i < cars.length; i++) {
    let x = 0
    let y = 0
    let z = 0
    for (let k = 0; k < 4; k++) {
      const a = mast.x[i * 4 + k]
      const b = mast.z[i * 4 + k]
      const to = cars[i].mast[k + 1]
      to.x = x += a
      to.z = z += b
      to.y = y += Math.sqrt(Math.max(0, 0.155 * 0.155 - a * a - b * b))
    }
  }
}

export function hashOf(bytes) {
  let h = 2166136261
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619)
  return h >>> 0
}
// The bytes of a save are whole numbers of four bytes: hash them as words.
function sum(words, from) {
  let h = 2166136261
  for (let i = from; i < words.length; i++) {
    h = Math.imul(h ^ words[i], 16777619)
    h ^= h >>> 15
  }
  return h >>> 0
}

const WHAT = ['', 'road', 'wall', 'rover', 'thing']

// Restore both suspension samples on the approach and through the landing.
const ROUGH = new Set([
  'rhythm',
  'crest',
  'ledge',
  'washboard',
  'moguls',
  'logs',
  'steps',
  'narrow',
  'ditch',
])
function protectJumps(track, active) {
  const n = track.nodes.length
  const protect = (s, length) => {
    const last = Math.ceil((s + length + 6) / track.step)
    for (let m = Math.floor((s - 4) / track.step); m <= last; m++) active[(m + n) % n] = 1
  }
  for (const l of track.shapes ?? [])
    if (l.moving || l.flights?.length || l.air || ROUGH.has(l.type)) protect(l.s, l.length)
  // Frost Fair's original generator describes its jump by its centre.
  if (!track.shapes)
    for (const f of track.features ?? [])
      if (f.type === 'jump') protect(f.s - f.length / 2, f.length)
}

export function rover(
  binary,
  track,
  { players = [{}], skill = 1, laps = track.laps, seed = 1 } = {},
) {
  if (!Array.isArray(players) || players.length < 1 || players.length > MAX_ROVERS)
    throw RangeError('A race needs 1 to ' + MAX_ROVERS + ' rovers.')
  if (!Number.isInteger(laps) || laps < 1 || laps > 999) throw RangeError('Invalid lap count.')
  const { api, data, parts, size } = open(compiled(binary), players.length)
  const team = players.map(p => ({ spec: numbers(p ?? {}), frame: chassis(p?.chassis) }))
  const ground = lay(data, track)
  equip(data, team, seed | 0)
  if (players.length > 1) startingGrid(track, data, players.length)
  if (players.length > 31) protectJumps(track, data.hazard.active)
  if (
    !api.grid(
      players.length,
      laps,
      track.nodes.length,
      near(track.length, 12),
      skill,
      track.boosts?.length ?? 0,
      ground.across,
    )
  )
    throw RangeError('Invalid race configuration.')
  const id = hashOf(
    new TextEncoder().encode(
      JSON.stringify([
        track.id,
        track.rev ?? 0,
        near(track.length, 12),
        laps,
        skill,
        seed | 0,
        team,
      ]),
    ),
  )
  const patch = { ...data.wheel, ...data.patch }
  const read = { body: rows(data.body), wheel: rows(patch), cargo: rows(data.cargo) }
  const cars = team.map((t, i) => car(data, read, i, t.spec.tread, t.frame.wheels.length))
  frames(data, patch, cars, SPOKES)
  const { control, race: clock, knock } = data
  masts(data, cars)
  // How many rows of data.solid count. The circuit writes it like the rows.
  data.solid.count = new Int32Array(1)
  const controls = rows(control)
  const inputs = players.map((_, i) => controls(i))
  const none = []
  let edge = null
  let stamp = null
  let stamped = NaN
  let touched = null

  function narrow(always) {
    if (stamp) {
      const now = stamp(clock.tick[0])
      if (now === stamped && !always) return
      stamped = now
    }
    // edge(s, lap) -> half width that is still there, for a road that shrinks.
    const { open, width } = data.route
    const lead = Math.max(...cars.map(c => (c.out ? 0 : c.lap)))
    for (let i = 0; i < track.nodes.length; i++)
      open[i] = Math.min(width[i], edge(track.nodes[i].s, lead, clock.tick[0]))
  }

  const race = {
    cars,
    data,
    inputs,
    per: SPOKES,
    kind: 'rover',
    step(list = none) {
      if (edge) narrow()
      for (let i = 0; i < cars.length; i++) {
        const to = list[i]
        control.bot[i] = to == null ? 1 : 0
        if (to == null) continue
        control.steer[i] = Number.isFinite(to.steer) ? clamp(to.steer, -1, 1) : 0
        control.throttle[i] = unit(to.throttle)
        control.brake[i] = unit(to.brake)
        control.recover[i] = to.recover ? 1 : 0
      }
      api.solids.value = clamp(data.solid.count[0], 0, data.solid.x.length)
      const tick = api.main()
      masts(data, cars)
      touched = null
      return tick
    },
    save() {
      const out = new Uint8Array(HEAD + size)
      for (const p of parts) out.set(p.bytes, p.at)
      const words = new Uint32Array(out.buffer)
      words[0] = MAGIC
      words[1] = id
      words[2] = sum(words, 3)
      return out
    },
    load(bytes) {
      if (!(bytes instanceof Uint8Array) || bytes.length !== HEAD + size)
        throw RangeError('Invalid race snapshot size.')
      const copy = bytes.byteOffset % 4 ? bytes.slice() : bytes
      const words = new Uint32Array(copy.buffer, copy.byteOffset, copy.length / 4)
      if (words[0] !== MAGIC || words[1] !== id || words[2] !== sum(words, 3))
        throw Error('Mismatched or damaged race snapshot.')
      for (const p of parts) p.bytes.set(copy.subarray(p.at, p.at + p.bytes.length))
      api.knocks.value = 0
      if (edge) narrow(true)
      api.survey()
      masts(data, cars)
      touched = null
      return race
    },
    get tick() {
      return clock.tick[0]
    },
    /** What the rovers touched in the last tick, in the frame of each rover. */
    get contacts() {
      if (touched) return touched
      touched = []
      const count = api.knocks.value
      for (let k = 0; k < count; k++) {
        touched.push({
          rover: knock.rover[k],
          other: knock.other[k],
          with: WHAT[knock.what[k]],
          x: knock.x[k],
          y: knock.y[k],
          z: knock.z[k],
          nx: knock.nx[k],
          ny: knock.ny[k],
          nz: knock.nz[k],
          speed: knock.speed[k],
          slide: knock.slide[k],
          power: knock.power[k],
        })
      }
      return touched
    },
    /** Put rover i back on the road, at rest. The way back counts. */
    place(i, s, d = 0) {
      api.place(i, s, d)
      return race
    },
    /** Rover i cannot go on where it is: once there again, once with a run-up, then past it. */
    aid(i) {
      api.aid(i)
      return race
    },
    /** Take rover i out of the race: no contacts, last place. */
    retire(i, on = true) {
      api.retire(i, on ? 1 : 0)
      return race
    },
    /**
     * fn(s, lap of the leader, tick) -> half width; gone: true = no ground beyond it, else a wall.
     * stamp(tick) -> a number that changes when the road changes: fn is only asked then.
     */
    edge(fn, { gone = true, stamp: when = null } = {}) {
      edge = fn
      stamp = when
      api.beyond.value = fn ? (gone ? 2 : 1) : 0
      if (!fn) data.route.open.set(data.route.width)
      else narrow(true)
      return race
    },
    /** Plan the line of the built-in driver again, inside the road that is open now. */
    replan() {
      api.replan()
      const { line, bend } = data.route
      const n = track.nodes.length
      return { line: line.slice(0, n), bend: bend.slice(0, n) }
    },
    reset() {
      api.survey()
      return race
    },
  }
  return race
}
