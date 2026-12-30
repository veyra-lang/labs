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
    hull: { w: 0.224, y0: 0.18, y1: 0.45, z0: -0.375, z1: 0.36 },
    rear: { z: 0.352, y0: 0.18, y1: 0.4, w: 0.165 },
    nose: { z: -0.36, y0: 0.18, y1: 0.28, w: 0.14 },
    lid: { z0: -0.2, z1: 0.3, y: 0.545, w: 0.15 },
    axles: [-0.25, 0, 0.25],
    wheel: wheel(0.226, 0.1),
    mast: { y: 0.47, z: -0.35, r: 0 },
    brake: { y0: 0.415, y1: 0.445, w: 0.15 },
    pennant: [-0.155, 0.47, 0.285],
    lamps: [0.12, 0.36, -0.365, 0.03],
  },
  pip: {
    hull: { w: 0.205, y0: 0.15, y1: 0.5, z0: -0.3, z1: 0.29 },
    rear: { z: 0.288, y0: 0.16, y1: 0.44, w: 0.165 },
    nose: { z: -0.3, y0: 0.15, y1: 0.21, w: 0.16 },
    lid: { z0: -0.2, z1: 0.25, y: 0.575, w: 0.15 },
    axles: [-0.2, 0.2],
    wheel: wheel(0.228, 0.115, 0.038),
    mast: { y: 0.575, z: -0.2, r: 0 },
    brake: { y0: 0.455, y1: 0.485, w: 0.14 },
    pennant: [-0.165, 0.555, 0.2],
    lamps: [0.15, 0.2, -0.3, 0.022],
  },
  barrow: {
    hull: { w: 0.208, y0: 0.2, y1: 0.6, z0: -0.33, z1: 0.32 },
    rear: { z: 0.318, y0: 0.2, y1: 0.53, w: 0.17 },
    nose: { z: -0.31, y0: 0.2, y1: 0.3, w: 0.16 },
    lid: { z0: -0.12, z1: 0.3, y: 0.66, w: 0.16 },
    axles: [-0.24, 0.24],
    wheel: wheel(0.236, 0.14, 0.038),
    mast: { y: 0.66, z: -0.22, r: 0.06 },
    brake: { y0: 0.545, y1: 0.575, w: 0.15 },
    pennant: [-0.18, 0.62, 0.29],
    lamps: [0.09, 0.47, -0.335, 0.05],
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
  butler: {
    hull: { w: 0.215, y0: 0.21, y1: 0.78, z0: -0.29, z1: 0.29 },
    rear: { z: 0.289, y0: 0.21, y1: 0.66, w: 0.18 },
    nose: { z: -0.29, y0: 0.21, y1: 0.33, w: 0.17 },
    lid: { z0: -0.12, z1: 0.27, y: 0.85, w: 0.17 },
    axles: [-0.235, 0.235],
    wheel: wheel(0.232, 0.112),
    mast: { y: 0.85, z: -0.2, r: 0.06 },
    brake: { y0: 0.69, y1: 0.72, w: 0.15 },
    pennant: [-0.18, 0.81, 0.24],
    lamps: [0.15, 0.36, -0.293, 0.026],
    view: { back: 1.1, up: 0.17 },
  },
  bento: {
    hull: { w: 0.238, y0: 0.12, y1: 0.63, z0: -0.35, z1: 0.35 },
    rear: { z: 0.349, y0: 0.17, y1: 0.54, w: 0.18 },
    nose: { z: -0.35, y0: 0.13, y1: 0.24, w: 0.18 },
    lid: { z0: -0.1, z1: 0.32, y: 0.71, w: 0.18 },
    axles: [-0.235, 0.235],
    wheel: wheel(0.212, 0.1),
    mast: { y: 0.71, z: -0.22, r: 0.05 },
    brake: { y0: 0.565, y1: 0.595, w: 0.16 },
    pennant: [-0.19, 0.69, 0.28],
    lamps: [0.17, 0.27, -0.353, 0.026],
    view: { back: 1.04, up: 0.08 },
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
  goose: {
    hull: { w: 0.205, y0: 0.17, y1: 0.42, z0: -0.335, z1: 0.36 },
    rear: { z: 0.358, y0: 0.17, y1: 0.37, w: 0.17 },
    nose: { z: -0.335, y0: 0.17, y1: 0.28, w: 0.15 },
    lid: { z0: -0.13, z1: 0.34, y: 0.49, w: 0.165 },
    axles: [-0.24, 0.24],
    wheel: wheel(0.234, 0.13, 0.038),
    mast: { y: 0.49, z: -0.25, r: 0.13 },
    brake: { y0: 0.385, y1: 0.415, w: 0.15 },
    pennant: [-0.17, 0.47, 0.29],
    lamps: [0.13, 0.33, -0.34, 0.024],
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
  pip: { mass: 22.5, heavy: 0.215, agile: 1.08, travel: 1 },
  barrow: { mass: 27, heavy: 0.24, agile: 1.02, travel: 1.15 },
  icebox: { mass: 31, heavy: 0.19, agile: 0.95, travel: 0.9 },
  butler: { mass: 28.5, heavy: 0.3, agile: 1.05, travel: 1 },
  bento: { mass: 29, heavy: 0.25, agile: 0.99, travel: 0.95 },
  gulp: { mass: 26.5, heavy: 0.26, agile: 1.03, travel: 1.05 },
  goose: { mass: 24, heavy: 0.21, agile: 1.05, travel: 1.1 },
  strider: { mass: 25.5, heavy: 0.3, agile: 1.02, travel: 1.45 },
  burro: { mass: 30.5, heavy: 0.23, agile: 0.93, travel: 1 },
}

const WORDS = {
  courier: ['Courier', 'Six wheels, a low box and a sensor turret. Steady everywhere.'],
  pebble: ['Pebble', 'Small, round and light. Stays low in fast corners.'],
  pip: ['Pip', 'A cube with a screen for a face. Turns on a coin.'],
  barrow: ['Barrow', 'Bright eyes, big wheels and a handle at the back. Rolls over bumps.'],
  icebox: ['Icebox', 'A plain box on six wheels. Heavy and hard to push around.'],
  butler: ['Butler', 'A tall cupboard with good manners. Leans in corners.'],
  bento: ['Bento', 'Four lockers behind a big friendly face. Calm and even.'],
  gulp: ['Gulp', 'Round and always hungry. Its mouth is the door.'],
  goose: ['Goose', 'A long neck and a light body. Quick to turn.'],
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
  pip: [2, 4],
  barrow: [3, 0],
  icebox: [4, 2],
  butler: [7, 5],
  bento: [1, 5],
  gulp: [1, 6],
  goose: [6, 3],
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
