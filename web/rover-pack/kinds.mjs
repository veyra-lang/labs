// The kinds of rovers: what everybody else needs to know about a body.
// Plain numbers and no browser code, so tests and a server can import it.
//
// The frame of a rover: x right, y up, z back, in metres. y = 0 is the road and
// z = 0 the middle between the first and the last axle. The models stand in
// kinds/*.mjs and are built from the same numbers.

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
//   neck    (a head that turns) the depth of the axis it turns around
//   track   (a kind on belts) the wheels that the belt runs around
//   seat    where the camera on the roof is: [depth, height]
const make = m => ({
  floor: m.hull.y0 - 0.06,
  leg: { y: m.hull.y0 + 0.05 },
  number: {
    z0: m.hull.z0 * 0.5,
    z1: m.hull.z1 * 0.5,
    y0: m.hull.y0 + (m.hull.y1 - m.hull.y0) * 0.24,
    y1: m.hull.y0 + (m.hull.y1 - m.hull.y0) * 0.86,
  },
  seat: [0.36, 0.795],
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
  // The painted box. free = where the wall is flat: the number stays inside.
  shell: {
    x: m.hull.w,
    y: [m.hull.y0, m.lid.y],
    z: [m.hull.z0, m.hull.z1],
    ...m.shell,
  },
})
/** A lid that climbs by `up` towards the back, between the depths a and b. */
export const climb = (z, a, b) => {
  const t = Math.min(1, Math.max(0, (z - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const rise = (up, a, b) => (y, z) => [y + up * climb(z, a, b), z]
const wheel = (x, r, w = 0.037) => ({ x, y: r + 0.002, r, w })

const BODIES = {
  courier: {
    hull: { w: 0.235, y0: 0.186, y1: 0.548, z0: -0.393, z1: 0.39 },
    rear: { z: 0.396, y0: 0.18, y1: 0.485, w: 0.2 },
    nose: { z: -0.393, y0: 0.18, y1: 0.29, w: 0.2 },
    lid: { z0: -0.152, z1: 0.389, y: 0.609, w: 0.2 },
    floor: 0.111,
    axles: [-0.286, 0, 0.286],
    wheel: { x: 0.235, y: 0.105, r: 0.103, w: 0.037 },
    arch: { x: 0.237, y: 0.255, half: 0.086 },
    leg: { y: 0.238 },
    mast: { y: 0.611, z: -0.248, r: 0.086 },
    brake: { y0: 0.488, y1: 0.556, w: 0.144 },
    number: { z0: -0.12, z1: 0.31, y0: 0.27, y1: 0.5 },
    pennant: [-0.25, 0.51, -0.076],
    lamps: [0.104, 0.406, -0.4, 0.05],
    shell: { x: 0.236, y: [0.2, 0.6], z: [-0.38, 0.38] },
  },
  rookie: {
    hull: { w: 0.219, y0: 0.13, y1: 0.392, z0: -0.352, z1: 0.35 },
    rear: { z: 0.348, y0: 0.15, y1: 0.36, w: 0.14 },
    nose: { z: -0.335, y0: 0.12, y1: 0.2, w: 0.13 },
    lid: { z0: -0.25, z1: 0.07, y: 0.436, w: 0.15, bend: rise(0.052, -0.34, 0.2) },
    floor: 0.1,
    axles: [-0.25, 0, 0.25],
    wheel: wheel(0.234, 0.092),
    mast: { y: 0.468, z: 0.215, r: 0.085 },
    seat: [0.1, 0.63],
    brake: { y0: 0.398, y1: 0.424, w: 0.14 },
    number: { z0: -0.08, z1: 0.16, y0: 0.255, y1: 0.37 },
    pennant: [0, 0.655, 0.19],
    lamps: [0.098, 0.318, -0.36, 0.018],
    hinge: [0.4, -0.32],
    cargo: { z: -0.1, w: 0.26, l: 0.3, y0: 0.2, y1: 0.38 },
    shell: { free: [-0.15, 0.303], x: 0.222, y: [0.236, 0.47], z: [-0.355, 0.352] },
  },
  loaf: {
    hull: { w: 0.225, y0: 0.13, y1: 0.41, z0: -0.352, z1: 0.35 },
    rear: { z: 0.35, y0: 0.19, y1: 0.4, w: 0.14 },
    nose: { z: -0.338, y0: 0.13, y1: 0.24, w: 0.12 },
    lid: { z0: -0.24, z1: 0.05, y: 0.478, w: 0.13, bend: rise(0.112, -0.33, 0.14) },
    floor: 0.105,
    axles: [-0.248, 0, 0.248],
    wheel: wheel(0.236, 0.095),
    mast: { y: 0.63, z: 0.175, r: 0.07 },
    seat: [0.075, 0.7],
    brake: { y0: 0.42, y1: 0.446, w: 0.13 },
    number: { z0: -0.08, z1: 0.16, y0: 0.265, y1: 0.39 },
    pennant: [-0.2415, 0.4, 0.056],
    lamps: [0.112, 0.33, -0.36, 0.019],
    hinge: [0.416, -0.32],
    cargo: { z: -0.1, w: 0.26, l: 0.3, y0: 0.2, y1: 0.4 },
    shell: { free: [-0.15, 0.282], x: 0.228, y: [0.14, 0.58], z: [-0.355, 0.352] },
  },
  pebble: {
    hull: { w: 0.226, y0: 0.15, y1: 0.439, z0: -0.352, z1: 0.349 },
    rear: { z: 0.35, y0: 0.18, y1: 0.385, w: 0.12 },
    nose: { z: -0.355, y0: 0.14, y1: 0.28, w: 0.11 },
    lid: { z0: -0.2, z1: 0.2, y: 0.5185, w: 0.12 },
    floor: 0.108,
    axles: [-0.235, 0, 0.235],
    wheel: wheel(0.236, 0.1),
    mast: { y: 0.439, z: -0.35, r: 0 },
    brake: { y0: 0.409, y1: 0.435, w: 0.13 },
    pennant: [0.2425, 0.365, 0.05],
    lamps: [0.085, 0.33, -0.36, 0.0205],
    hinge: [0.445, -0.33],
    shell: { free: [-0.2, 0.271], x: 0.23, y: [0.246, 0.445], z: [-0.355, 0.352] },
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
    shell: { free: [-0.3, 0.316] },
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
    pennant: [-0.2225, 0.47, 0.068],
    lamps: [0.028, 0.142, -0.333, 0.0165],
    hinge: [0.54, -0.224],
    cargo: { z: 0.04, w: 0.25, l: 0.36, y0: 0.3, y1: 0.5 },
    shell: { free: [-0.2, 0.284] },
  },
  barrow: {
    hull: { w: 0.2105, y0: 0.262, y1: 0.574, z0: -0.327, z1: 0.317 },
    rear: { z: 0.31, y0: 0.28, y1: 0.5, w: 0.15 },
    nose: { z: -0.293, y0: 0.125, y1: 0.24, w: 0.1 },
    lid: { z0: -0.27, z1: 0.09, y: 0.6055, w: 0.16 },
    floor: 0.112,
    axles: [-0.218, 0.218],
    wheel: wheel(0.238, 0.14, 0.034),
    leg: { y: 0.24 },
    mast: { y: 0.6, z: 0.235, r: 0.12 },
    brake: { y0: 0.505, y1: 0.531, w: 0.14 },
    pennant: [-0.2265, 0.52, -0.05],
    lamps: [0.054, 0.436, -0.34, 0.051],
    hinge: [0.58, -0.305],
    cargo: { z: -0.1, w: 0.25, l: 0.31, y0: 0.33, y1: 0.55 },
    shell: { free: [-0.2, 0.293], x: 0.2125, y: [0.266, 0.6], z: [-0.33, 0.322] },
    seat: [0.085, 0.76],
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
    pennant: [0.2375, 0.45, 0.058],
    lamps: [0.075, 0.148, -0.326, 0.02],
    hinge: [0.518, -0.112],
    cargo: { z: 0.1, w: 0.27, l: 0.3, y0: 0.27, y1: 0.5 },
    shell: { free: [-0.2, 0.296] },
  },
  goose: {
    hull: { w: 0.198, y0: 0.215, y1: 0.556, z0: -0.297, z1: 0.291 },
    rear: { z: 0.294, y0: 0.23, y1: 0.485, w: 0.13 },
    nose: { z: -0.292, y0: 0.22, y1: 0.29, w: 0.12 },
    lid: { z0: -0.055, z1: 0.24, y: 0.6035, w: 0.13 },
    floor: 0.108,
    axles: [-0.25, 0, 0.25],
    wheel: wheel(0.237, 0.07, 0.036),
    leg: { y: 0.16 },
    mast: { y: 0.6, z: -0.19, r: 0.066 },
    brake: { y0: 0.498, y1: 0.526, w: 0.12 },
    pennant: [-0.214, 0.47, -0.05],
    lamps: [0.085, 0.285, -0.306, 0.018],
    hinge: [0.562, -0.062],
    cargo: { z: 0.12, w: 0.24, l: 0.24, y0: 0.3, y1: 0.53 },
    neck: -0.19,
    // The line of the belts: [z, y, radius] of the wheels it runs around.
    track: [
      [0.25, 0.07, 0.062],
      [0, 0.07, 0.062],
      [-0.25, 0.07, 0.062],
      [-0.262, 0.212, 0.046],
    ],
    shell: { free: [-0.036, 0.24] },
  },
}

// How a kind drives. mass in kg without parts, heavy = height of the centre of
// mass, agile = factor on the turning speed, travel = factor on the springs,
// air = factor on the drag of the air: how big the nose is and how round.
const DRIVE = {
  courier: { mass: 27.1, heavy: 0.205, agile: 1, travel: 1, air: 1 },
  rookie: { mass: 26.3, heavy: 0.185, agile: 0.98, travel: 0.9, air: 0.84 },
  loaf: { mass: 26.5, heavy: 0.2, agile: 0.97, travel: 1, air: 0.8 },
  pebble: { mass: 25.2, heavy: 0.19, agile: 1.02, travel: 0.9, air: 0.72 },
  picnic: { mass: 25.5, heavy: 0.225, agile: 1.08, travel: 1.05, air: 1.2 },
  pip: { mass: 23, heavy: 0.22, agile: 1.16, travel: 1.05, air: 1 },
  barrow: { mass: 27.5, heavy: 0.22, agile: 0.94, travel: 1.25, air: 1.12 },
  cupid: { mass: 23.8, heavy: 0.23, agile: 1.12, travel: 1, air: 0.94 },
  goose: { mass: 29.5, heavy: 0.21, agile: 1.06, travel: 1.05, air: 1.04 },
}

// What the wheels and the motors of a kind do to the parts in it, as factors.
//   firm    grip on asphalt, wet asphalt      rough  on brick, timber, stone
//   loose   on sand, mud, snow                ice    on ice
//   sink    how deep it sinks into soft ground
//   torque  the push of the motor             free   its top speed
//   roll    added to the drag of the tires    plate  added to the armour
const PLAIN = {
  firm: 1,
  rough: 1,
  loose: 1,
  ice: 1,
  sink: 1,
  torque: 1,
  free: 1,
  roll: 0,
  plate: 0,
}
const NATURE = {
  // Low, on small wheels: they start well and hate holes.
  rookie: { firm: 1.02, rough: 0.96, loose: 0.97, torque: 1.05, sink: 1.05 },
  // Round, with long gears. It takes its time to get there.
  loaf: { torque: 0.92, free: 1.012, rough: 0.99 },
  // The smallest nose and hard, narrow tires.
  pebble: { firm: 1.03, rough: 0.94, loose: 0.93, ice: 0.95, sink: 1.1, free: 1.01 },
  // Thin wheels roll easily and cut through water to the road, but sink in sand.
  picnic: { firm: 0.99, torque: 1.09, free: 0.997, loose: 0.97, sink: 1.1, roll: -0.004 },
  // Wide knobbly wheels on a light body.
  pip: { firm: 0.95, rough: 1.05, loose: 1.09, ice: 1.02, sink: 0.88, free: 0.985 },
  // Big wheels roll over what others fall into. Big wheels are also slow to spin up.
  barrow: {
    firm: 0.98,
    rough: 1.08,
    loose: 1.04,
    sink: 0.9,
    torque: 0.94,
    free: 1.007,
    plate: 0.35,
  },
  // Light, on city tires.
  cupid: { firm: 1.02, rough: 0.96, loose: 0.94, ice: 0.97, torque: 1.02, free: 0.99 },
  // Belts: a big foot on soft ground, and a lot of rubber to turn round.
  goose: {
    firm: 0.95,
    rough: 1.04,
    loose: 1.16,
    ice: 1.22,
    sink: 0.72,
    torque: 1.12,
    free: 0.975,
    roll: 0.008,
    plate: 0.35,
  },
}
/** What a kind does to the parts in it: see PLAIN. */
export const natureOf = kind => ({ ...PLAIN, ...NATURE[kind] })

const WORDS = {
  courier: ['Courier', 'Six wheels, a low box and a sensor turret. Steady everywhere.'],
  rookie: ['Rookie', 'The first of its family: low, on small wheels, strong uphill.'],
  loaf: ['Loaf', 'Round and slippery with long gears. Slow to start, hard to catch.'],
  pebble: ['Pebble', 'The smallest nose of all. Loves smooth roads, hates holes.'],
  picnic: ['Picnic', 'A tall cooler on thin wheels. Jumps off the line, but pushes a lot of air.'],
  pip: ['Pip', 'A light box on the wheels of a model truck. Turns on a coin.'],
  barrow: ['Barrow', 'A tub on four big wheels. Rolls over what others fall into, turns wide.'],
  goose: [
    'Goose',
    'Rubber belts and a head that looks where it steers. At home where others sink.',
  ],
  cupid: ['Cupid', 'All face and very light. The best grip in corners, little on dirt.'],
}

// Where a kind is at home, measured on circuits of every road.
const HOMES = {
  courier: 'A bit of everything',
  rookie: 'Hills and dry asphalt',
  loaf: 'Long straights',
  pebble: 'Fast, smooth roads',
  picnic: 'Standing starts and tight streets',
  pip: 'Sand, mud and hairpins',
  barrow: 'Stone, brick and holes',
  goose: 'Snow, ice and deep mud',
  cupid: 'Corner after corner',
}

/** For the garage: [{ id, name, text, home }], the default first. */
export const KINDS = Object.keys(BODIES).map(id => ({
  id,
  name: WORDS[id][0],
  text: WORDS[id][1],
  home: HOMES[id],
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

// ---- bigger wheels, longer springs ----
// r, w = factors on the size of a wheel, out = how much wider it stands, apart =
// how much farther the axles stand from each other, so that the wheels have room.
const WHEELS = [
  { r: 1, w: 1, out: 0, apart: 1 },
  { r: 1.07, w: 1.1, out: 0.003, apart: 1 },
  { r: 1.15, w: 1.22, out: 0.009, apart: 1 },
  { r: 1.26, w: 1.38, out: 0.02, apart: 1.02 },
  { r: 1.42, w: 1.58, out: 0.036, apart: 1.1 },
]
// How much each suspension lifts the body, in metres, and its travel as a factor.
const LIFT = [0, 0.014, 0.03, 0.05, 0.076]
const LONGER = [1, 1.04, 1.09, 1.16, 1.25]
const step = (v, list) => (Number.isInteger(v) && v > 0 ? Math.min(v, list.length - 1) : 0)
const stances = new Map()

/**
 * The attach points of a loadout with its wheels and springs. They are places in
 * the frame of the body, which stands `up` metres higher than that of a new rover,
 * so only the wheels and the legs move in it.
 */
export function mounts(loadout) {
  const id = kindOf(loadout)
  const m = MOUNTS[id]
  const wheels = step(loadout?.build?.wheels, WHEELS)
  const springs = step(loadout?.build?.springs, LIFT)
  if (!wheels && !springs) return m
  const key = [id, wheels, springs].join()
  let made = stances.get(key)
  if (made) return made
  const size = WHEELS[wheels]
  const { x, r, w } = m.wheel
  let axles = m.axles
  let big = r
  let up = LIFT[springs]
  if (m.track)
    // A belt keeps its wheels. Bigger steps give it longer brackets.
    up += [0, 0.01, 0.022, 0.036, 0.054][wheels]
  else {
    axles = m.axles.map(z => z * size.apart)
    const gap = Math.min(...m.axles.slice(1).map((z, i) => z - m.axles[i]))
    // A kind that has big wheels already grows in smaller steps to the same end.
    const last = WHEELS.at(-1)
    const most = Math.min(last.r, (gap * last.apart) / 2 / r - 0.006 / r, 0.156 / r)
    big = r * (1 + ((size.r - 1) * (most - 1)) / (last.r - 1))
    up += 2.1 * (big - r)
  }
  const wide = w * size.w
  made = Object.freeze({
    ...m,
    key,
    up,
    axles,
    wheel: { x: x + (wide - w) * 0.6 + size.out, y: big + 0.002 - up, r: big, w: wide },
    // Longer legs start a little higher in the body, too.
    travel: LONGER[springs],
    stance: { wheels, springs },
  })
  stances.set(key, made)
  return made
}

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
  const m = mounts(loadout)
  const { x, r, w } = m.wheel
  const up = m.up ?? 0
  const made = {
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
  if (!m.stance) return made
  const { body } = made
  return {
    ...made,
    radius: round(r + 0.002),
    tread: round((made.tread * w) / MOUNTS[id].wheel.w),
    // Big wheels, long arms and their steel hang low, so the middle hardly rises. With
    // half of the lift it would roll over twice a lap.
    heavy: round(made.heavy + up * 0.06),
    travel: round(made.travel * m.travel),
    body: {
      ...body,
      wide: round(Math.max(body.wide, x + w)),
      long: round(Math.max(body.long, m.axles.at(-1) + r)),
      low: round(body.low + up),
      high: round(body.high + up),
    },
  }
}

const shades = new Map()
/**
 * What hides the sky from the ground, for the area light: the box, the frame
 * between the wheels and the wheels, right half, in metres. One object per shape.
 */
export function shade(loadout) {
  const m = mounts(loadout)
  if (!shades.has(m)) shades.set(m, shadeOf(m))
  return shades.get(m)
}
function shadeOf({ hull, floor, lid, wheel, axles, up = 0 }) {
  return {
    body: {
      x: hull.w - 0.02,
      z0: hull.z0 + 0.018,
      z1: hull.z1 - 0.015,
      y0: hull.y0 + 0.01 + up,
      y1: lid.y - 0.03 + up,
    },
    frame: {
      x: wheel.x - wheel.w - 0.033,
      z0: axles[0] - wheel.r * 0.7,
      z1: axles.at(-1) + wheel.r * 0.7,
      y0: floor + up,
      y1: hull.y0 + 0.02 + up,
    },
    wheels: axles.map(z => ({ x: wheel.x, z, r: wheel.r + 0.002, half: wheel.w - 0.003 })),
  }
}
export const SHADES = Object.fromEntries(Object.entries(MOUNTS).map(([id, m]) => [id, shadeOf(m)]))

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
  rookie: [0, 2],
  loaf: [0, 1],
  pebble: [0, 6],
  picnic: [6, 4],
  pip: [2, 4],
  barrow: [3, 0],
  cupid: [1, 5],
  goose: [4, 0],
}

/** The livery that a new rover of a kind comes in. */
export const livery = kind => SUITS[kind]?.[0] ?? 0

/** Count only bots. The same field is used for a live race and its replay. */
export function rivalKinds(count, seed, mine = {}) {
  const roll = dice(Math.imul(seed | 0, 2654435761) ^ 0x51ed27)
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }
  const own = kindOf(mine)
  const deck = shuffle(KINDS.map(k => k.id).filter(id => id !== DEFAULT && id !== own))
  // Offer all eight other models before repeating one. Avoid the player's
  // own non-Courier for as long as there are alternatives.
  if (own !== DEFAULT) deck.push(own)
  const couriers = Math.round((count * 2) / 3)
  const field = shuffle(
    Array.from({ length: count }, (_, i) =>
      i < couriers ? DEFAULT : deck[(i - couriers) % deck.length],
    ),
  )
  let used = new Set([mine.skin | 0])
  return field.map(kind => {
    if (used.size === 8) used = new Set()
    const free = shuffle([0, 1, 2, 3, 4, 5, 6, 7])
    const skin = (count <= 7 ? [...SUITS[kind], ...free] : free).find(s => !used.has(s))
    used.add(skin)
    return { kind, skin }
  })
}
