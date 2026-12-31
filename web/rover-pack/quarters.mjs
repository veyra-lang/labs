// More kinds of buildings, shop signs and a second row behind the first.
//
// The game has one pavilion, one brick house and one stall and sets them in a
// row. Here every island gets three more, a changing rhythm with gaps, and one
// building that stands only once on a circuit.
import { house as gabled } from './fair.mjs'
import { boulder } from './cliffs.mjs'
import { around, dress } from './walls.mjs'
import { smoke } from './fest.mjs'
import { words } from './startgate.mjs'

const TAU = Math.PI * 2
const mix = (a, b, t) => a + (b - a) * t
const SNOW = 0xffffff
const IRON = 0x2c3238
const WARM = 0xffb45c

const LAWN = 13
// What makes straw and red earth of the green of a lawn: factors for its colour.
const STRAW = [1.5, 1.1, 1.7]
const EARTH = [1.42, 0.66, 1.15]

/** Dry grass on red earth: the land of the red cliffs was a green lawn. */
function parch(n) {
  const wave = (x, z) =>
    Math.sin(x * 0.43 + Math.cos(z * 0.31) * 1.7) +
    Math.sin(z * 0.57 - x * 0.21 + 2) +
    0.6 * Math.sin(x * 1.9 + z * 1.3)
  for (const mesh of [n.land, ...n.root.children.filter(m => m.name === 'Bank')]) {
    const { position, color, matter } = mesh?.geometry?.attributes ?? {}
    if (!color || !matter) continue
    const [at, tone, kind] = [position.array, color.array, matter.array]
    for (let i = 0; i < kind.length; i++) {
      if (Math.round(kind[i]) !== LAWN) continue
      const bare = Math.max(0, Math.min(1, 0.42 + 0.42 * wave(at[i * 3], at[i * 3 + 2])))
      for (let c = 0; c < 3; c++) tone[i * 3 + c] *= mix(STRAW[c], EARTH[c], bare)
    }
    color.needsUpdate = true
  }
}

/** What the signs of an island say. Eight lines in one picture. */
const NAMES = [
  ['TEA HOUSE', 'GREENHOUSE', 'BOOKS', 'FLOWERS', 'MAPLE CAFE', 'RECORDS', 'CERAMICS', 'POST'],
  ['BOAT HIRE', 'FISH', 'ICE CREAM', 'SURF', 'NETS & ROPE', 'LEMONADE', 'CRAB SHACK', 'SHELLS'],
  ['FIREWOOD', 'MUSHROOMS', 'HONEY', 'RANGER', 'SAWMILL', 'TEA HUT', 'BERRIES', 'TRAIL MAP'],
  ['BAKERY', 'SKI HIRE', 'COCOA', 'FLOWERS', 'WOOL', 'SLEDGES', 'HOT SOUP', 'CLOCKS'],
  ['SPICES', 'NOODLES', 'RADIO PARTS', 'FUEL', 'NIGHT CAFE', 'TOOLS', 'FRUIT', 'SHIP STORES'],
  ['GINGERBREAD', 'TOYS', 'HOT TEA', 'CANDLES', 'SKATES', 'BELLS', 'CHOCOLATE', 'MITTENS'],
]
// Which of them suit a building: numbers of the lines above. A greenhouse on the
// fair has no sign: nothing there is grown.
const TRADES = {
  greenhouse: [[1, 3], [], [], [3], [], []],
  tea: [[0, 4], [5, 2], [5], [2, 6], [4], [2, 6]],
  studio: [[6, 5, 2], [7], [3], [4, 7], [2], [7, 1]],
  workshop: [
    [6, 7],
    [4, 0],
    [4, 0],
    [1, 5],
    [5, 2],
    [1, 4],
  ],
  narrow: [
    [2, 5, 7],
    [7, 1],
    [2, 5],
    [0, 4, 7],
    [2, 4],
    [0, 3, 6, 5],
  ],
  huts: [[], [0, 3, 7, 4], [], [], [], []],
  bar: [[0, 4], [5, 2, 6], [5], [2, 6], [1, 4], [2, 6]],
  cabin: [[], [], [0, 2, 5], [], [], []],
  shelter: [[], [], [7, 3], [], [], []],
  warehouse: [[], [], [], [], [7, 5], []],
  tanks: [[], [], [], [], [3], []],
  stall: [
    [3, 2, 5],
    [1, 2, 7, 5],
    [1, 6, 2],
    [0, 4, 6],
    [0, 6, 2, 1],
    [0, 3, 6, 7],
  ],
}
const SHAPE = 5.2 // length of a sign for a height of 1

export function quarters(T, W, n) {
  const { track } = n
  const { region, theme } = track
  const roll = W.dice(track.id * 1777 + 9)
  const boards = []
  const chimneys = []
  const dark = !!n.style.late
  let turn = Math.floor(roll() * 5)
  const name = Math.floor(roll() * 8)
  let single = false // the one special building stands
  const pick = list => list[Math.floor(roll() * list.length)]
  const glow = power => W.tone(WARM, power * (dark ? 1 : 0.62))

  /** Windows, pipes and doors on the walls that do not face the road. */
  const rest = (r, w, h, deep, o = {}) =>
    around(r, {
      w,
      h,
      deep,
      roll,
      warm: glow(1.25),
      snow: region === 3 || region === 5,
      fine: n.quality > 0,
      ...o,
    })

  /** The name for a kind of building: the one that was used least so far. */
  const said = new Array(8).fill(0)
  function called(kind) {
    const list = TRADES[kind][region] ?? TRADES[kind][0]
    let best = -1
    for (let q = 0; q < list.length; q++) {
      const line = list[(q + name) % list.length]
      if (best < 0 || said[line] < said[best]) best = line
    }
    if (best >= 0) said[best]++
    return best
  }
  /** A sign with a name that fits. `at` gives points: (along, up, out). */
  function sign(r, x, y, z, high, paper, kind = 'bar') {
    const line = called(kind)
    if (line < 0) return
    const wide = high * SHAPE
    const p = (a, b) => r.at(x + (a * wide) / 2, y + (b * high) / 2, z)
    // Seen from the road the text runs against the race on the right side of the
    // road and with it on the left side.
    const s = r.side
    boards.push({ at: [p(s, -1), p(-s, -1), p(-s, 1), p(s, 1)], line, paper })
    r.box(x, y, z + 0.035, wide + 0.08, high + 0.08, 0.05, IRON, 10, r.detail)
  }
  /** A window: glass or warm light, a frame and one bar. */
  function pane(r, x, y, w, h, on, frame = 0xe9e4d8, z = 0) {
    r.box(x, y, z - 0.01, w, h, 0.06, on ? glow(1.25 + roll() * 0.4) : 0x33475c, on ? 23 : 17)
    for (const q of [-1, 1]) {
      r.box(x + (q * w) / 2, y, z - 0.05, 0.07, h + 0.09, 0.08, frame, 10)
      r.box(x, y + (q * h) / 2, z - 0.05, w + 0.09, 0.07, 0.08, frame, 10)
    }
    r.box(x, y, z - 0.05, 0.045, h, 0.05, frame, 10, r.detail)
  }
  /** A roof with two slopes; the ridge runs along the road. */
  function saddle(r, w, h, deep, rise, colour, kind, snow) {
    const over = 0.34
    for (const [z0, z1] of [
      [-over, deep / 2],
      [deep + over, deep / 2],
    ]) {
      const drop = (over / (deep / 2)) * rise
      const p = (x, z, y) => r.at(x, y, z)
      const line = lift => [
        p(-w / 2 - over, z0, h - drop + lift),
        p(w / 2 + over, z0, h - drop + lift),
        p(w / 2 + over, z1, h + rise + lift),
        p(-w / 2 - over, z1, h + rise + lift),
      ]
      const [a, b, c, d] = line(0.08)
      r.main.quad(a, b, c, d, colour, kind, w * 0.5, deep * 0.4)
      if (snow) {
        const [e, f, g, i] = line(0.3)
        r.main.quad(e, f, g, i, SNOW, 5, w * 0.4, deep * 0.3)
        r.main.quad(a, b, f, e, SNOW, 5, w * 0.4, 0.2)
      }
      r.beam(-w / 2 - over, h - drop, z0, w / 2 + over, h - drop, z0, 0.12, 0.14, 0x5c5048, 19)
    }
    for (const q of [-1, 1]) {
      const x = (q * w) / 2
      r.main.tri(
        r.at(x, h - 0.02, 0),
        r.at(x, h + rise, deep / 2),
        r.at(x, h - 0.02, deep),
        colour,
        kind,
        deep * 0.5,
        rise * 0.5,
      )
    }
  }
  function chimney(r, x, y, z, high, snow) {
    r.box(x, y + high / 2, z, 0.5, high, 0.5, 0x8d5546, 1)
    r.box(x, y + high + 0.05, z, 0.62, 0.12, 0.62, snow ? SNOW : 0x6a5a50, snow ? 5 : 9)
    if (roll() < 0.7) chimneys.push(r.at(x, y + high + 0.2, z))
  }

  // ---- Blue Hour ----
  /** A low workshop with a wide door that stands half open. */
  function workshop(s, side) {
    const w = 7
    const r = W.ls(n, s, side, 2.2, w, 3.4)
    if (!r) return false
    const wall = pick([0x7d8b93, 0x9b6a4a, 0x6f7f73])
    r.box(0, 1.2, 1.7, w, 3.6, 3.4, wall, 19)
    r.box(0, 0.1, 1.7, w + 0.12, 0.6, 3.5, 0x8c8a86, 8)
    saddle(r, w, 3, 3.4, 1.2, 0x4a4f58, 10, true)
    // Light falls out of the open half.
    r.box(-0.75, 1.3, -0.02, 1.5, 2.3, 0.05, glow(1.5), 16, r.lit)
    for (let q = 0; q < 3; q++)
      r.box(-1.2 + q * 0.42, 0.7 + (q % 2) * 0.25, -0.06, 0.3, 0.9 + q * 0.2, 0.05, 0x2a211c, 16)
    r.box(0.95, 1.3, -0.12, 1.75, 2.45, 0.09, 0x3f5568, 19)
    r.box(0, 2.62, -0.13, 4.2, 0.1, 0.1, IRON, 10)
    for (const x of [-2.75, 2.85]) pane(r, x, 1.55, 0.95, 1.1, roll() < 0.7)
    sign(r, 0, 3.02, -0.2, 0.44, 0x24486f, 'workshop')
    // A sledge and skis lean on the wall.
    for (let q = 0; q < 4; q++)
      r.beam(
        2.2 + q * 0.13,
        0,
        -0.42,
        2.25 + q * 0.13,
        1.75,
        -0.1,
        0.02,
        0.09,
        q % 2 ? 0xc4372f : 0xe8a23c,
        16,
      )
    chimney(r, -2.2, 3.4, 2.1, 1.1, true)
    rest(r, w, 3, 3.4, { wood: true })
    return true
  }
  /** A narrow stone house with a bay window, higher than its neighbours. */
  function narrow(s, side) {
    const w = 4.3
    const h = 8.6 + roll() * 1.6
    const r = W.ls(n, s, side, 2.3, w, 3.3)
    if (!r) return false
    const wall = pick([0xa9b3b8, 0xc7b79c, 0x8d9ba8, 0xb98f7c])
    r.box(0, h / 2 - 0.5, 1.65, w, h + 1, 3.3, wall, 9)
    r.box(0, 0.6, 1.62, w + 0.1, 1.9, 3.36, 0x8a8c90, 8)
    for (const y of [2.55, h - 0.1]) r.box(0, y, 1.6, w + 0.22, 0.2, 3.5, 0xe6e2d8, 9)
    // The roof goes up steep to a short ridge.
    const top = h + 2.5
    const a = [
      r.at(-w / 2 - 0.2, h, -0.2),
      r.at(w / 2 + 0.2, h, -0.2),
      r.at(w / 2 + 0.2, h, 3.5),
      r.at(-w / 2 - 0.2, h, 3.5),
    ]
    const b = [r.at(-0.7, top, 1.3), r.at(0.7, top, 1.3), r.at(0.7, top, 2), r.at(-0.7, top, 2)]
    for (let q = 0; q < 4; q++)
      r.main.quad(
        a[q],
        a[(q + 1) % 4],
        b[(q + 1) % 4],
        b[q],
        q % 2 ? 0x55606e : 0xdfe6f2,
        q % 2 ? 1 : 5,
        2,
        2,
      )
    r.main.quad(b[0], b[1], b[2], b[3], SNOW, 5)
    // The bay: three lit sides on brackets.
    r.box(0, 5, -0.36, 1.9, 3.5, 0.72, 0xe6e2d8, 19)
    for (const y of [4.25, 5.8]) {
      r.box(0, y, -0.735, 1.5, 1.15, 0.03, glow(1.4), 23)
      for (const x of [-0.25, 0.25]) r.box(x, y, -0.76, 0.05, 1.2, 0.03, 0x5c4a3c, 19, r.detail)
    }
    r.box(0, 6.85, -0.36, 2.1, 0.2, 0.92, SNOW, 5)
    for (const x of [-1.45, 1.45])
      for (const y of [4.2, 6.6]) pane(r, x, y, 0.66, 1.15, roll() < 0.55)
    r.box(-1, 1.05, -0.04, 1.02, 2.1, 0.1, pick([0x7a2f28, 0x28503f, 0x2b4468]), 19)
    pane(r, 0.75, 1.35, 1.6, 1.3, true, 0x5c4a3c)
    sign(r, 0.2, 2.86, -0.14, 0.38, pick([0x24486f, 0x7a2f28, 0x28503f]), 'narrow')
    chimney(r, 1.2, h + 0.7, 2.6, 1.6, true)
    rest(r, w, h - 0.2, 3.3)
    return true
  }
  /** A small chapel with a bell. It stands once. */
  function chapel(s, side) {
    const r = W.ls(n, s, side, 2.6, 6.4, 5.2)
    if (!r) return false
    const wall = 0xe4dfd2
    r.box(0.9, 1.7, 2.6, 4.4, 4.6, 4.6, wall, 9)
    for (const q of [-1, 1]) {
      const z = 2.6 + q * 2.6
      const p = [r.at(-1.5, 3.7, z), r.at(3.4, 3.7, z), r.at(3.4, 6.4, 2.6), r.at(-1.5, 6.4, 2.6)]
      r.main.quad(...p, SNOW, 5, 2, 2)
      r.main.quad(...p.map(v => W.up(v, -0.14)), 0x4d3a33, 19, 2, 2)
    }
    for (const x of [-1.3, 3.1])
      r.main.tri(r.at(x, 3.95, 0.3), r.at(x, 6.2, 2.6), r.at(x, 3.95, 4.9), wall, 9, 2, 2)
    // The tower with a pointed roof and the bell.
    r.box(-2.1, 3.4, 1.5, 2, 8, 2, wall, 9)
    for (const [dx, dz] of [
      [-0.85, -0.85],
      [0.85, -0.85],
      [0.85, 0.85],
      [-0.85, 0.85],
    ])
      r.box(-2.1 + dx, 8.15, 1.5 + dz, 0.26, 1.5, 0.26, wall, 9)
    r.rod(-2.1, 8.5, 1.5, -2.1, 7.85, 1.5, 0.2, 0xb08a3a, 10)
    r.rod(-2.1, 7.95, 1.5, -2.1, 7.8, 1.5, 0.36, 0xb08a3a, 10)
    const tip = r.at(-2.1, 12, 1.5)
    const c = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => r.at(-2.1 + a * 1.25, 8.85, 1.5 + b * 1.25))
    for (let q = 0; q < 4; q++)
      r.main.tri(c[q], c[(q + 1) % 4], tip, q % 2 ? 0x3f5a66 : SNOW, q % 2 ? 10 : 5, 2, 3)
    // Tall windows of coloured glass, and the door.
    for (const [x, colour] of [
      [0.1, 0xff9a4a],
      [1.5, 0x5fb4ff],
      [2.6, 0xff6a5a],
    ]) {
      r.box(x, 2.3, 0.27, 0.62, 2.1, 0.06, W.tone(colour, dark ? 1.3 : 0.7), 16, r.lit)
      for (const y of [1.7, 2.3, 2.9]) r.box(x, y, 0.23, 0.66, 0.05, 0.05, IRON, 10, r.detail)
      r.box(x, 2.3, 0.23, 0.05, 2.1, 0.05, IRON, 10, r.detail)
    }
    r.box(-2.1, 1.15, 0.47, 1.05, 2.1, 0.1, 0x5a3a28, 19)
    r.box(-2.1, 5.2, 0.48, 0.9, 0.9, 0.06, 0xf4efe2, 16)
    r.beam(-2.1, 5.2, 0.43, -2.1, 5.55, 0.43, 0.05, 0.03, IRON, 10)
    r.beam(-2.1, 5.2, 0.43, -1.85, 5.1, 0.43, 0.05, 0.03, IRON, 10)
    return true
  }

  // ---- Garden Quay ----
  /** A greenhouse: white steel ribs, glass, plants inside. */
  function greenhouse(s, side) {
    const w = 7.6
    const r = W.ls(n, s, side, 2.1, w, 3.6, 0.6)
    if (!r) return false
    const glass = n.batch('glass', r.pos)
    r.box(0, 0.18, 1.8, w, 1, 3.6, 0xb5674a, 1)
    const arc = a => [1.8 - Math.cos(a) * 1.8, 0.68 + 1.5 + Math.sin(a) * 1.5]
    const ribs = 8
    const steps = 6
    for (let q = 0; q <= ribs; q++) {
      const x = (q / ribs - 0.5) * w
      let last = [0, 0.68]
      for (let k = 0; k <= steps; k++) {
        const next = arc((k / steps) * Math.PI)
        r.rod(x, last[1], last[0], x, next[1], next[0], 0.035, 0xf3f0e8, 10)
        if (q < ribs) {
          const y = x + w / ribs
          glass.quad(
            r.at(x, last[1], last[0]),
            r.at(y, last[1], last[0]),
            r.at(y, next[1], next[0]),
            r.at(x, next[1], next[0]),
            0xbfe0d4,
            17,
          )
        }
        last = next
      }
      r.rod(x, last[1], 3.6, x, 0.68, 3.6, 0.035, 0xf3f0e8, 10)
    }
    r.rod(-w / 2, 3.68, 1.8, w / 2, 3.68, 1.8, 0.05, 0xf3f0e8, 10)
    const rand = n.rand
    n.rand = roll
    for (let q = 0; q < 9; q++)
      W.bush(
        n,
        r.at((q / 8 - 0.5) * (w - 0.9), 0.66, 1 + roll() * 1.7),
        0.9 + roll() * 0.9,
        pick([3, 4, 5, 3]),
      )
    n.rand = rand
    if (dark) r.box(0, 3.3, 1.8, w - 1, 0.05, 0.1, glow(1.8), 16, r.lit)
    r.box(0, 1.1, -0.06, 2.4, 0.9, 0.08, 0xf3f0e8, 19)
    sign(r, 0, 1.2, -0.12, 0.42, 0x2f6b4f, 'greenhouse')
    return true
  }
  /** A round tea house with a wide conical roof. */
  function tea(s, side) {
    const r = W.ls(n, s, side, 2.2, 5.4, 5, 0.6)
    if (!r) return false
    const sides = 12
    const ring = (a, radius, y) => r.at(Math.sin(a) * radius, y, 2.5 - Math.cos(a) * radius)
    r.main.rod(r.at(0, -0.5, 2.5), r.at(0, 0.3, 2.5), 2.5, 0xbdb6a6, 9, 2.5, 20)
    for (let q = 0; q < sides; q++) {
      const a = ((q + 0.5) / sides) * TAU
      const b = ((q + 1.5) / sides) * TAU
      r.main.rod(ring(a, 2.1, 0.2), ring(a, 2.1, 3), 0.075, 0x7c4a2c, 19)
      const front = Math.cos((a + b) / 2) > 0.8
      if (!front) {
        r.main.quad(
          ring(a, 2.1, 0.3),
          ring(b, 2.1, 0.3),
          ring(b, 2.1, 1.05),
          ring(a, 2.1, 1.05),
          0xa9623a,
          19,
          1.2,
          0.8,
        )
        n.batch('light', r.pos).quad(
          ring(a, 1.95, 1.05),
          ring(b, 1.95, 1.05),
          ring(b, 1.95, 2.6),
          ring(a, 1.95, 2.6),
          glow(dark ? 1.1 : 0.75),
          16,
        )
      }
      for (const [r0, y0, r1, y1, colour] of [
        [3, 2.75, 1.5, 3.75, 0x455a50],
        [1.5, 3.95, 0.05, 5.1, 0x3d5248],
      ])
        r.main.quad(
          ring(a, r0, y0),
          ring(b, r0, y0),
          ring(b, r1, y1),
          ring(a, r1, y1),
          W.tone(colour, 0.85 + (q % 2) * 0.2),
          19,
          1.4,
          1.4,
        )
      r.main.quad(
        ring(a, 1.55, 3.7),
        ring(b, 1.55, 3.7),
        ring(b, 1.5, 3.98),
        ring(a, 1.5, 3.98),
        0x7c4a2c,
        19,
      )
    }
    r.main.rod(r.at(0, 5.05, 2.5), r.at(0, 5.6, 2.5), 0.07, 0xb08a3a, 10, 0.02, 8)
    sign(r, 0, 2.55, 0.32, 0.36, 0x7c2f22, 'tea')
    return true
  }
  /** Two floors with a roof garden and a stair outside. */
  function studio(s, side) {
    const w = 6.6
    const r = W.ls(n, s, side, 2.3, w, 3.6, 0.7)
    if (!r) return false
    r.box(0, 1.1, 1.8, w, 3.8, 3.6, 0xe9e2d3, 9)
    r.box(-0.9, 4.4, 2, w - 1.8, 2.8, 3.2, 0xb5674a, 1)
    r.box(0, 3.06, 1.7, w + 0.5, 0.18, 4, 0xf6f3ea, 9)
    r.box(-0.9, 5.86, 1.95, w - 1.2, 0.16, 3.7, 0x4a5258, 10)
    for (let q = 0; q < 4; q++) pane(r, (q - 1.5) * 1.55, 1.55, 1.3, 2, roll() < 0.6, 0x4a5258)
    for (let q = 0; q < 3; q++)
      pane(r, -0.9 + (q - 1) * 1.5, 4.4, 1, 1.5, roll() < 0.5, 0x4a5258, 0.4)
    for (let q = 0; q < 5; q++)
      r.box(2.4, 3.5, 0.2 + q * 0.7, 0.05, 0.8, 0.05, 0x4a5258, 10, r.detail)
    const rand = n.rand
    n.rand = roll
    for (let q = 0; q < 4; q++) W.bush(n, r.at(2.8 + roll() * 0.3, 3.12, 0.4 + q * 0.8), 0.8, 3)
    n.rand = rand
    sign(r, -0.6, 2.78, -0.42, 0.4, pick([0x24486f, 0x2f6b4f, 0xc9581f]), 'studio')
    rest(r, w, 2.95, 3.6, { frame: 0x4a5258 })
    return true
  }

  // ---- Sandbar ----
  /** Beach huts in paint stripes, each with its own roof. */
  function huts(s, side) {
    const r = W.ls(n, s, side, 1.9, 7.2, 2.4, 0.5)
    if (!r) return false
    const colours = [0x3f9d98, 0xe4735a, 0xf2c14e, 0x5b8fc7]
    const first = Math.floor(roll() * 4)
    for (let q = 0; q < 3; q++) {
      const x = (q - 1) * 2.45
      const c = colours[(first + q) % 4]
      const h = 2.2 + roll() * 0.25
      r.box(x, h / 2 - 0.35, 1.2, 1.95, h + 0.7, 2.2, 0xf4efe2, 19)
      for (let k = 0; k < 4; k++)
        r.box(x + (k - 1.5) * 0.5, h / 2 + 0.1, 0.07, 0.25, h - 0.2, 0.04, c, 19)
      r.main.tri(r.at(x - 1, h, 0.09), r.at(x, h + 0.95, 0.09), r.at(x + 1, h, 0.09), c, 19)
      r.main.tri(r.at(x - 1, h, 2.3), r.at(x, h + 0.95, 2.3), r.at(x + 1, h, 2.3), c, 19)
      for (const k of [-1, 1])
        r.main.quad(
          r.at(x + k * 1.2, h - 0.16, -0.15),
          r.at(x, h + 1.02, -0.15),
          r.at(x, h + 1.02, 2.5),
          r.at(x + k * 1.2, h - 0.16, 2.5),
          0xb8a78a,
          19,
          1.4,
          2,
        )
      r.box(x, 0.95, 0.03, 0.85, 1.75, 0.05, W.tone(c, 0.62), 19)
      r.box(x, 0.02, -0.4, 1.5, 0.14, 0.8, 0xb89a75, 19)
      dress(r.main, (a, y, out) => r.at(x + a, y, 2.31 + out), {
        wide: 1.95,
        high: h,
        roll,
        warm: glow(1.2),
        frame: 0xf4efe2,
        door: q === 1,
      })
    }
    W.ring(n, r.at(-1.2, 1.5, -0.04), r.pos.yaw, 0.24)
    sign(r, 0, 2.95, -0.2, 0.3, 0x2f6f8f, 'huts')
    return true
  }
  /** A crag of layers with a smaller rock beside it and plants at its foot. */
  function crag(s, side) {
    const r = W.ls(n, s, side, 1.8, 7.6, 4.6, 0.7)
    if (!r) return false
    boulder(W, n, r.at(0.5, 0, 2.5), 5.6, 2.4 + roll() * 2, 1)
    boulder(W, n, r.at(-2.9, 0, 1.3), 1.9 + roll() * 0.6, 0.9 + roll() * 0.6, 2)
    const rand = n.rand
    n.rand = roll
    for (const [x, z] of [
      [-1.7, 0.35],
      [1.1, 0.05],
      [3.2, 0.6],
    ])
      W.bush(n, r.at(x, 0, z), 0.5 + roll() * 0.4, 5)
    n.rand = rand
    return true
  }
  /** A bar of driftwood with a roof of palm leaves. */
  function shack(s, side) {
    const w = 5.2
    const r = W.ls(n, s, side, 1.8, w, 3, 0.5)
    if (!r) return false
    for (const x of [-w / 2 + 0.2, w / 2 - 0.2])
      for (const z of [0.2, 2.8])
        r.rod(x, -0.5, z, x + (roll() - 0.5) * 0.15, 2.7, z, 0.1, 0xa88a68, 11)
    r.box(0, 0.45, 0.35, w - 0.4, 1.1, 0.5, 0x9a7a55, 19)
    r.box(0, 1.04, 0.3, w - 0.1, 0.08, 0.75, 0xd2bb9a, 19)
    r.box(0, 1.2, 2.7, w - 0.4, 2.4, 0.1, 0x8a6a48, 19)
    for (let q = 0; q < 14; q++)
      r.box(
        (q / 13 - 0.5) * (w - 1),
        1.55 + (q % 2) * 0.42,
        2.5,
        0.12,
        0.3,
        0.12,
        pick([0x3f9d98, 0xe4572e, 0xf2c14e, 0x7a4b32]),
        17,
        r.detail,
      )
    // Leaves in three layers.
    for (let k = 0; k < 3; k++)
      for (const [z0, z1] of [
        [-0.5, 1.5],
        [3.4, 1.5],
      ]) {
        const a = k / 3
        const b = (k + 1.25) / 3
        r.main.quad(
          r.at(-w / 2 - 0.4, mix(2.45, 4, a) + 0.1 * k, mix(z0, z1, a)),
          r.at(w / 2 + 0.4, mix(2.45, 4, a) + 0.1 * k, mix(z0, z1, a)),
          r.at(w / 2 + 0.3, mix(2.45, 4, b) + 0.1 * k, mix(z0, z1, b)),
          r.at(-w / 2 - 0.3, mix(2.45, 4, b) + 0.1 * k, mix(z0, z1, b)),
          [0xb79a5c, 0xc8ac6c, 0xa88b50][k],
          14,
          5,
          1,
        )
      }
    // The back: a door, a window and two boards that dry.
    const back = (a, y, out) => r.at(a, y, 2.76 + out)
    dress(r.main, back, {
      wide: w - 0.5,
      high: 2.35,
      roll,
      warm: glow(1.2),
      frame: 0xd2bb9a,
      door: true,
    })
    for (const [x, c] of [
      [-0.75, 0xe4735a],
      [-0.2, 0x3f9d98],
    ])
      r.beam(x, -0.1, 3.25, x + 0.12, 1.9, 2.86, 0.42, 0.05, c, 14)
    sign(r, 0, 2.35, -0.32, 0.42, 0xb7543c)
    for (const x of [-1.5, 0, 1.5]) {
      r.rod(x, -0.1, -0.35, x, 0.62, -0.35, 0.04, 0x8a6a48, 11)
      r.rod(x, 0.62, -0.35, x, 0.69, -0.35, 0.19, 0xd2bb9a, 19)
    }
    return true
  }

  // ---- Fern Hollow ----
  /** A log cabin with a porch and a pile of firewood. */
  function cabin(s, side) {
    const w = 6
    const r = W.ls(n, s, side, 2.3, w, 3.8, 0.6)
    if (!r) return false
    const logs = 9
    for (let q = 0; q < logs; q++) {
      const y = 0.15 + q * 0.29
      const c = W.tone(0x9a6b42, 0.85 + roll() * 0.3)
      r.rod(-w / 2 - 0.25, y, 0.9, w / 2 + 0.25, y, 0.9, 0.155, c, 11)
      r.rod(-w / 2 - 0.25, y, 3.8, w / 2 + 0.25, y, 3.8, 0.155, c, 11)
      for (const x of [-w / 2, w / 2]) r.rod(x, y + 0.14, 0.65, x, y + 0.14, 4.05, 0.155, c, 11)
    }
    r.box(0, 1.2, 2.35, w - 0.1, 2.9, 2.8, 0x6d4c30, 19)
    saddle(r, w + 0.2, 2.75, 3.9, 1.7, 0x5a6b3a, 13, false)
    r.box(0, -0.05, 0.3, w, 0.18, 1.2, 0x8b6644, 19)
    for (const x of [-w / 2 + 0.1, -0.9, 0.9, w / 2 - 0.1])
      r.rod(x, 0, -0.2, x, 2.6, -0.2, 0.08, 0x7a5a3e, 11)
    r.box(0.2, 1.05, 0.72, 0.95, 1.95, 0.08, 0x3f5a34, 19)
    for (const x of [-1.8, 2.1]) pane(r, x, 1.4, 0.95, 0.95, true, 0xe9dcc0, 0.74)
    for (let y = 0; y < 5; y++)
      for (let q = 0; q < 9 - y; q++)
        r.rod(
          -2.8 + (q + y / 2) * 0.17,
          0.12 + y * 0.15,
          0.1,
          -2.8 + (q + y / 2) * 0.17,
          0.12 + y * 0.15,
          0.6,
          0.08,
          W.tone(0xc79a68, 0.8 + roll() * 0.35),
          11,
          r.detail,
        )
    sign(r, 0, 2.5, -0.32, 0.4, 0x5a3d26, 'cabin')
    chimney(r, 1.7, 3.2, 2.9, 1.6, false)
    rest(r, w + 0.35, 2.7, 3.97, { front: 0.9, frame: 0xe9dcc0, lit: 0.6, wood: true })
    return true
  }
  /** An open shelter with a map and benches. */
  function shelter(s, side) {
    const w = 5
    const r = W.ls(n, s, side, 1.9, w, 2.8, 0.5)
    if (!r) return false
    for (const x of [-w / 2 + 0.2, w / 2 - 0.2])
      for (const z of [0.2, 2.5]) {
        r.rod(x, -0.5, z, x, 2.5, z, 0.12, 0x7a5a3e, 11)
        r.rod(x, 1.7, z, x - Math.sign(x) * 0.7, 2.5, z, 0.07, 0x7a5a3e, 11)
      }
    saddle(r, w, 2.55, 2.7, 1.3, 0x7c6650, 19, false)
    r.box(0, 1.35, 2.5, 3, 1.4, 0.08, 0xe9dcc0, 16)
    for (let q = 0; q < 5; q++)
      r.box(
        (roll() - 0.5) * 2.4,
        1.35 + (roll() - 0.5),
        2.45,
        0.5 + roll() * 0.5,
        0.12,
        0.02,
        pick([0x5f7f38, 0x3f7f9d, 0xb98a55]),
        16,
        r.detail,
      )
    for (const z of [0.9, 1.8]) r.box(0, 0.45, z, 2.6, 0.08, 0.35, 0xb98a55, 19)
    for (const x of [-1, 1]) r.box(x, 0.15, 1.35, 0.12, 0.5, 1.3, 0x8b6644, 19)
    sign(r, 0, 2.42, -0.36, 0.36, 0x3f5a34, 'shelter')
    return true
  }

  // ---- Port Ember ----
  /** A brick warehouse with loading doors, a hoist and lit arches. */
  function warehouse(s, side) {
    const w = 8.4
    const h = 6 + Math.floor(roll() * 2) * 2.2
    const r = W.ls(n, s, side, 2.3, w, 4, 0.8)
    if (!r) return false
    r.box(0, h / 2 - 0.6, 2, w, h + 1.2, 4, pick([0x8d4a38, 0x7c4336, 0x9a5a44]), 1)
    for (const y of [2.85, h - 0.15]) r.box(0, y, 1.95, w + 0.16, 0.18, 4.1, 0xb9a48c, 9)
    saddle(r, w, h, 4, 1.5, 0x4a4f58, 10, false)
    for (const x of [-2.75, 2.75]) {
      r.box(x, 1.25, -0.04, 2.2, 2.5, 0.09, pick([0x2f5a62, 0x8f3f2a, 0x3d4a58]), 10)
      for (let q = 0; q < 6; q++) r.box(x, 0.3 + q * 0.4, -0.1, 2.2, 0.05, 0.04, IRON, 10, r.detail)
      r.box(x, 2.66, -0.45, 2.5, 0.06, 0.9, 0x4a4f58, 10)
      r.box(x, 2.6, -0.8, 0.5, 0.06, 0.12, glow(2.2), 16, r.lit)
    }
    const rows = h > 7 ? 2 : 1
    for (let y = 0; y < rows; y++)
      for (let q = 0; q < 5; q++)
        if (q !== 2) pane(r, (q - 2) * 1.62, 4 + y * 2.1, 0.95, 1.25, roll() < 0.45, 0x3d3a38)
    // A door in the middle of each floor, a beam above it, and a load on the hook.
    r.box(0, 4, -0.03, 1.1, 1.7, 0.08, 0x3d4a58, 19)
    r.beam(0, h + 0.75, 1, 0, h + 0.75, -1.35, 0.16, 0.2, 0xe0a020, 10)
    r.rod(0, h + 0.65, -1.2, 0, 3.4, -1.2, 0.015, IRON, 10)
    r.box(0, 3, -1.2, 0.75, 0.7, 0.75, 0xb98a55, 19)
    sign(r, 0, 3.05 + (rows - 1) * 0.02, -0.12, 0.5, 0xf1efe9, 'warehouse')
    rest(r, w, h - 0.25, 4, { frame: 0x3d3a38, lit: 0.25 })
    return true
  }
  /** Two round tanks with a stair and a pipe. */
  function tanks(s, side) {
    const r = W.ls(n, s, side, 2.3, 8, 4, 0.8)
    if (!r) return false
    for (const [x, rad, h, c] of [
      [-2.1, 1.9, 5.2, 0xd8d4c8],
      [2.1, 1.6, 3.9, 0xb9683c],
    ]) {
      r.main.rod(r.at(x, -0.5, 2), r.at(x, h, 2), rad, c, 10, rad, 20)
      r.main.rod(r.at(x, h, 2), r.at(x, h + 0.5, 2), rad, W.tone(c, 0.85), 10, 0.3, 20)
      for (const y of [1.2, 2.5, 3.8])
        if (y < h)
          r.main.rod(r.at(x, y, 2), r.at(x, y + 0.07, 2), rad + 0.03, IRON, 10, rad + 0.03, 20)
      r.box(x + 0.6, h + 0.75, 2, 0.1, 0.1, 0.1, W.tone(0xff4a2a, 2.6), 16, r.lit)
    }
    for (let q = 0; q < 12; q++)
      r.box(-3.4 + q * 0.24, 0.2 + q * 0.42, 0.05, 0.3, 0.05, 0.5, IRON, 10, r.detail)
    r.rod(-1.9, 0.8, 0.02, 2, 0.8, 0.3, 0.14, 0xe0a020, 10)
    r.rod(2, 0.8, 0.3, 2, 2.2, 0.3, 0.14, 0xe0a020, 10)
    sign(r, -2.1, 2.9, 0.02, 0.5, 0x173b55, 'tanks')
    return true
  }
  /** A noodle bar with a cloth over the door and stools. It replaces some stalls. */
  function bar(s, side) {
    const w = 4.1
    const r = W.ls(n, s, side, 1.25, w, 2.9)
    if (!r) return false
    const paint = pick([0x8f2f2a, 0x23505a, 0x3b3a5a, 0x7a5a1f])
    r.box(0, 2.35, 1.5, w, 5.8, 2.8, paint, 2)
    r.box(0, 1.65, 0.07, w - 0.6, 1.7, 0.06, glow(1.45), 16, r.lit)
    r.box(0, 0.95, -0.22, w - 0.3, 0.09, 0.55, 0xc79a68, 19)
    r.box(0, 0.4, -0.05, w - 0.4, 1.1, 0.2, 0x5a4334, 19)
    for (let q = 0; q < 5; q++)
      r.box((q - 2) * 0.68, 2.35, -0.2, 0.62, 0.62, 0.03, q % 2 ? 0xf4efe2 : 0xc4372f, 14)
    for (let q = 0; q < 4; q++) {
      const x = (q - 1.5) * 0.82
      r.rod(x, -0.05, -0.62, x, 0.6, -0.62, 0.03, IRON, 10)
      r.rod(x, 0.6, -0.62, x, 0.67, -0.62, 0.17, 0xc4372f, 14)
      r.rod(x, 1.02, 0.35, x, 1.42, 0.35, 0.09, pick([0x2a1c14, 0x4a3020]), 16)
    }
    for (const x of [-1.1, 1.1]) pane(r, x, 4.05, 1.1, 1.2, roll() < 0.6, 0x2c2a2c)
    r.box(0, 5.3, 1.45, w + 0.4, 0.16, 3.4, 0x2c3238, 10)
    sign(r, 0, 2.98, -0.3, 0.56, pick([0xf2b23c, 0x9f2722, 0x173b55]))
    // A lantern at each side.
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) {
      const c = r.at(x, 2.5, -0.42)
      r.lit.rod(W.up(c, -0.2), c, 0.12, W.tone(0xff5a3a, 1.7), 16, 0.17, 8)
      r.lit.rod(c, W.up(c, 0.2), 0.17, W.tone(0xff5a3a, 1.7), 16, 0.12, 8)
      n.spark(c, 0xff5a3a, 0.7, 0.24)
    }
    return true
  }

  const k = { n, W, roll, fair: { smoke: chimneys, pools: [] }, fronts: [] }
  const STONES = [0xa9b3b8, 0xd2c4a6, 0x86a2c8, 0xb7785e, 0x93a898]
  const gable = (s, side) =>
    !!gabled(k, s, side, {
      paint: pick(STONES),
      wreath: false,
      lights: false,
      room: 0.35,
      out: 2.25,
    })

  const self = {
    /** The brick house of the game: its back and its ends. */
    backs: (r, h) => rest(r, 7.1, h - 0.1, 3.17, { front: 0.05, wood: roll() < 0.5 }),
    /** A house of the snow town. Returns true when it stands or the place stays empty. */
    house(s, side) {
      const which = turn++ % 8
      if (!single && s > track.length * 0.3) return (single = chapel(s, side))
      if (which === 1 || which === 4) return gable(s, side)
      if (which === 2) return workshop(s, side)
      if (which === 5) return narrow(s, side)
      // A gap: one sees the woods and the hills.
      return which === 6
    },
    /** What stands where the game puts its pavilion. */
    pavilion(s, side) {
      const which = turn++ % 4
      if (region === 1) {
        if (which % 2) crag(s, side)
        else if (which) shack(s, side)
        else huts(s, side)
        return true
      }
      if (region === 4) return which % 2 ? tanks(s, side) || true : warehouse(s, side) || true
      if (region === 2)
        return which === 3 ? true : which % 2 ? shelter(s, side) || true : cabin(s, side) || true
      if (theme === 'glass') return which === 2 && studio(s, side)
      return which === 1
        ? greenhouse(s, side)
        : which === 2
          ? tea(s, side)
          : which === 3 && studio(s, side)
    },
    /** A tree in a planter: the coast and the port have none of the garden's maples. */
    tree(p) {
      if (region !== 1 && region !== 4) return false
      const rand = n.rand
      n.rand = roll
      if (region === 1) {
        if (roll() < 0.5) W.rock(n, p, 0.9 + roll() * 0.9, 0.7 + roll() * 0.8, 0xc9744a)
        W.bush(n, W.off(p, 0.3, 0, 0.4), 0.8 + roll() * 0.6, 5)
        W.bush(n, W.off(p, -0.3, 0, -0.3), 0.6 + roll() * 0.5, 5)
      } else W.bush(n, p, 0.9 + roll() * 0.7, roll() < 0.5 ? 4 : 5)
      n.rand = rand
      return true
    },
    /** Stalls of the night market: some are bars, some places stay open. */
    stall(s, count) {
      const which = count % 5
      if (which === 2) return bar(s, 1)
      if (which === 4) {
        // An open place: two tables under a lamp.
        for (const u of [-1, 1]) {
          const p = n.edge(s + u * 1.1, 1, 1.35, 0.25)
          if (!n.clear(p, 0.6)) return true
          const out = n.batch('detail', p)
          out.rod(p, W.up(p, 0.68), 0.05, IRON, 10, 0.05, 7)
          out.rod(W.up(p, 0.68), W.up(p, 0.73), 0.42, 0xc79a68, 19, 0.42, 14)
          for (let q = 0; q < 4; q++) {
            const a = (q / 4) * TAU + 0.6
            const c = W.off(p, Math.sin(a) * 0.72, 0, Math.cos(a) * 0.72)
            out.rod(c, W.up(c, 0.42), 0.035, IRON, 10, 0.035, 6)
            out.rod(W.up(c, 0.42), W.up(c, 0.48), 0.17, [0xc4372f, 0x3f9d98][q % 2], 14, 0.17, 10)
          }
        }
        return true
      }
      return false
    },
    /** A sign for a stall of the game. */
    named(s, side, colour) {
      const p = n.edge(s, side, 1.261)
      const at = (x, y, z) => W.turn(p, z * side, y, x, p.yaw)
      const box = (x, y, z, w, h, d, c, kind, out) => out.box(at(x, y, z), d, h, w, p.yaw, c, kind)
      if (!n.clear(p, 0.4)) return
      sign({ at, box, side, detail: n.batch('detail', p) }, 0, 3.16, -0.36, 0.42, colour, 'stall')
    },
    /** The second row, and an edge for roads that look like the land beside them. */
    behind() {
      behind(T, W, n, roll, chimneys)
      if (theme === 'beach') edges()
      if (theme === 'cliff' && region === 1) parch(n)
    },
    /** Everything is built: the signs become one mesh. */
    finish() {
      if (boards.length) names()
      if (chimneys.length)
        smoke(T, n.root, chimneys.slice(0, n.quality ? 14 : 7), n.quality, n.clock)
    },
  }

  /**
   * The edge of a beach road: short rows of posts with a rope, then old boards
   * half under the sand, then shells and stones. It shows where the road ends.
   */
  function edges() {
    const wood = [0xb99b76, 0xa58662, 0xcbb08a]
    for (const side of [-1, 1]) {
      let s = 3 + roll() * 3
      while (s < track.length - 4) {
        const kind = Math.floor(roll() * 5)
        if (kind < 3) {
          let last = null
          for (let q = 0; q < 5 && s < track.length - 3; q++, s += 1.75) {
            const p = n.edge(s, side, 0.2, -0.3)
            if (!n.clear(p, 0.02)) {
              last = null
              continue
            }
            const out = n.batch('structure', p)
            const lean = W.off(
              p,
              (roll() - 0.5) * 0.09,
              0.86 + roll() * 0.12,
              (roll() - 0.5) * 0.09,
            )
            out.rod(p, lean, 0.062, pick(wood), 11, 0.05, 7)
            out.rod(
              W.off(lean, 0, -0.16, 0),
              W.off(lean, 0, -0.1, 0),
              0.075,
              0xeadfc6,
              14,
              0.075,
              7,
            )
            const top = W.off(lean, 0, -0.13, 0)
            if (last)
              for (let k = 0, from = last; k < 5; k++) {
                const t = (k + 1) / 5
                const to = last.clone().lerp(top, t)
                to.y -= 0.2 * 4 * t * (1 - t)
                n.batch('cable', p).rod(from, to, 0.02, 0xd8c7a0, 14, 0.02, 5, false)
                from = to
              }
            last = top
          }
        } else if (kind === 3) {
          for (let q = 0; q < 4; q++, s += 0.95) {
            const p = n.edge(s, side, 0.12, -0.06 + roll() * 0.05)
            n.batch('detail', p).box(
              p,
              0.13,
              0.2,
              0.86,
              p.yaw + (roll() - 0.5) * 0.24,
              pick(wood),
              19,
            )
          }
        } else
          for (let q = 0; q < 6; q++, s += 0.7) {
            const p = n.edge(s, side, 0.14 + roll() * 0.4, 0.01)
            const size = 0.07 + roll() * 0.13
            W.rock(n, p, size, size * 0.8, roll() < 0.4 ? 0xf6e9dc : 0xb7a48c, false, 'detail')
          }
        s += 0.8 + roll() * 2.4
      }
    }
  }

  function names() {
    const g = new T.Geometry()
    const at = []
    const uv = []
    const tone = []
    const index = []
    const c = new T.Color()
    boards.forEach(({ at: four, line, paper }, q) => {
      c.set(paper)
      const corner = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]
      four.forEach((p, i) => {
        at.push(p.x, p.y, p.z)
        uv.push(corner[i][0], (line + mix(0.06, 0.94, corner[i][1])) / 8)
        tone.push(c.r, c.g, c.b)
      })
      const f = q * 4
      index.push(f, f + 1, f + 2, f, f + 2, f + 3)
    })
    const set = (name, list, size) =>
      g.setAttribute(name, new T.Attribute(new Float32Array(list), size))
    set('position', at, 3)
    set('uv', uv, 2)
    set('color', tone, 3)
    // The light of a sign comes from above, whatever way it looks.
    set(
      'normal',
      at.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    )
    g.setIndex(new T.Attribute(new Uint16Array(index), 1))
    const list = NAMES[region] ?? NAMES[0]
    const map = words(W, list, SHAPE, SHAPE)
    n.maps.signs = map
    const m = new W.Lambert({ side: 2, vertexColors: true })
    m.customProgramCacheKey = () => 'rally-signs'
    m.onBeforeCompile = s => {
      s.uniforms.names = { value: map }
      s.uniforms.own = { value: dark ? 0.55 : 0.1 }
      s.vertexShader =
        'varying vec2 st;\n' +
        s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nst=uv;')
      s.fragmentShader =
        'varying vec2 st; uniform sampler2D names; uniform float own;\n' +
        s.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            float ink=smoothstep(.38,.62,texture2D(names,st).r);
            float light=dot(diffuseColor.rgb,vec3(.3,.6,.1));
            diffuseColor.rgb=mix(diffuseColor.rgb,light>.3?vec3(.05,.07,.1):vec3(1.,.9,.7),ink);`,
          )
          .replace(
            '#include <opaque_fragment>',
            'outgoingLight+=diffuseColor.rgb*own;\n#include <opaque_fragment>',
          )
    }
    const mesh = new T.Mesh(g, m)
    mesh.name = 'Shop signs'
    n.root.add(mesh)
  }
  return self
}

/** Trunks, cranes and roofs far behind the road: they close the gaps to the sky. */
function behind(T, W, n, roll, chimneys) {
  const { track } = n
  const { region, theme, length } = track
  // They are seen from the whole circuit, so they are not in the near cells.
  const out = new (n.batch('structure', track.sample(0)).constructor)()
  const lit = new out.constructor()
  const land = p => {
    p.y = n.height(p.x, p.z)
    return p.y > n.seaLevel + 0.2
  }
  if (region === 2 && theme !== 'cliff') {
    // Dark trunks and high crowns between 9 and 22 metres.
    const many = [70, 130, 210][n.quality]
    for (let q = 0; q < many; q++) {
      const p = n.edge(roll() * length, roll() < 0.5 ? -1 : 1, 9 + roll() * 13)
      if (!n.clear(p, 6) || !land(p)) continue
      const h = 7 + roll() * 6
      const r = 0.12 + roll() * 0.14
      const tone = 0.42 + roll() * 0.3
      const top = W.off(p, (roll() - 0.5) * 1.2, h, (roll() - 0.5) * 1.2)
      out.rod(W.up(p, -0.4), top, r, W.tone(0x6b5a48, tone), 11, r * 0.5, 5, false)
      if (q % 2 === 0) W.tree(n, W.off(p, 0.4, 0, 0.3), h * 0.92, q % 4 ? 5 : 3)
    }
  }
  if (region === 3 && theme !== 'ice') {
    // Roofs behind the houses, some with a chimney that smokes.
    for (let s = 6; s < length; s += [17, 12, 9][n.quality])
      for (const side of [-1, 1]) {
        const p = n.edge(s + roll() * 4, side, 9.5 + roll() * 5)
        if (!n.clear(p, 6.5) || !land(p)) continue
        const w = 5 + roll() * 3
        const h = 4 + roll() * 4.5
        const deep = 4.5
        const yaw = p.yaw + (roll() - 0.5) * 0.5
        const wall = [0x7f8fa0, 0x9c8f7c, 0x8a6f64, 0x77848a][Math.floor(roll() * 4)]
        const warm = W.tone(WARM, n.style.late ? 1.25 : 0.8)
        out.box(W.up(p, h / 2 - 1), deep, h + 2, w, yaw, wall, 9)
        const at = (x, y, z) => W.turn(p, x, y, z, yaw)
        for (const q of [-1, 1]) {
          const a = [
            at(q * (deep / 2 + 0.3), h - 0.2, -w / 2 - 0.2),
            at(q * (deep / 2 + 0.3), h - 0.2, w / 2 + 0.2),
          ]
          const b = [at(0, h + 2.1, w / 2 + 0.2), at(0, h + 2.1, -w / 2 - 0.2)]
          out.quad(a[0], a[1], b[0], b[1], SNOW, 5, 3, 2)
          const z = (q * w) / 2
          out.tri(at(-deep / 2, h - 0.05, z), at(0, h + 2, z), at(deep / 2, h - 0.05, z), wall, 9)
          const o = { high: h - 0.3, roll, warm, snow: true, fine: n.quality > 1, lit: 0.45 }
          dress(out, (a, y, far) => at(q * (deep / 2 + far), y, a), { wide: w, door: q > 0, ...o })
          dress(out, (a, y, far) => at(a, y, q * (w / 2 + far)), { wide: deep, ...o })
        }
        out.box(at(0.7, h + 1.9, w * 0.22), 0.55, 1.7, 0.55, yaw, 0x8d5546, 1)
        out.box(at(0.7, h + 2.8, w * 0.22), 0.66, 0.14, 0.66, yaw, SNOW, 5)
        if (roll() < 0.4) chimneys.push(at(0.7, h + 3, w * 0.22))
      }
  }
  if (region === 4) port(W, n, out, lit, roll)
  for (const [b, material, name] of [
    [out, n.materials.structure, 'Second row'],
    [lit, n.materials.light, 'Lights of the second row'],
  ]) {
    const mesh = b.bake(material, !material.isMeshBasicMaterial)
    if (!mesh) continue
    mesh.name = name
    mesh.receiveShadow = false
    n.root.add(mesh)
  }
}

/** A ship at the quay on the other side of the water, and cranes over it. */
function port(W, n, out, lit, roll) {
  const { bounds, center } = n
  const wide = bounds.max.x - bounds.min.x
  const long = bounds.max.z - bounds.min.z
  const far = Math.max(wide, long) * 0.5 + 46
  const place = (angle, r) => {
    const p = center.clone()
    p.x += Math.sin(angle) * r
    p.z -= Math.cos(angle) * r
    p.y = n.seaLevel
    p.yaw = angle
    return p
  }
  const boxes = [0x1f5f86, 0xa8432f, 0xc89a34, 0x3f7a5e, 0x8b8f92, 0x7a4a6a]
  // The ship lies across the view.
  const ship = place(0.6 + roll() * 0.8, far)
  const at = (x, y, z) => W.turn(ship, x, y, z)
  const hull = 0x2a3038
  const L = 34
  out.box(at(0, 2.2, 0), L * 2 - 9, 5.4, 11, ship.yaw, hull, 10)
  out.box(at(0, 0.1, 0), L * 2 - 9.5, 1.6, 11.06, ship.yaw, 0x8f2f26, 10)
  for (const z of [-5.5, 5.5]) {
    out.quad(at(L - 4.5, -0.5, z), at(L + 3, 6, 0), at(L + 3, 6, 0), at(L - 4.5, 4.9, z), hull, 10)
    out.tri(at(L - 4.5, -0.5, z), at(L - 1, -0.5, 0), at(L + 3, 6, 0), hull, 10)
  }
  for (let q = 0; q < 9; q++)
    for (let y = 0; y < 2 + Math.floor(roll() * 3); y++)
      out.box(
        at(-L + 16 + q * 5.4, 6.2 + y * 2.5, 0),
        5,
        2.4,
        9.6,
        ship.yaw,
        boxes[Math.floor(roll() * 6)],
        10,
      )
  out.box(at(-L + 8, 9, 0), 5.5, 9, 9.5, ship.yaw, 0xe6e2d8, 10)
  out.box(at(-L + 8, 13.9, 0), 4, 1.6, 12, ship.yaw, 0xe6e2d8, 10)
  out.rod(at(-L + 6, 13, 0), at(-L + 6, 18, 0), 1, 0xb9683c, 10, 0.9, 12)
  const on = n.style.late ? 1.5 : 0.6
  for (let y = 0; y < 3; y++)
    for (let q = 0; q < 7; q++)
      if (roll() < 0.7)
        for (const z of [-4.8, 4.8])
          lit.box(
            at(-L + 5.9 + q * 0.7, 6.6 + y * 1.9, z),
            0.4,
            0.6,
            0.1,
            ship.yaw,
            W.tone(0xffd9a0, on),
            16,
          )
  // Three cranes on the far quay.
  const quay = place(ship.yaw, far + 13)
  const to = (x, y, z) => W.turn(quay, x, y, z)
  out.box(to(0, 0, 4), 110, 3.4, 14, quay.yaw, 0x6f7478, 9)
  for (let q = 0; q < 3; q++) {
    const x = -26 + q * 25 + roll() * 6
    const c = [0xb9502e, 0x2f6f8f, 0xb9502e][q]
    for (const dx of [-4, 4]) {
      for (const z of [0, 8]) out.rod(to(x + dx, 1, z), to(x + dx * 0.8, 21, z), 0.5, c, 10, 0.4, 5)
      out.beam(to(x + dx, 9, 0), to(x + dx, 9, 8), 0.6, 0.6, c, 10)
      out.beam(to(x + dx * 0.9, 21, -17), to(x + dx * 0.9, 21, 14), 0.6, 1, c, 10)
      out.rod(to(x + dx * 0.8, 29, 2), to(x + dx * 0.9, 21.4, -15), 0.12, c, 10, 0.12, 4)
      out.rod(to(x + dx * 0.8, 29, 2), to(x + dx * 0.9, 21.4, 13), 0.12, c, 10, 0.12, 4)
      out.rod(to(x + dx * 0.8, 21, 2), to(x + dx * 0.8, 29, 2), 0.35, c, 10, 0.3, 5)
    }
    for (const [y, z] of [
      [29.4, 2],
      [21.8, -17],
    ]) {
      lit.box(to(x, y, z), 0.7, 0.7, 0.7, quay.yaw, W.tone(0xff4a2a, 2), 16)
      n.spark(to(x, y, z), 0xff4a2a, 5, 0.3)
    }
    for (let e = 0; e < 4; e++)
      out.box(
        to(x + 9 + (e % 2) * 6, 3 + Math.floor(e / 2) * 2.6, 3),
        5.6,
        2.5,
        2.5,
        quay.yaw,
        boxes[Math.floor(roll() * 6)],
        10,
      )
  }
}
