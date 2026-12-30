// The kinds of rovers: what everybody else needs to know about a body.
// Plain numbers and no browser code, so tests and a server can import it.
//
// The frame of a rover: x right, y up, z back, in metres. y = 0 is the road and
// z = 0 the middle between the first and the last axle. The models stand in
// kinds/*.mjs and are built from the same numbers.
import { bend } from './hull.mjs'

const flat = (y, z) => [y, z]

// w is always a HALF width.
//   hull    the box: sill y0, line of the lid y1, nose z0, tail z1
//   rear    the plate at the back for turbines, tank and bumper; y1 ends below the brake light
//   nose    the same at the front, below the lamps
//   lid     its flat top; bend(y, z) -> [y, z] if it is not level
//   wheel   the middle of the right wheel, radius r, half width w
//   arch    outer edge of the opening above a wheel, its top, half its length
//   mast    the sensors: nothing goes in front of them or above them (r = 0: no mast)
//   brake   the brake light at the back stays free
//   number  the painted number on the sides
//   pennant the foot of the mast with the light
//   lamps   the headlights, [x, y, z, radius] of the right one
//   shell   the painted walls and the lid, for pictures and liveries
//   hinge   where the lid turns: [y, z]
//   cargo   the parcel inside
//   hip     (legs with joints) where the right leg starts: x, y, distance from the middle
//   ownLegs the wheels stand on legs of the kind itself
//   view    how much farther back and higher the camera stands
const make = m => ({
  floor: m.hull.y0 - 0.06,
  leg: { y: m.hull.y0 + 0.05 },
  number: {
    z0: m.hull.z0 * 0.5,
    z1: m.hull.z1 * 0.5,
    y0: m.hull.y0 + (m.hull.y1 - m.hull.y0) * 0.24,
    y1: m.hull.y0 + (m.hull.y1 - m.hull.y0) * 0.86,
  },
  view: { back: 1, up: 0 },
  hinge: [m.hull.y1 + 0.006, m.hull.z0 + 0.03],
  cargo: {
    z: (m.hull.z0 + m.hull.z1) / 2,
    w: m.hull.w * 2 - 0.2,
    l: m.hull.z1 - m.hull.z0 - 0.26,
    y0: m.hull.y0 + 0.09,
    y1: m.hull.y1 - 0.03,
  },
  ...m,
  arch: m.arch ?? {
    x: m.hull.w,
    y: m.wheel.y + m.wheel.r + 0.03,
    half: m.wheel.r * 0.84,
  },
  lid: { bend: flat, ...m.lid },
  shell: {
    x: m.hull.w,
    y: [m.hull.y0, m.lid.y],
    z: [m.hull.z0, m.hull.z1],
    ...m.shell,
  },
})
const wheel = (x, r, w = 0.037) => ({ x, y: r + 0.002, r, w })

const BODIES = {
  courier: {
    hull: { w: 0.235, y0: 0.186, y1: 0.548, z0: -0.393, z1: 0.39 },
    rear: { z: 0.389, y0: 0.18, y1: 0.49, w: 0.2 },
    nose: { z: -0.393, y0: 0.18, y1: 0.29, w: 0.2 },
    lid: { z0: -0.152, z1: 0.389, y: 0.609, w: 0.2, bend },
    floor: 0.111,
    axles: [-0.286, 0, 0.286],
    wheel: { x: 0.235, y: 0.105, r: 0.103, w: 0.037 },
    arch: { x: 0.237, y: 0.255, half: 0.086 },
    leg: { y: 0.238 },
    mast: { y: 0.611, z: -0.248, r: 0.086 },
    brake: { y0: 0.49, y1: 0.52, w: 0.176 },
    number: { z0: -0.12, z1: 0.31, y0: 0.27, y1: 0.5 },
    pennant: [-0.25, 0.51, -0.076],
    lamps: [0.104, 0.406, -0.4, 0.05],
    shell: { x: 0.236, y: [0.2, 0.6], z: [-0.38, 0.38] },
  },
  pebble: {
    hull: { w: 0.226, y0: 0.15, y1: 0.474, z0: -0.352, z1: 0.349 },
    rear: { z: 0.35, y0: 0.18, y1: 0.42, w: 0.12 },
    nose: { z: -0.355, y0: 0.14, y1: 0.28, w: 0.11 },
    lid: { z0: -0.2, z1: 0.2, y: 0.5535, w: 0.12 },
    floor: 0.108,
    axles: [-0.235, 0, 0.235],
    wheel: wheel(0.238, 0.1),
    mast: { y: 0.474, z: -0.35, r: 0 },
    brake: { y0: 0.444, y1: 0.47, w: 0.13 },
    pennant: [-0.2425, 0.4, 0.2],
    lamps: [0.085, 0.36, -0.36, 0.0205],
    hinge: [0.48, -0.33],
    shell: { x: 0.23, y: [0.246, 0.545], z: [-0.355, 0.352] },
  },
  picnic: {
    hull: { w: 0.234, y0: 0.212, y1: 0.588, z0: -0.345, z1: 0.345 },
    rear: { z: 0.346, y0: 0.215, y1: 0.545, w: 0.17 },
    nose: { z: -0.345, y0: 0.215, y1: 0.32, w: 0.16 },
    lid: { z0: -0.25, z1: 0.25, y: 0.647, w: 0.17 },
    floor: 0.115,
    axles: [-0.23, 0.23],
    wheel: wheel(0.236, 0.104, 0.033),
    leg: { y: 0.18 },
    mast: { y: 0.647, z: -0.34, r: 0 },
    brake: { y0: 0.556, y1: 0.58, w: 0.15 },
    pennant: [0.252, 0.552, 0.27],
    lamps: [0.105, 0.5, -0.352, 0.026],
  },
  pip: {
    hull: { w: 0.206, y0: 0.184, y1: 0.532, z0: -0.31, z1: 0.308 },
    rear: { z: 0.31, y0: 0.23, y1: 0.46, w: 0.15 },
    nose: { z: -0.33, y0: 0.11, y1: 0.18, w: 0.08 },
    lid: { z0: -0.17, z1: 0.25, y: 0.574, w: 0.15 },
    floor: 0.102,
    axles: [-0.215, 0.215],
    wheel: wheel(0.23, 0.113, 0.042),
    leg: { y: 0.19 },
    mast: { y: 0.578, z: -0.275, r: 0.05 },
    brake: { y0: 0.488, y1: 0.518, w: 0.15 },
    pennant: [-0.2225, 0.47, 0.1],
    lamps: [0.028, 0.142, -0.333, 0.0165],
    hinge: [0.54, -0.224],
    cargo: { z: 0.04, w: 0.25, l: 0.36, y0: 0.3, y1: 0.5 },
  },
  barrow: {
    hull: { w: 0.2105, y0: 0.262, y1: 0.574, z0: -0.327, z1: 0.317 },
    rear: { z: 0.31, y0: 0.28, y1: 0.51, w: 0.07 },
    nose: { z: -0.293, y0: 0.125, y1: 0.24, w: 0.1 },
    lid: { z0: -0.27, z1: 0.09, y: 0.6055, w: 0.16 },
    floor: 0.112,
    axles: [-0.218, 0.218],
    wheel: wheel(0.238, 0.14, 0.034),
    leg: { y: 0.24 },
    mast: { y: 0.6, z: 0.235, r: 0.125 },
    brake: { y0: 0.505, y1: 0.531, w: 0.14 },
    pennant: [-0.2265, 0.52, -0.05],
    lamps: [0.054, 0.436, -0.34, 0.051],
    hinge: [0.58, -0.305],
    cargo: { z: -0.1, w: 0.25, l: 0.31, y0: 0.33, y1: 0.55 },
    shell: { x: 0.2125, y: [0.266, 0.6], z: [-0.33, 0.322] },
    view: { back: 1.02, up: 0.06 },
  },
  cupid: {
    hull: { w: 0.2205, y0: 0.177, y1: 0.51, z0: -0.348, z1: 0.328 },
    rear: { z: 0.327, y0: 0.2, y1: 0.45, w: 0.15 },
    nose: { z: -0.322, y0: 0.105, y1: 0.19, w: 0.12 },
    lid: { z0: -0.06, z1: 0.24, y: 0.6035, w: 0.13 },
    floor: 0.1,
    axles: [-0.225, 0.225],
    wheel: wheel(0.24, 0.094, 0.031),
    leg: { y: 0.18 },
    mast: { y: 0.605, z: -0.19, r: 0 },
    brake: { y0: 0.466, y1: 0.494, w: 0.15 },
    pennant: [0.2375, 0.45, 0.24],
    lamps: [0.075, 0.148, -0.326, 0.02],
    hinge: [0.518, -0.112],
    cargo: { z: 0.1, w: 0.27, l: 0.3, y0: 0.27, y1: 0.5 },
  },
  icebox: {
    hull: { w: 0.24, y0: 0.15, y1: 0.52, z0: -0.385, z1: 0.385 },
    rear: { z: 0.384, y0: 0.16, y1: 0.46, w: 0.205 },
    nose: { z: -0.385, y0: 0.16, y1: 0.24, w: 0.2 },
    lid: { z0: -0.34, z1: 0.36, y: 0.585, w: 0.205 },
    axles: [-0.26, 0, 0.26],
    wheel: wheel(0.222, 0.092),
    mast: { y: 0.585, z: -0.34, r: 0 },
    brake: { y0: 0.475, y1: 0.505, w: 0.18 },
    pennant: [-0.205, 0.575, 0.33],
    lamps: [0.17, 0.3, -0.388, 0.028],
  },
  gulp: {
    hull: { w: 0.222, y0: 0.18, y1: 0.63, z0: -0.33, z1: 0.32 },
    rear: { z: 0.312, y0: 0.19, y1: 0.52, w: 0.165 },
    nose: { z: -0.32, y0: 0.18, y1: 0.26, w: 0.15 },
    lid: { z0: -0.08, z1: 0.24, y: 0.78, w: 0.12 },
    axles: [-0.23, 0.23],
    wheel: wheel(0.232, 0.13, 0.038),
    mast: { y: 0.78, z: -0.16, r: 0 },
    brake: { y0: 0.555, y1: 0.585, w: 0.145 },
    pennant: [-0.13, 0.74, 0.2],
    lamps: [0.1, 0.55, -0.32, 0.055],
    view: { back: 1.06, up: 0.12 },
  },
  strider: {
    hull: { w: 0.185, y0: 0.4, y1: 0.63, z0: -0.31, z1: 0.31 },
    rear: { z: 0.309, y0: 0.37, y1: 0.58, w: 0.165 },
    nose: { z: -0.31, y0: 0.37, y1: 0.46, w: 0.13 },
    lid: { z0: -0.17, z1: 0.29, y: 0.695, w: 0.15 },
    floor: 0.34,
    axles: [-0.285, 0.285],
    wheel: wheel(0.236, 0.125, 0.035),
    leg: { y: 0.44 },
    mast: { y: 0.69, z: -0.26, r: 0.05 },
    brake: { y0: 0.595, y1: 0.62, w: 0.13 },
    pennant: [-0.15, 0.66, 0.24],
    lamps: [0.09, 0.5, -0.33, 0.03],
    view: { back: 1.03, up: 0.07 },
  },
  burro: {
    hull: { w: 0.232, y0: 0.13, y1: 0.56, z0: -0.4, z1: 0.395 },
    rear: { z: 0.392, y0: 0.17, y1: 0.48, w: 0.185 },
    nose: { z: -0.39, y0: 0.13, y1: 0.24, w: 0.16 },
    lid: { z0: -0.02, z1: 0.36, y: 0.645, w: 0.18 },
    axles: [-0.262, 0.262],
    wheel: wheel(0.212, 0.1),
    mast: { y: 0.645, z: -0.12, r: 0.055 },
    brake: { y0: 0.5, y1: 0.53, w: 0.17 },
    pennant: [-0.19, 0.62, 0.32],
    lamps: [0.15, 0.31, -0.392, 0.035],
    view: { back: 1.03, up: 0.05 },
  },
}

// How a kind drives. mass in kg without parts, heavy = height of the centre of
// mass, agile = factor on the turning speed, travel = factor on the springs.
const DRIVE = {
  courier: { mass: 27.1, heavy: 0.205, agile: 1, travel: 1 },
  pebble: { mass: 25, heavy: 0.185, agile: 1.02, travel: 0.95 },
  cupid: { mass: 24.5, heavy: 0.23, agile: 1.05, travel: 1 },
  picnic: { mass: 26, heavy: 0.25, agile: 1.02, travel: 1.05 },
  pip: { mass: 22.5, heavy: 0.215, agile: 1.08, travel: 1 },
  barrow: { mass: 27, heavy: 0.24, agile: 1.02, travel: 1.15 },
  icebox: { mass: 31, heavy: 0.19, agile: 0.95, travel: 0.9 },
  gulp: { mass: 26.5, heavy: 0.26, agile: 1.03, travel: 1.05 },
  strider: { mass: 25.5, heavy: 0.3, agile: 1.02, travel: 1.45 },
  burro: { mass: 30.5, heavy: 0.23, agile: 0.93, travel: 1 },
}

const WORDS = {
  courier: ['Courier', 'Six wheels, a low box and a sensor turret. Steady everywhere.'],
  pebble: ['Pebble', 'Small, round and light. Stays low in fast corners.'],
  picnic: ['Picnic', 'A tall cooler on four thin wheels. Leans in corners, easy to steer.'],
  pip: ['Pip', 'A box with a screen for a face on the wheels of a model truck. Turns on a coin.'],
  barrow: ['Barrow', 'A tub with two eyes on four big wheels. Rolls over bumps.'],
  cupid: ['Cupid', 'All face, and it likes everybody. Light and quick to turn.'],
  icebox: ['Icebox', 'A plain box on six wheels. Heavy and hard to push around.'],
  gulp: ['Gulp', 'Round and always hungry. Its mouth is the door.'],
  strider: ['Strider', 'Wheels on four legs. Bumps hardly reach the body.'],
  burro: ['Burro', 'A small van with a long back. Holds its line.'],
}

/** For the garage: [{ id, name, text }], the default first. */
export const KINDS = Object.keys(BODIES).map(id => ({
  id,
  name: WORDS[id][0],
  text: WORDS[id][1],
}))
export const DEFAULT = 'courier'
export const MOUNTS = Object.fromEntries(
  Object.entries(BODIES).map(([id, b]) => [id, Object.freeze({ id, ...make(b) })]),
)
/** For the paint: the painted box of every kind. */
export const SHELLS = Object.fromEntries(Object.entries(MOUNTS).map(([id, m]) => [id, m.shell]))

/** The id of the kind of a loadout. Missing or unknown = the default. */
export const kindOf = loadout =>
  typeof loadout?.kind === 'string' && Object.hasOwn(MOUNTS, loadout.kind) ? loadout.kind : DEFAULT
/** The attach points of a loadout. */
export const mounts = loadout => MOUNTS[kindOf(loadout)]

// The rover of today, exactly as the simulation knows it.
const COURIER = {
  radius: 0.105,
  tread: 0.026,
  body: { wide: 0.273, long: 0.391, low: 0.045, high: 0.61, waist: 0.235 },
}
const round = v => Math.round(v * 1000) / 1000

/** What the simulation needs: `player.chassis` in the notes of the area physics. */
export function chassis(loadout) {
  const id = kindOf(loadout)
  const m = MOUNTS[id]
  const { x, r, w } = m.wheel
  return {
    wheels: m.axles.flatMap(z => [
      [-x, z],
      [x, z],
    ]),
    radius: round(r + 0.002),
    tread: round(w * 0.7),
    body: {
      wide: round(Math.max(m.hull.w, x + w)),
      long: round(Math.max(-m.hull.z0, m.hull.z1, m.axles.at(-1) + r)),
      low: round(Math.max(0.045, m.floor - 0.066)),
      high: m.lid.y,
      waist: m.hull.w,
    },
    ...(id === DEFAULT && COURIER),
    ...DRIVE[id],
  }
}

const dice = seed => {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// The liveries (loadout.skin) that suit a kind, the best first.
const SUITS = {
  courier: [0, 3],
  pebble: [0, 6],
  picnic: [6, 4],
  pip: [2, 4],
  barrow: [3, 0],
  cupid: [1, 5],
  icebox: [4, 2],
  gulp: [1, 6],
  strider: [5, 7],
  burro: [4, 7],
}

/**
 * The kinds of the rivals: all different, none like the player as long as there
 * are enough, the same for the same seed. -> [{ kind, skin }], one per rival
 */
export function rivalKinds(count, seed, mine = {}) {
  const roll = dice(Math.imul(seed | 0, 2654435761) ^ 0x51ed27)
  const own = kindOf(mine)
  const deck = KINDS.map(k => k.id).filter(id => id !== own)
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  const used = new Set([mine.skin | 0])
  return Array.from({ length: count }, (_, i) => {
    const kind = deck[i % deck.length]
    const free = [...SUITS[kind], 0, 1, 2, 3, 4, 5, 6, 7]
    const skin = free.find(s => !used.has(s)) ?? SUITS[kind][0]
    used.add(skin)
    return { kind, skin }
  })
}
