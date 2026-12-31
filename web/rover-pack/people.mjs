// The people beside the road and their dogs: one shape for all of them. Every
// person takes the parts and colours they wear from a few numbers, and the
// shader bends their arms, turns their heads and draws faces and cloth.
import { Mold } from './goods.mjs'

const TAU = Math.PI * 2

// Parts: the first six are always there, the others only if a person wears them.
const HEAD = 0
const TORSO = 1
const LEGS = 2
const SLEEVE = 3
const SHOE = 4
const HAND = 5
export const WEAR = {
  short: 8,
  long: 9,
  beanie: 10,
  cap: 11,
  scarf: 12,
  skirt: 13,
  pack: 14,
  phone: 15,
  cup: 16,
  flag: 17,
  // Only on the coast: a board under the arm, a board on the water, its paddle, a towel.
  board: 18,
  raft: 19,
  paddle: 20,
  towel: 21,
}
// What a part hangs on.
const BODY = 0
const UPPER = [1, 3] // right, left
const LOWER = [2, 4]
const NECK = 5

export const POSE = {
  calm: 0,
  pockets: 1,
  film: 2,
  cup: 3,
  folded: 4,
  clap: 5,
  flag: 6,
  sit: 7,
  carry: 8,
  paddle: 9,
}

/**
 * Rings from the bottom to the top: [y, half width, half depth, x, z]. `square`
 * above 2 gives flat sides, `form(a, k)` changes the radius at an angle.
 */
function rings(m, sides, rows, part, bone, { square = 2, shade = 1, form = null } = {}) {
  m.part++
  const last = rows.length - 1
  m.sheet(sides, last, (u, v) => {
    const k = Math.round(v * last)
    const [y, w, d, x = 0, z = 0] = rows[k]
    const a = -u * TAU
    const s = Math.sin(a)
    const c = Math.cos(a)
    let r = square === 2 ? 1 : (Math.abs(s) ** square + Math.abs(c) ** square) ** (-1 / square)
    if (form) r *= form(a, k)
    return [[x + s * w * r, y, z + c * d * r], part / 32, bone / 8, 0xffffff, shade]
  })
}

/** A small box: middle, size, and how far it is tipped forward. */
function brick(m, [x, y, z], [w, h, d], part, bone, tip = 0) {
  const c = Math.cos(tip)
  const s = Math.sin(tip)
  const at = (a, b, e) => [x + a * w, y + b * h * c - e * d * s, z + b * h * s + e * d * c]
  const face = fn => {
    m.part++
    m.sheet(1, 1, (u, v) => [at(...fn(u - 0.5, v - 0.5)), part / 32, bone / 8, 0xffffff])
  }
  face((u, v) => [u, v, 0.5])
  face((u, v) => [-u, v, -0.5])
  face((u, v) => [0.5, v, -u])
  face((u, v) => [-0.5, v, u])
  face((u, v) => [u, 0.5, -v])
  face((u, v) => [u, -0.5, v])
}

/** A person 1.76 m high who looks along +z. `level` 0 to 2: how round. `coast`: with boards. */
export function personShape(T, level = 2, coast = false) {
  const m = new Mold(T)
  const n = many => Math.max(5, Math.round(many * [0.55, 0.75, 1][level]))
  for (const s of [-1, 1]) {
    const q = s > 0 ? 0 : 1
    // A shoe with a flat sole and a round toe.
    rings(
      m,
      n(9),
      [
        [0, 0.044, 0.128, 0.098 * s, 0.045],
        [0.03, 0.05, 0.134, 0.098 * s, 0.045],
        [0.065, 0.042, 0.098, 0.097 * s, 0.022],
        [0.12, 0.04, 0.05, 0.095 * s, -0.018],
      ],
      SHOE,
      BODY,
    )
    rings(
      m,
      n(9),
      [
        [0.055, 0.057, 0.068, 0.096 * s, -0.012],
        [0.14, 0.054, 0.061, 0.096 * s, -0.018],
        [0.32, 0.06, 0.068, 0.097 * s, -0.022],
        [0.48, 0.058, 0.064, 0.097 * s, 0.006],
        [0.68, 0.075, 0.084, 0.096 * s, 0.002],
        [0.87, 0.088, 0.1, 0.088 * s, -0.006],
      ],
      LEGS,
      BODY,
    )
    // The upper arm ends in a round elbow, the lower arm begins in it.
    rings(
      m,
      n(8),
      [
        [1.085, 0.03, 0.03, 0.234 * s, -0.012],
        [1.115, 0.05, 0.05, 0.232 * s, -0.012],
        [1.24, 0.054, 0.058, 0.219 * s, -0.004],
        [1.34, 0.057, 0.064, 0.2 * s, 0],
        [1.4, 0.046, 0.055, 0.181 * s, 0],
        [1.432, 0.02, 0.03, 0.15 * s, 0],
      ],
      SLEEVE,
      UPPER[q],
    )
    rings(
      m,
      n(8),
      [
        [0.855, 0.036, 0.04, 0.243 * s, 0.02],
        [0.875, 0.043, 0.047, 0.243 * s, 0.018],
        [1.0, 0.045, 0.049, 0.239 * s, 0.004],
        [1.115, 0.049, 0.05, 0.232 * s, -0.012],
        [1.15, 0.026, 0.028, 0.23 * s, -0.012],
      ],
      SLEEVE,
      LOWER[q],
    )
    rings(
      m,
      n(7),
      [
        [0.735, 0.011, 0.02, 0.24 * s, 0.036],
        [0.76, 0.018, 0.036, 0.241 * s, 0.034],
        [0.81, 0.021, 0.042, 0.243 * s, 0.028],
        [0.87, 0.026, 0.03, 0.243 * s, 0.02],
      ],
      HAND,
      LOWER[q],
    )
    if (level)
      rings(
        m,
        5,
        [
          [0.768, 0.007, 0.009, 0.226 * s, 0.078],
          [0.8, 0.011, 0.013, 0.228 * s, 0.07],
          [0.838, 0.01, 0.012, 0.236 * s, 0.048],
        ],
        HAND,
        LOWER[q],
      )
  }
  rings(
    m,
    n(16),
    [
      [0.8, 0.168, 0.118, 0, -0.004],
      [0.83, 0.184, 0.132, 0, -0.004],
      [0.93, 0.178, 0.128],
      [1.06, 0.164, 0.114],
      [1.2, 0.182, 0.124, 0, 0.004],
      [1.31, 0.19, 0.122, 0, 0.004],
      [1.4, 0.165, 0.1],
      [1.445, 0.112, 0.08, 0, -0.006],
      [1.475, 0.066, 0.066, 0, -0.008],
    ],
    TORSO,
    BODY,
    { square: 2.5 },
  )
  // The neck, then the head with a chin, cheeks and a nose.
  rings(
    m,
    n(9),
    [
      [1.44, 0.056, 0.058, 0, -0.012],
      [1.56, 0.05, 0.054, 0, -0.012],
    ],
    HEAD,
    BODY,
  )
  const skull = [
    [1.515, 0.024, 0.022, 0, 0.042],
    [1.53, 0.045, 0.058, 0, 0.022],
    [1.56, 0.06, 0.081, 0, 0.008],
    [1.594, 0.068, 0.092, 0, 0.002],
    [1.63, 0.073, 0.095],
    [1.67, 0.0755, 0.098, 0, -0.004],
    [1.71, 0.069, 0.092, 0, -0.008],
    [1.742, 0.048, 0.066, 0, -0.012],
    [1.757, 0.012, 0.016, 0, -0.012],
  ]
  const heads = level === 0 ? 10 : n(16)
  const nose = [0, 0, 0.03, 0.2, 0.09, 0, 0, 0, 0]
  rings(m, heads, skull, HEAD, NECK, {
    form: (a, k) => 1 + (Math.cos(a) > 0.985 ? nose[k] : 0),
  })
  if (level)
    for (const s of [-1, 1])
      rings(
        m,
        5,
        [
          [1.592, 0.006, 0.01, 0.072 * s, -0.004],
          [1.622, 0.013, 0.019, 0.076 * s, -0.008],
          [1.65, 0.006, 0.012, 0.077 * s, -0.01],
        ],
        HEAD,
        NECK,
      )
  // Hair lies over the skull; in front it goes under the skin below the hairline.
  const hair = (rows, part, edge) =>
    rings(m, heads, rows, part, NECK, {
      form: (a, k) => {
        const front = Math.cos(a)
        const line = edge[k]
        return front > line ? 0.82 : 1
      },
    })
  hair(
    [
      [1.572, 0.063, 0.086, 0, -0.018],
      [1.6, 0.075, 0.1, 0, -0.012],
      [1.65, 0.0825, 0.108, 0, -0.01],
      [1.695, 0.082, 0.107, 0, -0.008],
      [1.735, 0.068, 0.09, 0, -0.01],
      [1.768, 0.036, 0.048, 0, -0.01],
      [1.777, 0.002, 0.002, 0, -0.01],
    ],
    WEAR.short,
    [-0.55, -0.35, 0.05, 0.62, 2, 2, 2],
  )
  hair(
    [
      [1.36, 0.075, 0.03, 0, -0.105],
      [1.4, 0.098, 0.05, 0, -0.088],
      [1.5, 0.1, 0.078, 0, -0.05],
      [1.6, 0.094, 0.105, 0, -0.014],
      [1.66, 0.09, 0.112, 0, -0.01],
      [1.705, 0.084, 0.109, 0, -0.008],
      [1.745, 0.064, 0.084, 0, -0.01],
      [1.777, 0.028, 0.036, 0, -0.01],
      [1.782, 0.002, 0.002, 0, -0.01],
    ],
    WEAR.long,
    [2, 2, 0.05, 0.2, 0.42, 0.72, 2, 2, 2],
  )
  rings(
    m,
    heads,
    [
      [1.664, 0.09, 0.114, 0, -0.008],
      [1.67, 0.095, 0.12, 0, -0.008],
      [1.708, 0.094, 0.118, 0, -0.01],
      [1.712, 0.088, 0.112, 0, -0.01],
      [1.765, 0.076, 0.096, 0, -0.014],
      [1.805, 0.044, 0.056, 0, -0.018],
      [1.815, 0.004, 0.004, 0, -0.018],
    ],
    WEAR.beanie,
    NECK,
  )
  rings(
    m,
    6,
    [
      [1.803, 0.012, 0.012, 0, -0.018],
      [1.832, 0.036, 0.036, 0, -0.018],
      [1.862, 0.012, 0.012, 0, -0.018],
    ],
    WEAR.beanie,
    NECK,
  )
  rings(
    m,
    heads,
    [
      [1.68, 0.084, 0.108, 0, -0.008],
      [1.72, 0.083, 0.106, 0, -0.009],
      [1.76, 0.062, 0.08, 0, -0.012],
      [1.784, 0.022, 0.03, 0, -0.014],
      [1.787, 0.002, 0.002, 0, -0.014],
    ],
    WEAR.cap,
    NECK,
  )
  m.part++
  m.sheet(6, 1, (u, v) => {
    const a = (u - 0.5) * 2
    const out = v * (0.085 - 0.03 * a * a)
    const p = [a * 0.066, 1.692 - v * 0.012 - a * a * 0.012, 0.062 + 0.034 * (1 - a * a) + out]
    return [p, WEAR.cap / 32, NECK / 8, 0xffffff, 0.72]
  })
  rings(
    m,
    n(11),
    [
      [1.425, 0.098, 0.092, 0, 0.002],
      [1.45, 0.112, 0.112, 0, 0.008],
      [1.5, 0.104, 0.104, 0, 0.006],
      [1.535, 0.076, 0.078, 0, 0],
    ],
    WEAR.scarf,
    BODY,
  )
  brick(m, [0.055, 1.33, 0.142], [0.075, 0.27, 0.022], WEAR.scarf, BODY, 0.08)
  rings(
    m,
    n(16),
    [
      [0.5, 0.228, 0.19],
      [0.52, 0.228, 0.19],
      [0.7, 0.196, 0.152],
      [0.8, 0.171, 0.123, 0, -0.002],
      [0.92, 0.13, 0.08],
    ],
    WEAR.skirt,
    BODY,
    { form: a => 1 + 0.035 * Math.cos(a * 8) },
  )
  rings(
    m,
    n(9),
    [
      [0.99, 0.075, 0.03, 0, -0.18],
      [1.01, 0.135, 0.075, 0, -0.18],
      [1.2, 0.145, 0.085, 0, -0.185],
      [1.36, 0.125, 0.066, 0, -0.17],
      [1.41, 0.05, 0.02, 0, -0.155],
    ],
    WEAR.pack,
    BODY,
    { square: 4 },
  )
  // Things in the right hand. The phone stands upright when both arms are up.
  brick(m, [0.2, 0.745, 0.05], [0.078, 0.158, 0.012], WEAR.phone, LOWER[0], 2.42)
  rings(
    m,
    7,
    [
      [-0.062, 0.028, 0.028],
      [0.04, 0.036, 0.036],
      [0.042, 0.039, 0.039],
      [0.054, 0.036, 0.036],
      [0.055, 0, 0],
    ].map(([up, w, d]) => [up, w, d]),
    WEAR.cup,
    LOWER[0],
  )
  // The cup was made upright around zero: lay it into the hand of a bent arm.
  for (let k = m.group.length - 1; k >= 0 && m.group[k] === m.part; k--) {
    const [x, y, z] = m.at.slice(k * 3, k * 3 + 3)
    m.at[k * 3] = 0.215 + x
    m.at[k * 3 + 1] = 0.775 - z
    m.at[k * 3 + 2] = 0.07 + y
  }
  rings(
    m,
    4,
    [
      [0.38, 0.006, 0.006, 0.235, 0.05],
      [0.86, 0.006, 0.006, 0.235, 0.05],
    ],
    WEAR.flag,
    LOWER[0],
  )
  m.part++
  m.sheet(5, 1, (u, v) => [
    [0.235, 0.39 + v * 0.19 * (1 - u * 0.8) + u * 0.075, 0.055 + u * 0.3],
    WEAR.flag / 32,
    LOWER[0] / 8,
    0xffffff,
  ])
  if (coast) {
    // An outline with a point in front: two faces and the edge between them.
    const plank = (long, wide, thick, part, put) => {
      const line = t => (wide / 2) * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.06) ** 0.8) ** 0.55
      for (const s of [-1, 1]) {
        m.part++
        m.sheet(1, 9, (u, v) => {
          const x = (u - 0.5) * 2 * line(v) * 0.94
          const p = put(x, (s * thick) / 2, (v - 0.5) * long)
          return [p, part / 32, BODY / 8, 0xffffff, s > 0 ? 1 : 0.8]
        })
        m.part++
        m.sheet(1, 9, (u, v) => {
          const x = s * line(v) * (u ? 1 : 0.94)
          const p = put(x, u ? 0 : thick / 2, (v - 0.5) * long)
          return [p, part / 32, BODY / 8, 0xffffff, 0.9]
        })
      }
    }
    plank(2, 0.52, 0.06, WEAR.board, (x, y, z) => [0.3 + y, 0.98 + x, z + 0.1])
    plank(3, 0.78, 0.12, WEAR.raft, (x, y, z) => [x, y - 0.05, z + 0.1])
    rings(
      m,
      4,
      [
        [-0.42, 0.085, 0.012, 0.44, 0.42],
        [-0.12, 0.075, 0.012, 0.4, 0.4],
        [-0.02, 0.014, 0.014, 0.39, 0.39],
        [1.52, 0.014, 0.014, 0.1, 0.27],
      ],
      WEAR.paddle,
      BODY,
    )
    m.part++
    m.sheet(1, 1, (u, v) => [
      [(u - 0.5) * 0.95, 0.83, v * 1.75 - 0.6],
      WEAR.towel / 32,
      BODY / 8,
      0xffffff,
    ])
  }
  return m.bake()
}

const HAIR = [0x2a1c14, 0x4a3020, 0x7a5230, 0xc39a5c, 0x17120f, 0x9a948c, 0x8b3f26, 0x5a3b26]
const SKINS = [0xf0c4a0, 0xd9a077, 0xa86f4b, 0x7a4b32, 0xf3d0b4, 0xe4b48c]
// Coats and shirts, hats, trousers, second colours. One line for each island.
const CLOTHES = [
  [
    [0xc8553d, 0x2f6f73, 0xd9a13b, 0x54708f, 0xe7dcc8, 0x6d7f4e, 0x7d4b5e, 0x3d4a58],
    [0x3a3f48, 0x8b3a2a, 0xe7dcc8, 0x2f6f73],
    [0x2f3b50, 0x4b443c, 0x6b7787, 0x23262c],
    [0xf0e6d0, 0x2b3444, 0xd9a13b, 0xb8432f],
  ],
  [
    [0xf4efe2, 0xe8573a, 0x3a9fa0, 0xf2c14e, 0x6fb6d8, 0xf08a6c, 0x35527a],
    [0xe6cf9c, 0xf4efe2, 0xe8573a, 0x35527a],
    [0x3f6f8f, 0xd9c9a4, 0xb7543c, 0x2f4858],
    [0xf4efe2, 0x24486f, 0xe8573a, 0xf2c14e],
  ],
  [
    [0xe0b02c, 0x3f7a4e, 0xc4502e, 0x4a6b8a, 0x7a5a86, 0xd8ccb0, 0x59614a],
    [0x3f5a34, 0x8b3a2a, 0xa9763f, 0x2f3b50],
    [0x3b4a3a, 0x4b443c, 0x35465c, 0x5f5546],
    [0xf0e6d0, 0x2f3b2c, 0xe0b02c, 0x8b3a2a],
  ],
  [
    [0x2d5fa8, 0xc4372f, 0xe8a23c, 0x3f7a6a, 0x7f4a80, 0xe2e4e8, 0x35405a],
    [0xf3ead6, 0xc4372f, 0x24486f, 0xe8a23c, 0x3a3f48],
    [0x2b3444, 0x3c4452, 0x55433a, 0x22252b],
    [0xf5efe0, 0xc4372f, 0x24486f, 0xe8a23c],
  ],
  [
    [0xf28a1e, 0xe4d322, 0x33506e, 0x4b5560, 0xa03c34, 0x2f7a78, 0xd9d2c4],
    [0xf2c61f, 0xf4f2ea, 0x2f3b50, 0xd8452e],
    [0x2b3444, 0x3a3a3c, 0x4a5568, 0x5b5146],
    [0xf0e6d0, 0xf2c61f, 0x23262c, 0xd8452e],
  ],
  [
    [0xb8302a, 0x2f6b4f, 0x2d4f8e, 0xe0a63c, 0x7c3f6c, 0xe9e0d0, 0x3a4658],
    [0xf5efe0, 0xc4372f, 0x2f6b4f, 0xe8a23c, 0x24486f],
    [0x2b3444, 0x3c4452, 0x55433a, 0x22252b],
    [0xf5efe0, 0xc4372f, 0x2f6b4f, 0xe8b23c],
  ],
]

const ADULT = [0, 0, 1, 1, 2, 2, 3, 4, 5, 5, 6]
const CHILD = [POSE.calm, POSE.clap, POSE.flag, POSE.flag]

/**
 * What one person wears and does. `roll()` gives numbers from 0 to 1. `skate` is the
 * circle of a skater; below zero it is half the way of a walker. `role` is a POSE.
 * Returns { look: 4 numbers, style: 4, dyeA: 3, dyeB: 3 } for the shader.
 */
export function dressed(roll, region, { skate = 0, child = false, role = null } = {}) {
  const pick = list => list[Math.floor(roll() * list.length)]
  const winter = region === 3 || region === 5
  const warm = region === 1
  const [coats, hats, trousers, seconds] = CLOTHES[region] ?? CLOTHES[0]
  const coat = pick(coats)
  let other = pick(seconds)
  for (let q = 0; q < 6 && other === coat; q++) other = pick(seconds)
  const long = roll() < 0.48
  const wear = [long ? WEAR.long : WEAR.short]
  const chance = roll()
  if (winter ? chance < 0.72 : chance < 0.08) wear.push(WEAR.beanie)
  else if (chance > (region === 4 ? 0.5 : 0.8)) wear.push(WEAR.cap)
  if (roll() < (winter ? 0.62 : region === 0 ? 0.2 : 0)) wear.push(WEAR.scarf)
  const pose = role ?? (skate ? POSE.calm : pick(child ? CHILD : ADULT))
  if (long && pose < POSE.sit && roll() < 0.42) wear.push(WEAR.skirt)
  if (skate <= 0 && pose < POSE.sit && roll() < 0.22) wear.push(WEAR.pack)
  if (pose === POSE.film) wear.push(WEAR.phone)
  if (pose === POSE.cup) wear.push(WEAR.cup)
  if (pose === POSE.flag) wear.push(WEAR.flag)
  if (pose === POSE.sit) wear.push(WEAR.towel)
  if (pose === POSE.carry) wear.push(WEAR.board)
  if (pose === POSE.paddle) wear.push(WEAR.raft, WEAR.paddle)
  // 0 zip, 1 stripes, 2 two colours, 3 check, 4 down jacket, 5 a print. 8 more: short sleeves.
  let pattern = winter
    ? pick([0, 4, 4, 2, 3])
    : warm
      ? pick([1, 5, 5, 2, 1])
      : pick([0, 1, 2, 3, 0, 5])
  if (warm && roll() < 0.85) pattern += 8
  const tall = child ? 0.6 + roll() * 0.16 : (long ? 0.91 : 0.96) + roll() * 0.13
  const wide = child ? 1 : (long ? 0.9 : 0.97) + roll() * 0.16
  return {
    // The highest seeds have a beard.
    look: [roll() * (long || child ? 0.85 : 1), 0.5 + roll() * 0.5, tall, skate],
    style: [wear.reduce((sum, w) => sum + 2 ** (w - 8), 0), pose, pattern, wide],
    dyeA: [coat, pick(trousers), pick(child ? HAIR.slice(0, 5) : HAIR)],
    dyeB: [pick(hats), other, pick(SKINS)],
  }
}

export const PERSON = `
attribute vec4 place; attribute vec4 look; attribute vec4 style; attribute vec3 dyeA; attribute vec3 dyeB;
uniform float seconds; uniform vec4 who;
varying vec3 vCloth; varying vec3 vTrim; varying vec3 vAt; varying vec4 vWho;
mat2 spin(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
vec3 dye(float c){ vec3 v=vec3(mod(c,256.),mod(floor(c/256.),256.),floor(c/65536.))/255.; return v.zyx*v.zyx*(.72+.28*v.zyx); }
float worn(float mask,float part){ return mod(floor(mask/exp2(part-8.)+.001),2.); }
vec3 person(inout vec3 n){
  vec3 p=position; float part=floor(uv.x*32.+.5); float bone=floor(uv.y*8.+.5);
  float seed=look.x; float pose=floor(style.y+.5); float skate=max(0.,look.w),walk=max(0.,-look.w);
  // A walker goes to and fro on a line, gone is the way in metres.
  float lap=fract(seconds*.21/max(1.,walk)+seed)*2.; float gone=lap*2.*walk; float pace=sin(gone*4.3);
  vAt=p;
  vec2 to=who.xy-place.xz; float far=length(to);
  float seen=smoothstep(30.,17.,far)*step(0.,who.w);
  float glad=smoothstep(19.,8.,far)*step(0.,who.w)*who.z*look.y;
  if(skate>0.) glad=0.;
  float t=seconds*(1.+.25*seed)+seed*40.;
  vec3 coat=dye(dyeA.x),skin=dye(dyeB.z),extra=dye(dyeB.y),hair=dye(dyeA.z);
  bool bare=style.z>7.5;
  vCloth=part<.5?skin:part<1.5?coat:part<2.5?dye(dyeA.y):part<3.5?coat:part<4.5?mix(vec3(.03),extra,step(.6,seed)):part<5.5?(worn(style.x,12.)>.5&&!bare?extra*.8:skin):
    part<9.5?hair:part<11.5?dye(dyeB.x):part<12.5?extra:part<13.5?(seed>.5?coat:dye(dyeA.y)):part<14.5?mix(extra,vec3(.05,.07,.1),.5):part<17.5?extra:part<19.5?mix(dye(dyeB.x),vec3(.8,.76,.66),.35):extra;
  vTrim=part<.5?hair:(part>1.5&&part<3.5&&bare)?skin:extra;
  vWho=vec4(part,seed,style.z,glad);
    // Long hair covers the ears.
  if(part<.5&&bone>4.5&&worn(style.x,9.)>.5&&abs(p.x)>.0745) p.x*=.85;
  if(part>7.5&&worn(style.x,part)<.5) return place.xyz-vec3(0.,.3,0.);
  // Where the eyes go: to the rover that comes, else slowly around.
  float d=mod(atan(to.x,to.y)-place.w+9.42478,6.28319)-3.14159;
  d*=smoothstep(3.1,2.5,abs(d));
  float gaze=mix(.6*sin(t*.23)*sin(t*.11+seed*9.),clamp(d,-1.75,1.75),seen);
  if(skate>0.) gaze=.2*sin(t*.4);
  float body=clamp(gaze*.42,-.65,.65);
  if(bone>.5&&bone<4.5){
    float side=bone<2.5?1.:-1.;
    // Forward and outward at the shoulder; bend, inward and wave at the elbow.
    float f=.05+.03*sin(t*.8+side),b=.3,o=.07,w=.15,z=0.,up=0.;
    if(pose<.5) up=glad*step(.1,side*(seed-.4));
    else if(pose<1.5){ f=-.3; b=.98; o=.24; w=.75; up=glad*step(.5,side)*step(.45,seed); }
    else if(pose<2.5){ f=.76+.03*sin(t*.7); b=1.66; o=side>0.?-.1:.02; w=side>0.?.28:.62; }
    else if(pose<3.5){ if(side>0.){ f=.1+.3*pow(max(0.,sin(t*.37)),12.); b=1.47+.75*pow(max(0.,sin(t*.37)),12.); o=.08; w=.42; } else up=glad; }
    else if(pose<4.5){ f=side>0.?.42:.34; b=1.5; o=.03; w=side>0.?1.28:1.36; up=glad*step(.5,side)*step(.6,seed); }
    else if(pose<5.5){ float clap=smoothstep(.1,.5,glad); f=mix(f,.62,clap); b=mix(b,1.5,clap); o=.1*clap+.05; w=mix(w,.62+.2*sin(t*13.),clap); }
    else if(side>0.){ f=mix(.1,.3,glad); b=mix(.5,.35,glad); o=mix(.1,2.5+.22*sin(t*6.),glad); w=.2; }
    up=clamp(up*1.6,0.,1.);
    f=mix(f,.12,up); b=mix(b,.3,up); o=mix(o,2.62+.08*sin(t*3.),up); w=mix(w,0.,up); z=up*.42*sin(t*8.);
    if(skate>0.){ f=.25*side*sin(t*2.7); b=.35; o=.42+.16*sin(t*1.7+side); w=0.; }
    if(walk>0.&&pose<1.5){ f=mix(.42*side*pace,.12,up); b=mix(.35,b,up); w=.1; }
    if(pose>6.5){
      if(pose<7.5){ f=mix(1.02,.3,up*step(0.,side)); b=mix(.5,.3,up*step(0.,side)); o=mix(.04,2.4,up*step(0.,side)); w=.55*(1.-up*step(0.,side)); }
      else if(pose<8.5){ if(side>0.){ f=-.02; b=.12; o=.4; w=0.; z=0.; } else f=mix(f,-.35*pace,step(.01,walk)*(1.-up)); }
      else { z=0.; o=.02; f=(side>0.?.72:1.22)+.14*sin(t*1.5); b=side>0.?.35:.75; w=side>0.?-.12:.62; }
    }
    if(mod(bone,2.)<.5){
      vec3 e=vec3(side*.232,1.115,-.012); p-=e;
      mat2 r=spin(b); p.zy=r*p.zy; n.zy=r*n.zy;
      r=spin(side*w); p.xz=r*p.xz; n.xz=r*n.xz;
      r=spin(side*z); p.xy=r*p.xy; n.xy=r*n.xy; p+=e;
    }
    vec3 e=vec3(side*.186,1.385,0.); p-=e;
    mat2 r=spin(f); p.zy=r*p.zy; n.zy=r*n.zy;
    r=spin(side*o); p.xy=r*p.xy; n.xy=r*n.xy; p+=e;
  }
  float child=step(look.z,.8);
  if(bone>4.5){
    vec3 e=vec3(0.,1.5,-.01); p=(p-e)*(1.04+.24*child);
    float nod=pose>1.5&&pose<2.5?.1:.05*sin(t*.31+seed*5.)+.12*child*seen*-1.;
    mat2 r=spin(-nod); p.zy=r*p.zy; n.zy=r*n.zy;
    r=spin(-(gaze-body)); p.xz=r*p.xz; n.xz=r*n.xz; p+=e;
  }
  if(part>1.5&&part<4.5&&(part<2.5||part>3.5)){
    float side=sign(p.x); mat2 r;
    if(pose>6.5&&pose<7.5){
      // Knees up, feet in front.
      if(part>3.5){ p.yz-=vec2(.07,-.015); r=spin(-.75); p.zy=r*p.zy; n.zy=r*n.zy; p.yz+=vec2(.07,-.015); }
      if(p.y<.45){ p.y-=.48; r=spin(-1.12); p.zy=r*p.zy; n.zy=r*n.zy; p.y+=.48; }
      p.y-=.87; r=spin(2.08); p.zy=r*p.zy; n.zy=r*n.zy; p.y+=.87; p.x*=1.15;
    } else if(walk>0.&&pose<8.5){
      float swing=-side*pace; float lift=max(0.,-side*cos(gone*4.3));
      if(p.y<.45){ float e=.75*lift; p.y-=.48; r=spin(-e); p.zy=r*p.zy; n.zy=r*n.zy; p.y+=.48; }
      p.y-=.87; r=spin(.42*swing+.12*lift); p.zy=r*p.zy; n.zy=r*n.zy; p.y+=.87;
    }
  }
  // Breath in the chest, broad or slim people, the turn of the upper body.
  p.z*=1.+.012*sin(t*1.6)*smoothstep(1.,1.25,p.y)*step(bone,.5);
  if(bone<4.5&&part<17.5) p.xz*=style.w;
  mat2 turn=spin(-body*(bone>.5?1.:smoothstep(.82,1.2,p.y))); p.xz=turn*p.xz; n.xz=turn*n.xz;
  // The weight goes from one leg to the other; the feet stay.
  p.x+=.03*sin(t*.42)*smoothstep(0.,.9,p.y); p.z+=.012*sin(t*.55)*p.y;
  if(pose>6.5&&pose<7.5) p.y-=.79; else p.y+=(child*.09+.03)*glad*abs(sin(t*5.))*step(.45,seed)*step(pose,8.5);
  if(skate>0.){
    // Long strokes, the body bent forward and into the circle.
    float stroke=sin(t*2.7);
    if(p.y<.86&&bone<.5) p.z-=sign(p.x)*stroke*.3*(.86-p.y);
    p.z+=.14*p.y; p.x+=.15*p.y;
  }
  p*=look.z;
  float yaw=place.w; vec3 at=place.xyz;
  if(walk>0.){
    at+=((lap<1.?lap:2.-lap)*2.-1.)*walk*vec3(sin(yaw),0.,cos(yaw));
    float w=.2/walk;
    yaw+=3.14159*(smoothstep(-w,w,lap)-1.+smoothstep(1.-w,1.+w,lap)+smoothstep(2.-w,2.+w,lap));
    if(pose<8.5) p.y+=.02*abs(cos(gone*4.3));
    else { at.y+=.03*sin(t*1.1); p.x+=.05*sin(t*.9)*p.y; }
  }
  if(skate>0.){
    float a=place.w+seconds*(1.2+look.y)/skate;
    yaw=a+1.5708; at+=(skate+.3*sin(a*2.+seed*6.))*vec3(sin(a),0.,cos(a));
  }
  mat2 r=spin(-yaw); p.xz=r*p.xz; n.xz=r*n.xz;
  return p+at;
}`

export const CLOTH = `
varying vec3 vCloth; varying vec3 vTrim; varying vec3 vAt; varying vec4 vWho;
float bar(float d,float w,float px){ return 1.-smoothstep(w-px,w+px,abs(d)); }
float dot_(vec2 d,vec2 r,float px){ float e=px/min(r.x,r.y); return 1.-smoothstep(1.-e,1.+e,length(d/r)); }
vec3 dress(vec3 p,vec4 who,vec3 cloth,vec3 trim,float px){
  float part=floor(who.x+.5); float seed=who.y; bool bare=who.z>7.5; float pattern=bare?who.z-8.:who.z; float glad=clamp(who.w*1.5,0.,1.);
  vec3 c=cloth; float ax=abs(p.x); float round_=atan(p.x,p.z);
  float fold=sin(p.y*46.+3.*sin(p.x*21.+seed*30.)+p.z*18.);
  if(part<.5){
    if(p.y>1.512&&p.z>.0){
      float soft=px+.0015;
      c*=1.-.16*smoothstep(.04,.075,ax);
      c=mix(c,c*vec3(1.05,.74,.7),.5*dot_(vec2(ax-.043,p.y-1.592),vec2(.021,.016),.011));
      c*=1.-.2*dot_(vec2(ax-.031,p.y-1.641),vec2(.022,.016),.008);
      float brow=step(.45,seed);
      if(brow<.5||seed>.86) c=mix(c,trim*.8,(seed>.86?.85:0.)*smoothstep(1.592,1.58,p.y+.35*max(0.,.045-ax)-.012)*smoothstep(.05,.06,p.z+.03));
      c=mix(c,vec3(.8,.78,.74),dot_(vec2(ax-.031,p.y-1.634),vec2(.0165,.0102),soft));
      c=mix(c,mix(vec3(.05,.025,.012),vec3(.05,.12,.16),step(.7,fract(seed*7.3))),dot_(vec2(ax-.0305,p.y-1.634),vec2(.0088,.0102),soft));
      c=mix(c,vec3(.03,.018,.012),.9*dot_(vec2(ax-.032,p.y-1.6445+4.*(ax-.031)*(ax-.031)),vec2(.0195,.0034),soft));
      c=mix(c,trim*.55,.85*dot_(vec2(ax-.033,p.y-1.663+.25*max(0.,ax-.036)),vec2(.019,.0042),soft));
      c*=1.-.42*dot_(vec2(p.x,p.y-1.5865),vec2(.015,.0045),soft+.002);
      c*=1.-.14*dot_(vec2(ax-.014,p.y-1.605),vec2(.007,.02),.006);
      float curve=p.y-1.562-(4.+9.*glad)*p.x*p.x;
      c=mix(c,cloth*vec3(.8,.46,.42),dot_(vec2(p.x,curve),vec2(.024,.0068+.004*glad),soft));
      c=mix(c,vec3(.1,.015,.015),dot_(vec2(p.x,curve-.001),vec2(.019,.0016+.0062*glad),soft));
      c=mix(c,vec3(.75),glad*dot_(vec2(p.x,curve-.0045),vec2(.015,.0022),soft));
    }
    c*=mix(.5,1.,smoothstep(1.5,1.535,p.y+max(0.,p.z)*.12));
  } else if(part<1.5||(part>2.5&&part<3.5)){
    bool sleeve=part>2.;
    if(pattern<.5){
      c*=1.-.6*bar(p.x,.0045,px)*step(0.,p.z)*(sleeve?0.:1.);
      if(!sleeve&&p.z>0.){
        c=mix(c,c*.45,.9*bar(ax-.085-(p.y-.98)*.35,.0035,px)*step(.925,p.y)*step(p.y,1.045));
        c=mix(c,trim,dot_(vec2(p.x-.085,p.y-1.28),vec2(.02,.012),px));
      }
      c*=1.-.35*bar(p.y-.845,.006,px)*(sleeve?0.:1.);
    } else if(pattern<1.5){
      float s=fract(p.y/.062); float k=smoothstep(.3,.02,px);
      c=mix(c,trim,mix(.4,smoothstep(.5-px*16.,.5+px*16.,s)*smoothstep(1.,1.-px*16.,s),k));
    } else if(pattern<2.5){
      c=mix(c,trim,smoothstep(1.235-px,1.235+px,p.y)); c*=1.-.35*bar(p.y-1.235,.004,px);
      if(!sleeve&&p.z>0.) c*=1.-.5*bar(p.x,.004,px);
    } else if(pattern<3.5){
      float u=sleeve?round_*.05:p.x; float k=smoothstep(.02,.004,px);
      float a=smoothstep(.45,.5,abs(fract(u/.075)-.5)*2.); float b=smoothstep(.45,.5,abs(fract(p.y/.075)-.5)*2.);
      c=mix(c,trim*.8,k*.42*(a+b)); c*=1.-k*.25*a*b;
      if(!sleeve&&p.z>0.) c*=1.-.4*bar(p.x,.004,px);
    } else if(pattern<4.5){
      float q=abs(sin(p.y*41.)); c*=mix(1.,.62+.5*sqrt(q),smoothstep(.03,.008,px));
      if(!sleeve&&p.z>0.) c*=1.-.5*bar(p.x,.005,px);
    } else if(!sleeve&&p.z>0.){
      vec2 q=vec2(p.x,p.y-1.2);
      float ring=dot_(q,vec2(.068),px)-dot_(q-vec2(.0,.01),vec2(.043),px)*step(.5,fract(seed*5.));
      c=mix(c,trim,ring); c=mix(c,trim,bar(q.y+.095,.007,px)*step(ax,.07));
    }
    if(sleeve){
      if(bare){ if(p.y<1.215) c=trim; c*=1.-.45*bar(p.y-1.212,.007,px+.003); }
      else c*=1.-.3*bar(p.y-.885,.012,px+.002);
      c*=1.-.22*smoothstep(.215,.185,ax)*smoothstep(1.38,1.2,p.y);
    } else {
      c*=1.-.42*smoothstep(.12,.19,ax)*smoothstep(1.4,1.26,p.y);
      c*=1.-.5*smoothstep(1.42,1.47,p.y);
    }
    if(!(bare&&sleeve)) c*=1.+.1*fold*(pattern>3.5&&pattern<4.5?.3:1.);
  } else if(part<2.5){
    if(bare){ if(p.y<.5) c=trim; else c*=1.-.35*bar(p.y-.51,.007,px+.002); }
    else {
      c*=1.+.3*dot_(vec2(ax-.095,p.y-.68),vec2(.045,.2),.04)*step(0.,p.z);
      c*=1.-.35*bar(p.z,.003,px)*step(.12,ax);
      c*=1.+.13*fold*(smoothstep(.16,.0,abs(p.y-.47))+smoothstep(.25,.06,p.y));
    }
    c*=1.-.4*smoothstep(.055,.02,ax); c*=mix(1.,.45,smoothstep(.7,.83,p.y));
  } else if(part<4.5){
    c=mix(c,vec3(.72),smoothstep(.026+px,.026-px,p.y));
    c=mix(c,vec3(.65),.8*bar(fract(p.z/.022)-.5,.16,px*30.)*step(.075,p.z)*step(p.z,.13)*step(abs(ax-.097),.02)*step(.05,p.y));
  } else if(part<5.5){
    c*=1.-.25*bar(fract(p.z/.018)-.5,.08,px*40.)*step(p.y,.79); c*=mix(.85,1.,smoothstep(.75,.8,p.y));
  } else if(part<9.5){
    c*=.82+.2*sin(round_*46.+p.y*(part>8.5?8.:30.)+seed*20.)*smoothstep(.02,.004,px);
    c*=1.+.75*bar(p.y-1.712-.02*sin(round_*3.+seed*9.),.018,.014); c*=mix(.6,1.,smoothstep(1.38,1.56,p.y));
  } else if(part<10.5){
    c*=.84+.18*sin(round_*34.)*smoothstep(.02,.005,px); c*=p.y<1.71?.86:1.; if(p.y>1.815) c=trim*(.8+.2*sin(p.x*300.));
    c=mix(c,trim,bar(p.y-1.735,.008,px)*step(.5,seed));
  } else if(part<11.5){
    c*=1.-.25*bar(abs(round_)-1.05,.03,.03)*step(1.69,p.y); c=mix(c,trim,dot_(vec2(p.x,p.y-1.728),vec2(.024,.016),px)*step(.05,p.z));
  } else if(part<12.5){
    c*=.8+.2*sin(p.y*150.)*smoothstep(.015,.004,px); c=mix(c,c*.35+.25,bar(fract(p.y/.09)-.5,.14,px*12.)*step(.3,seed));
  } else if(part<13.5){
    c*=.84+.2*cos(round_*8.); c*=mix(1.,.6,smoothstep(.76,.84,p.y));
  } else if(part<14.5){
    c*=1.-.45*bar(p.y-1.33+.4*p.x*p.x,.004,px); c*=1.-.3*bar(p.y-1.17,.005,px)*step(p.z,-.2);
  } else if(part<15.5){
    c=vec3(.025); if(p.z<.052) c=mix(c,vec3(.25,.5,.65),.0);
  } else if(part<16.5){
    c=vec3(.75,.7,.62); c=mix(c,cloth,smoothstep(.03,.035,p.z)*smoothstep(.1,.095,p.z)); if(p.z>.108) c=vec3(.05);
  } else if(part>17.5){
    if(part<19.5){
      float across=part<18.5?p.y-.98:p.x; float long_=p.z-.1;
      c=mix(c,trim,bar(across-.09,.035,px)); c=mix(c,trim,bar(across+.02,.012,px)); c*=1.-.5*bar(across,.003,px);
      c=mix(c,vec3(.12),step(part,19.5)*step(18.5,part)*step(abs(p.x),.24)*step(abs(long_+.05),.62)*.75);
    } else if(part<20.5) c=p.y<-.03?trim:vec3(.08,.085,.09);
    else { c=mix(cloth,vec3(.85,.8,.7),smoothstep(.45,.55,abs(fract(p.z/.22)-.5)*2.)); c*=.94+.06*sin(p.x*60.); }
  } else {
    if(abs(p.z-.05)<.0075) c=vec3(.42,.27,.14); else c=mix(cloth,vec3(.85,.8,.7),step(.5,fract(p.z*9.)));
  }
  return c;
}`

// ---- dogs ----

/** A dog 0.55 m high that looks along +z. uv.x is the colour, uv.y what moves. */
export function dogShape(T, level = 2) {
  const m = new Mold(T)
  const n = many => Math.max(5, Math.round(many * [0.6, 0.8, 1][level]))
  const lie = (rows, part, bone) => {
    // Rings along z: [z, half width, half height, y].
    m.part++
    const last = rows.length - 1
    m.sheet(n(9), last, (u, v) => {
      const [z, w, h, y] = rows[Math.round(v * last)]
      const a = u * TAU
      return [[Math.sin(a) * w, y + Math.cos(a) * h, z], part / 8, bone / 8, 0xffffff]
    })
  }
  lie(
    [
      [-0.275, 0.02, 0.03, 0.37],
      [-0.245, 0.082, 0.09, 0.355],
      [-0.1, 0.088, 0.092, 0.35],
      [0.08, 0.1, 0.122, 0.34],
      [0.18, 0.09, 0.118, 0.36],
      [0.25, 0.055, 0.075, 0.41],
    ],
    0,
    0,
  )
  rings(
    m,
    n(8),
    [
      [0.38, 0.06, 0.075, 0, 0.19],
      [0.46, 0.05, 0.062, 0, 0.225],
      [0.54, 0.045, 0.055, 0, 0.255],
    ].map(r => r),
    0,
    0,
  )
  // rings() writes parts in steps of 1/32; a neck of part 0 is right as it is.
  lie(
    [
      [0.15, 0.03, 0.03, 0.565],
      [0.185, 0.074, 0.074, 0.57],
      [0.27, 0.076, 0.074, 0.575],
      [0.32, 0.05, 0.05, 0.555],
      [0.39, 0.04, 0.036, 0.54],
      [0.428, 0.028, 0.026, 0.54],
      [0.434, 0, 0, 0.545],
    ],
    1,
    1,
  )
  lie(
    [
      [0.418, 0.016, 0.013, 0.56],
      [0.44, 0.016, 0.013, 0.56],
      [0.441, 0, 0, 0.56],
    ],
    3,
    1,
  )
  for (const s of [-1, 1]) {
    m.part++
    m.sheet(2, 2, (u, v) => {
      const p = [
        s * (0.058 + v * 0.036 + u * 0.004),
        0.635 - v * 0.105,
        0.185 + u * 0.07 * (1 - v * 0.5),
      ]
      return [p, 2 / 8, 1 / 8, 0xffffff]
    })
    m.part++
    m.sheet(1, 1, (u, v) => [
      [s * (0.03 + u * 0.018), 0.583 + v * 0.018, 0.324 - u * 0.02],
      3 / 8,
      1 / 8,
      0xffffff,
    ])
    for (const z of [-0.2, 0.15])
      rings(
        m,
        n(6),
        [
          [0, 0.03, 0.044, 0.062 * s, z + 0.016],
          [0.035, 0.028, 0.034, 0.062 * s, z + 0.004],
          [0.17, 0.026, 0.029, 0.06 * s, z + (z < 0 ? -0.025 : 0)],
          [0.32, 0.046, z < 0 ? 0.075 : 0.055, 0.052 * s, z],
        ],
        0,
        0,
      )
  }
  m.part++
  m.sheet(5, 4, (u, v) => {
    const a = u * TAU
    const r = 0.022 * (1 - v * 0.75)
    const p = [
      Math.sin(a) * r,
      0.41 + v * 0.2 + Math.cos(a) * r * 0.5,
      -0.25 - v * 0.13 + v * v * 0.05,
    ]
    return [p, 0, 2 / 8, 0xffffff]
  })
  rings(
    m,
    n(8),
    [
      [0.475, 0.054, 0.066, 0, 0.232],
      [0.5, 0.053, 0.064, 0, 0.242],
    ],
    16,
    0,
  )
  return m.bake()
}

export const DOG = `
attribute vec4 place; attribute vec4 look; attribute vec3 fur; attribute vec3 collar;
uniform float seconds; uniform vec4 who; varying vec3 vCloth; varying vec3 vAt;
mat2 spin(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
vec3 dog(inout vec3 n){
  vec3 p=position; float part=floor(uv.x*8.+.5); float bone=floor(uv.y*8.+.5); float t=seconds+look.x*50.;
  vec2 to=who.xy-place.xz; float far=length(to); float seen=smoothstep(26.,14.,far)*step(0.,who.w);
  float d=mod(atan(to.x,to.y)-place.w+9.42478,6.28319)-3.14159; d*=smoothstep(3.1,2.4,abs(d));
  float gaze=mix(.7*sin(t*.4)*sin(t*.17),clamp(d,-1.3,1.3),seen);
  vAt=p;
  // Patches on the back, a light belly, chest and muzzle.
  float patch_=smoothstep(.1,.25,sin(p.z*17.+look.x*30.)*sin(p.y*14.+look.x*11.)+look.y-.5);
  vec3 pale=mix(vec3(.75,.66,.54),fur,.25);
  vCloth=part<1.5?mix(fur,pale,max(patch_*step(.3,look.y),smoothstep(.31,.26,p.y)*step(.24,p.y)+(part>.5?smoothstep(.33,.38,p.z):0.))):part<2.5?fur*.55:part<3.5?vec3(.015):collar;
  if(p.y<.05) vCloth=pale;
  if(bone>1.5){ vec3 e=vec3(0.,.41,-.25); p-=e; mat2 r=spin((.35+.5*seen)*sin(t*(7.+7.*seen))); p.xz=r*p.xz; n.xz=r*n.xz; p+=e; }
  else if(bone>.5){ vec3 e=vec3(0.,.5,.21); p-=e; mat2 r=spin(-gaze); p.xz=r*p.xz; n.xz=r*n.xz; float nod=.1*sin(t*.9); r=spin(nod); p.zy=r*p.zy; n.zy=r*n.zy; p+=e; }
  p.y+=.012*abs(sin(t*4.))*seen*step(.2,p.y);
    p.y*=.9; p*=look.z;
  mat2 r=spin(-place.w); p.xz=r*p.xz; n.xz=r*n.xz;
  return p+place.xyz;
}`

const FUR = [0xb9783f, 0x2a211b, 0xd9b483, 0x7a4a2a, 0xe6dccb, 0x55504a]
/** Numbers of one dog for its shader. */
export function dogLook(roll) {
  const pick = list => list[Math.floor(roll() * list.length)]
  return {
    look: [roll(), roll(), 0.72 + roll() * 0.45, 0],
    fur: pick(FUR),
    collar: pick([0xc4372f, 0x2d5fa8, 0xe8a23c, 0x2f6b4f]),
  }
}
