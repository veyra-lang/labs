// The scenery of Frost Fair: everything that does not move. It is built with
// the tools of the game, so it has the same light, textures and culling.
import { around } from './walls.mjs'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = (a, b, v) => ((v = clamp((v - a) / (b - a))), v * v * (3 - 2 * v))
const mix = (a, b, t) => a + (b - a) * t

/** Places on the island: east and north of the start line, in metres. */
export const TREE = { x: 9.4, north: 24, height: 10.6 }
export const LAKE = { x: 62, north: 36.5, wide: 41, deep: 27, level: -0.035 }
const SQUARE = { x: 11, north: 21, r: 10.5, level: 0.9 }
const HILLS = [
  // east, north, height, radius
  [96, -14, 9, 15],
  [82, -36, 8, 14],
  [56, -40, 6, 13],
  [30, -46, 4.5, 11],
  [40, 4, 5.2, 13],
  [56, 6, 3.4, 10],
  [28, -4, 2.4, 9],
  [-14, 44, 4.5, 12],
  [8, 54, 5, 12],
  [32, 58, 3.6, 10],
  [-26, 14, 3, 9],
  [-30, -10, 3.4, 10],
]

/** Below zero on the lake, one or more on dry land. */
export function shore(x, z) {
  const a = (x - LAKE.x) / LAKE.wide
  const b = (-z - LAKE.north) / LAKE.deep
  const t = Math.atan2(b, a)
  const r = Math.hypot(a, b)
  const edge =
    1 + 0.045 * Math.sin(3 * t + 0.6) + 0.03 * Math.sin(7 * t + 2) + 0.02 * Math.sin(11 * t)
  return ((r - edge) * (LAKE.wide + LAKE.deep)) / 2
}

export function terrain(track) {
  const { marks, nodes, length } = track
  const around = s => ((s % length) + length) % length
  const posts = nodes.filter((_, k) => k % 14 === 0).map(n => [n.x, n.z, n.floor])
  /** A calm height between all parts of the road, so that no cliff cuts the island. */
  function calm(x, z) {
    let sum = 0
    let all = 0
    for (const [px, pz, h] of posts) {
      const d = (px - x) ** 2 + (pz - z) ** 2 + 4
      const w = 1 / (d * d)
      sum += h * w
      all += w
    }
    return sum / all
  }
  const lakeside = s => s > marks.lake - 1 && s < marks.shore + 4
  return {
    verge(s) {
      return lakeside(around(s)) ? 'ploughed' : 'snow'
    },
    /** h is the height the game would use, near the distance to the road. */
    land(x, z, h, near, sea) {
      const far = smooth(1.6, 8, near)
      let y = h
      if (far > 0) {
        let hill = calm(x, z)
        for (const [east, north, up, r] of HILLS) {
          const d = ((x - east) ** 2 + (-z - north) ** 2) / (r * r)
          if (d < 6) hill += up * Math.exp(-d)
        }
        hill += 0.35 * Math.sin(x * 0.31 + z * 0.17) + 0.25 * Math.sin(z * 0.43 - x * 0.2)
        const out = smooth(9, 24, near) * smooth(46, 66, Math.hypot(x - 37, z + 10))
        y = mix(h, mix(hill, sea - 1.6, out), far)
      }
      // The square of the town is level and swept.
      const square = Math.hypot(x - SQUARE.x, -z - SQUARE.north) - SQUARE.r
      if (square < 4 && near > 0.4)
        y = mix(
          SQUARE.level + 0.05 * Math.sin(x * 1.9) * Math.sin(z * 1.7),
          y,
          smooth(-0.5, 4, square),
        )
      // The lake bed lies under the ice. Snow drifts reach through it.
      const water = shore(x, z)
      if (water < 5) {
        const drift =
          0.5 * Math.sin(x * 0.47 + 1.3 * Math.sin(z * 0.23)) +
          0.35 * Math.sin(z * 0.61 - x * 0.19 + 2) +
          0.25 * Math.sin(x * 1.13 + z * 0.71)
        const bed = LAKE.level - 0.24 + 0.34 * smooth(0.25, 0.95, drift)
        const dry = Math.max(y, LAKE.level + 0.16 + 0.1 * water)
        y = near < 0.25 ? y : mix(bed, dry, smooth(-1.6, 3.4, water))
      }
      return y
    },
  }
}

const SNOWY = 0xffffff
const PLANK = 0xb98a58
const BEAM = 0x5a4334
const IRON = 0x333a44
const WARM = 0xffb45c
const PLASTER = [0xf0bf62, 0xc9664a, 0x8fae94, 0xefe2c4, 0x86a2c8, 0xd98f62, 0xb7564e, 0xd8cfae]
const CLOTH = [0xc4372f, 0x2f6b4f, 0x2d4f8e, 0xb9812c]

/** Build the fair. Returns what the moving parts need: lamps, wires, chimneys. */
export function decorate(n, W) {
  const { track } = n
  const m = track.marks
  const roll = (n.rand = W.dice(50871))
  const fair = { wires: [], smoke: [], pools: [], bulbs: [], balls: [], tree: null, clock: null }
  const kit = { n, W, m, roll, fair, track, fronts: [] }
  n.materials.fir ??= needles(W)
  sky(kit)
  ice(kit)
  bigTree(kit)
  town(kit)
  stalls(kit)
  lake(kit)
  hill(kit)
  woods(kit)
  wires(kit)
  lamplight(kit)
  return fair
}

function sky({ n }) {
  const dome = n.root.children.find(c => c.name === 'Ocean sky')
  if (dome) {
    dome.material.uniforms.cover.value = -0.045
    dome.material.uniforms.brightness.value = 0.6
  }
}

/** One sheet of ice under the snow of the lake. The road on it is drawn by the game. */
function ice({ n, W }) {
  const out = n.batch('ice', null)
  const { x, north, wide, deep, level } = LAKE
  out.grid(24, 16, (u, v) => {
    const px = x + (u * 2 - 1) * (wide + 6)
    const pz = -north + (v * 2 - 1) * (deep + 6)
    out.vertex(W.vec(px, level, pz), W.tone(0xffffff), 6, px * 0.17, pz * 0.17)
  })
}

/** A point on the ground at a place east and north of the start line. */
const place = ({ n, W }, x, north, up = 0) => {
  const p = W.vec(x, n.height(x, -north) + up, -north)
  p.yaw = 0
  return p
}

// ---- houses ----

/**
 * A tall narrow house with its gable to the road. Lengths in metres: `w` along
 * the road, `h` to the eaves. `r` maps (along, up, away from the road).
 */
export function house(k, s, side, o = {}) {
  const { n, W, roll, fair } = k
  const w = o.w ?? 4.4 + roll() * 1.1
  const h = o.h ?? 4.1 + Math.floor(roll() * 2) * 1.5
  const deep = o.deep ?? 3.5
  const out = o.out ?? 2.05
  const r = W.ls(n, s, side, out, w, deep, o.room ?? 0.45)
  if (!r) return null
  const { at, box, beam, rod, main, lit, detail } = r
  const paint = o.paint ?? PLASTER[Math.floor(roll() * PLASTER.length)]
  const timber = o.timber ?? roll() < 0.45
  const gable = o.gable ?? w * (0.62 + roll() * 0.18)
  const half = w / 2
  const wall = W.tone(paint, 1.12)
  const trim = timber ? BEAM : 0xf3ead6
  box(0, h / 2 - 0.6, deep / 2, w, h + 1.2, deep, wall, 9)
  box(0, 0.12, deep / 2, w + 0.14, 0.5, deep + 0.14, 0x8c8a86, 8)
  main.tri(at(-half, h, 0), at(0, h + gable, 0), at(half, h, 0), wall, 9, w * 0.6, gable * 0.6)
  main.tri(at(-half, h, deep), at(0, h + gable, deep), at(half, h, deep), wall, 9, w * 0.6, 2)
  // The roof, and a thick quilt of snow on it.
  for (const q of [-1, 1]) {
    const eave = half + 0.26
    const low = h - (0.26 * gable) / half
    const line = lift => [
      at(0, h + gable + 0.1 + lift, -0.3),
      at(q * eave, low + 0.1 + lift, -0.3),
      at(q * eave, low + 0.1 + lift, deep + 0.2),
      at(0, h + gable + 0.1 + lift, deep + 0.2),
    ]
    const [a, b, c, d] = line(0)
    const [e, f, g, i] = line(0.24)
    main.quad(a, b, c, d, 0x6d3c33, 1, 3, 3)
    main.quad(e, f, g, i, W.tone(SNOWY, 1.02), 5, 2.2, 2.2)
    main.quad(a, b, f, e, SNOWY, 5, 2, 0.2)
    main.quad(b, c, g, f, W.tone(SNOWY, 0.93), 5, 2, 0.2)
    beam(0, h + gable + 0.02, -0.27, q * eave, low + 0.02, -0.27, 0.07, 0.17, trim, 19)
    // Icicles along the eave.
    for (let j = 0; j < (n.quality ? 9 : 4); j++) {
      const y = -0.2 + ((j + roll() * 0.7) / 9) * deep
      const long = 0.1 + roll() * 0.26
      rod(q * eave, low + 0.12, y, q * eave, low + 0.12 - long, y, 0.024, 0xcfe4ff, 6, detail)
    }
  }
  // Ground floor: a lit shop window, a door with a wreath and a beam above them.
  const floor = 2.35
  box(0, floor, -0.05, w + 0.06, 0.16, 0.22, trim, 19)
  box(0, floor + 0.13, -0.09, w + 0.06, 0.1, 0.3, SNOWY, 5)
  const door = (roll() < 0.5 ? -1 : 1) * w * 0.29
  const shop = -Math.sign(door) * w * 0.17
  const glow = W.tone(WARM, 1.5 + roll() * 0.35)
  window(k, r, shop, 1.22, w * 0.5, 1.35, glow, 3)
  box(
    door,
    0.98,
    -0.02,
    0.98,
    2.1,
    0.12,
    [0x7a2f28, 0x28503f, 0x2b4468, 0x6d4a2a][Math.floor(roll() * 4)],
    19,
  )
  box(door, 2.04, -0.07, 1.14, 0.1, 0.14, trim, 19)
  for (const q of [-1, 1]) box(door + q * 0.53, 1, -0.05, 0.1, 2.1, 0.14, trim, 19)
  if (o.wreath !== false) wreath(k, at(door, 1.42, -0.12), r.pos.yaw, 0.21)
  box(door, 0.1, -0.42, 1.2, 0.2, 0.72, 0x9a9894, 8)
  // Upper floors.
  const rows = Math.max(1, Math.round((h - floor) / 1.55))
  const step = (h - floor) / rows
  for (let q = 0; q < rows; q++) {
    const y = floor + step * (q + 0.55)
    const count = w > 4.6 ? 3 : 2
    for (let c = 0; c < count; c++) {
      const x = ((c + 0.5) / count - 0.5) * w * 0.9
      const on = roll() < 0.72
      window(k, r, x, y, 0.82, 1, on ? W.tone(WARM, 1.1 + roll() * 0.6) : null, 2)
    }
    if (timber) {
      box(0, floor + step * (q + 1), -0.04, w + 0.05, 0.14, 0.14, BEAM, 19)
      for (let c = 0; c <= count; c++)
        box((c / count - 0.5) * w * 0.965, y, -0.03, 0.13, step, 0.11, BEAM, 19)
      for (const q2 of [-1, 1])
        beam(
          q2 * half * 0.93,
          y - step * 0.45,
          -0.03,
          q2 * half * 0.7,
          y + step * 0.4,
          -0.03,
          0.1,
          0.09,
          BEAM,
          19,
        )
    }
  }
  const attic = h + gable * 0.34
  if (gable > 2.2) window(k, r, 0, attic, 0.66, 0.78, W.tone(WARM, 1.35), 2)
  if (timber) {
    box(0, h + 0.02, -0.04, w * 0.98, 0.15, 0.14, BEAM, 19)
    for (const q of [-1, 1])
      beam(q * half * 0.62, h, -0.03, q * 0.1, h + gable * 0.86, -0.03, 0.1, 0.09, BEAM, 19)
  }
  // Chimney with smoke.
  const cx = (roll() < 0.5 ? -1 : 1) * half * 0.5
  const cy = h + gable * 0.5
  box(cx, cy + 0.7, deep * 0.62, 0.55, 1.6, 0.55, 0x9c5a48, 1)
  box(cx, cy + 1.54, deep * 0.62, 0.66, 0.14, 0.66, SNOWY, 5)
  if (o.smoke ?? roll() < 0.5) fair.smoke.push(at(cx, cy + 1.7, deep * 0.62))
  // Lights under the gable.
  if (o.lights ?? roll() < 0.6)
    for (const q of [-1, 1])
      W.wi(
        n,
        at(q * (half + 0.2), h - 0.2, -0.33),
        at(0, h + gable - 0.14, -0.33),
        0.06,
        [0xffb04a],
        0.3,
      )
  // One sees the back and the ends from other parts of the lap.
  around(r, {
    w,
    h: h - 0.1,
    deep,
    roll,
    warm: W.tone(WARM, 1.3),
    frame: trim,
    snow: true,
    wood: roll() < 0.4,
    fine: n.quality > 0,
  })
  fair.pools.push({ s, side, out: out - 0.1, reach: 2.6, power: 0.55 })
  k.fronts.push({ s, side, out, half: w / 2, h })
  return r
}

/** A window: warm glass, a cross of bars, a sill with snow. No light means dark glass. */
function window(k, r, x, y, w, h, glow, bars) {
  const { box, detail } = r
  box(x, y, -0.01, w, h, 0.09, glow ?? 0x27364d, glow ? 23 : 17)
  for (const q of [-1, 1]) box(x + (q * w) / 2, y, -0.05, 0.07, h + 0.1, 0.09, 0xf7f0e0, 19)
  for (const q of [-1, 1]) box(x, y + (q * h) / 2, -0.05, w + 0.13, 0.07, 0.09, 0xf7f0e0, 19)
  for (let c = 1; c < bars; c++)
    box(x + (c / bars - 0.5) * w, y, -0.06, 0.045, h, 0.05, 0xf7f0e0, 19, detail)
  box(x, y + h * 0.16, -0.06, w, 0.045, 0.05, 0xf7f0e0, 19, detail)
  box(x, y - h / 2 - 0.05, -0.1, w + 0.2, 0.06, 0.2, 0xe9e0cc, 19)
  box(x, y - h / 2 + 0.02, -0.12, w + 0.16, 0.08, 0.17, SNOWY, 5)
}

function wreath({ n, W, roll }, p, yaw, size) {
  const out = n.batch('detail', p)
  const point = (a, r, lift = 0) => W.turn(p, lift, r * Math.sin(a), r * Math.cos(a), yaw)
  const parts = 12
  for (let q = 0; q < parts; q++)
    out.rod(
      point((q * TAU) / parts, size),
      point(((q + 1) * TAU) / parts, size),
      size * 0.27,
      W.tone(0x3e7a4c, 0.8 + roll() * 0.5),
      13,
      size * 0.27,
      6,
      false,
    )
  for (let q = 0; q < 6; q++) {
    const c = point((q * TAU) / 6 + 0.3, size * 1.02)
    out.rod(W.off(c, 0, -0.026, 0), W.off(c, 0, 0.026, 0), 0.034, 0xe0382c, 16, 0.034, 6)
  }
}

/** The clock tower at the end of the narrow street. Its hands stand at five to twelve. */
function tower(k, s, side, out) {
  const { n, W, fair } = k
  const w = 3.6
  const r = W.ls(n, s, side, out, w, w, 0.4)
  if (!r) return
  const { at, box, beam, main, lit } = r
  const h = 9.2
  const wall = W.tone(0xb9604a, 1.05)
  box(0, h / 2 - 0.6, w / 2, w, h + 1.2, w, wall, 1)
  box(0, 0.35, w / 2, w + 0.3, 1.1, w + 0.3, 0x8f8d8a, 8)
  for (const y of [3.4, 6.2, h - 0.1]) {
    box(0, y, w / 2, w + 0.24, 0.2, w + 0.24, 0xe8dcc2, 9)
    box(0, y + 0.14, w / 2, w + 0.26, 0.1, w + 0.26, SNOWY, 5)
  }
  for (const q of [-1, 1]) box(q * w * 0.47, h / 2, -0.03, 0.3, h, 0.2, 0xe8dcc2, 9)
  // An arch with a lit gate, then narrow windows.
  box(0, 1.25, -0.03, 1.5, 2.5, 0.12, W.tone(WARM, 1.5), 23)
  for (const q of [-1, 1]) box(q * 0.82, 1.3, -0.08, 0.18, 2.6, 0.2, 0xe8dcc2, 9)
  box(0, 2.66, -0.08, 1.9, 0.2, 0.22, 0xe8dcc2, 9)
  wreath(k, at(0, 3.05, -0.2), r.pos.yaw, 0.32)
  window(k, r, 0, 4.8, 0.8, 1.5, W.tone(WARM, 1.5), 2)
  // Clock faces on the three sides that a driver can see.
  const clock = (f, yaw) => {
    const ring = (radius, y, colour, batch) => {
      const parts = 28
      for (let q = 0; q < parts; q++) {
        const a = (q * TAU) / parts
        const b = ((q + 1) * TAU) / parts
        batch.tri(
          f(0, 0, y),
          f(Math.sin(a) * radius, Math.cos(a) * radius, y),
          f(Math.sin(b) * radius, Math.cos(b) * radius, y),
          colour,
          16,
        )
      }
    }
    ring(1.18, -0.04, 0x3b2a22, main)
    ring(1.06, -0.06, W.tone(0xffe9bd, 1.15), lit)
    for (let q = 0; q < 12; q++) {
      const a = (q * TAU) / 12
      const l = q % 3 ? 0.9 : 0.82
      main.beam(
        f(Math.sin(a) * l, Math.cos(a) * l, -0.08),
        f(Math.sin(a) * 1, Math.cos(a) * 1, -0.08),
        0.05,
        0.05,
        0x2a2430,
        16,
      )
    }
    const hand = (a, l, w2) =>
      main.rod(
        f(0, 0, -0.1),
        f(Math.sin(a) * l, Math.cos(a) * l, -0.1),
        w2,
        0x1d1820,
        16,
        w2 * 0.5,
        5,
      )
    hand((-0.09 * TAU) / 12, 0.55, 0.06)
    hand((-TAU * 5) / 60, 0.86, 0.042)
    void yaw
  }
  const cy = 7.75
  clock((x, y, z) => at(x, cy + y, z), 0)
  for (const q of [-1, 1]) clock((x, y, z) => at(q * (w / 2 - z), cy + y, w / 2 + x * q), q)
  // The spire.
  const top = h + 5.2
  const corner = q =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ][q % 4]
  for (let q = 0; q < 4; q++) {
    const [a, b] = corner(q)
    const [c, d] = corner(q + 1)
    const e = w / 2 + 0.3
    main.tri(
      at(a * e, h, w / 2 + b * e),
      at(0, top, w / 2),
      at(c * e, h, w / 2 + d * e),
      q % 2 ? 0xdde7f6 : SNOWY,
      5,
      3,
      4,
    )
    main.quad(
      at(a * e, h - 0.1, w / 2 + b * e),
      at(c * e, h - 0.1, w / 2 + d * e),
      at(c * e, h + 0.02, w / 2 + d * e),
      at(a * e, h + 0.02, w / 2 + b * e),
      0x4a3a34,
      19,
    )
  }
  main.rod(at(0, top - 0.1, w / 2), at(0, top + 0.9, w / 2), 0.04, 0xe8b64a, 10, 0.02, 6)
  star(k, at(0, top + 1.15, w / 2), 0.34, 0xffcf6a)
  fair.clock = at(0, cy, 0)
}

/** An eight-pointed star that is lit from inside. */
function star({ n, W }, p, size, colour) {
  const out = n.batch('light', p)
  for (let axis = 0; axis < 2; axis++)
    for (let q = 0; q < 8; q++) {
      const at = (a, r, y) =>
        axis
          ? W.off(p, Math.sin(a) * r, Math.cos(a) * r, y)
          : W.off(p, y, Math.cos(a) * r, Math.sin(a) * r)
      const a = (q * TAU) / 8
      const r = q % 2 ? size * 0.55 : size
      for (const y of [-1, 1])
        for (const b of [-1, 1])
          out.tri(
            at(a, r, 0),
            at(a + (b * TAU) / 16, size * 0.26, 0),
            at(a, 0, y * size * 0.2),
            W.tone(colour, b * y > 0 ? 2.4 : 1.6),
            16,
          )
    }
  n.spark(p, colour, size * 4.6, 0.42)
}

function town(k) {
  const { n, W, m, track } = k
  const end = track.length
  // The left side of the start street and the outside of the bend round the tree.
  const front = [
    [end - 14.6, { paint: 0xefe2c4, timber: true, h: 4.2 }],
    [end - 9.2, { paint: 0xc9664a, h: 5.6 }],
    [end - 4, { paint: 0x86a2c8, h: 4.4, timber: false }],
    [1.4, { paint: 0xf0bf62, h: 5.6, w: 5 }],
    [6.9, { paint: 0x8fae94, timber: true, h: 4.3 }],
    [12, { paint: 0xd98f62, h: 5.4 }],
    [17.2, { paint: 0xefe2c4, h: 4.2 }],
    [22.6, { paint: 0xb7564e, h: 5.6, timber: false }],
    [28.2, { paint: 0x86a2c8, timber: true }],
    [34, { paint: 0xf0bf62, h: 5.5 }],
    [39.8, { paint: 0xd8cfae, timber: true, h: 4.3 }],
  ]
  for (const [s, o] of front) house(k, s, -1, o)
  // The narrow streets behind the forest.
  for (let s = m.town - 9; s < end - 18; s += 5.5) {
    if (Math.abs(s - (m.town + 21.5)) > 4.2) house(k, s, -1, { out: 1.7 })
  }
  for (let s = m.town - 6; s < end - 5; s += 5.7) house(k, s, 1, { out: 1.75 })
  tower(k, m.town + 21.5, -1, 1.9)
  // Lanterns.
  for (let s = m.town - 12; s < end + 44; s += 6.4)
    for (const side of [-1, 1]) lantern(k, s + (side > 0 ? 3.2 : 0), side)
}

function lantern(k, s, side, h = 2.35) {
  const { n, W, fair } = k
  const p = n.edge(s, side, 0.68)
  W.lamp(n, s, side, h)
  n.batch('structure', p).rod(W.up(p, h + 0.45), W.up(p, h + 0.56), 0.19, SNOWY, 5, 0.09, 8)
  fair.pools.push({ s, side, out: 0.55, reach: 3.1, power: 1 })
}

// ---- the market ----

/** A wooden stall with a cloth roof, a row of bulbs and things to buy. */
function stall(k, r, o = {}) {
  const { n, W, roll } = k
  const { at, box, beam, main, lit, detail } = r
  const w = o.w ?? 2.9
  const half = w / 2
  const cloth = o.cloth ?? CLOTH[Math.floor(roll() * CLOTH.length)]
  box(0, 0.42, 0.24, w, 1.05, 0.62, W.tone(PLANK, 0.95), 19)
  for (let q = 0; q < 7; q++)
    box(((q + 0.5) / 7 - 0.5) * w, 0.45, -0.085, 0.05, 0.92, 0.03, 0x7c5836, 19, detail)
  box(0, 0.98, 0.2, w + 0.16, 0.08, 0.86, 0xd9b078, 19)
  box(0, 1.2, 1.72, w, 2.6, 0.09, 0x9b6f44, 19)
  for (const q of [-1, 1]) {
    box(q * (half - 0.05), 1.15, 0, 0.1, 2.5, 0.1, BEAM, 19)
    box(q * half, 0.9, 1.05, 0.07, 1.9, 1.4, 0x9b6f44, 19)
  }
  // Striped roof, snow on top, a scalloped edge towards the road.
  const ridge = 2.95
  const eave = 2.28
  const stripes = 8
  for (let q = 0; q < stripes; q++) {
    const a = (q / stripes - 0.5) * (w + 0.5)
    const b = ((q + 1) / stripes - 0.5) * (w + 0.5)
    const c = q % 2 ? 0xf6ecd8 : cloth
    main.quad(
      at(a, ridge, 0.95),
      at(b, ridge, 0.95),
      at(b, eave, -0.42),
      at(a, eave, -0.42),
      c,
      14,
      0.4,
      1,
    )
    main.quad(
      at(a, ridge, 0.95),
      at(b, ridge, 0.95),
      at(b, eave, 2.05),
      at(a, eave, 2.05),
      c,
      14,
      0.4,
      1,
    )
    main.quad(
      at(a, eave, -0.42),
      at(b, eave, -0.42),
      at(b, eave - 0.2, -0.44),
      at(a, eave - 0.2, -0.44),
      c,
      14,
      0.4,
      0.2,
    )
    main.tri(
      at(a, eave - 0.2, -0.44),
      at(b, eave - 0.2, -0.44),
      at((a + b) / 2, eave - 0.32, -0.44),
      c,
      14,
    )
  }
  // Snow lies on the upper part of the cloth and hangs over the ridge.
  const cap = half + 0.27
  const edge = q => 0.18 + 0.1 * Math.sin(q * 5.1 + r.pos.x) + 0.07 * Math.sin(q * 11.3)
  main.grid(10, 4, (u, v) => {
    const x = (u * 2 - 1) * cap
    const t = Math.abs(v * 2 - 1)
    const y0 = v < 0.5 ? mix(0.95, -0.42, t * (0.66 + edge(u * 3))) : mix(0.95, 2.05, t * 0.9)
    const fall = v < 0.5 ? (0.95 - y0) / 1.37 : (y0 - 0.95) / 1.1
    main.vertex(at(x, mix(ridge, eave, fall) + 0.13 * (1 - t ** 4), y0), SNOWY, 5, x, y0)
  })
  // A lit back wall makes the stall read from far away.
  box(0, 1.5, 1.62, w - 0.3, 0.9, 0.05, W.tone(0xffc27a, 0.85), 16, lit)
  for (const y of [1.18, 1.62]) box(0, y, 1.45, w - 0.2, 0.05, 0.3, 0x7c5836, 19, detail)
  goods(k, r, w, o.what ?? Math.floor(roll() * 4))
  W.wi(
    n,
    at(-half - 0.2, eave - 0.24, -0.47),
    at(half + 0.2, eave - 0.24, -0.47),
    0.1,
    [0xffc163],
    0.24,
  )
  star(k, at(0, ridge + 0.32, 0.9), 0.2, 0xffd27a)
  k.fair.pools.push({ at: at(0, 0, -1.1), r: 2, power: 0.9 })
}

function goods({ n, W, roll }, { at, box, detail, lit }, w, what) {
  const many = n.quality ? 9 : 5
  for (let row = 0; row < 3; row++)
    for (let q = 0; q < many; q++) {
      const x = ((q + 0.5 + (roll() - 0.5) * 0.4) / many - 0.5) * (w - 0.4)
      const [y, z] = [
        [1.03, 0.02 + roll() * 0.3],
        [1.21, 1.42],
        [1.65, 1.42],
      ][row]
      if (what === 0) {
        // Glass baubles.
        const c = [0xd7372f, 0xe8b23c, 0x2f6bc0, 0xdfe6ee, 0x2f8a5b][Math.floor(roll() * 5)]
        const r = 0.055 + roll() * 0.035
        ball(detail, W, at(x, y + r, z), r, c, 10)
      } else if (what === 1) {
        // Honey cakes: brown hearts and houses with white icing.
        box(x, y + 0.09, z, 0.15, 0.17, 0.05, 0x8a4b22, 16, detail)
        box(x, y + 0.09, z - 0.03, 0.09, 0.02, 0.01, 0xfff4e6, 16, detail)
        box(x, y + 0.13, z - 0.03, 0.09, 0.02, 0.01, 0xfff4e6, 16, detail)
      } else if (what === 2) {
        // Mugs and a kettle.
        const c = [0xc4372f, 0xf3ead6, 0x2f6b4f][q % 3]
        detail.rod(at(x, y, z), at(x, y + 0.13, z), 0.05, c, 16, 0.055, 8)
      } else {
        // Knitted hats and mittens in heaps.
        const c = [0xd7372f, 0x2d5fa8, 0xf3ead6, 0x2f8a5b, 0xe8a23c][Math.floor(roll() * 5)]
        ball(detail, W, at(x, y + 0.05, z), 0.085, c, 14)
        ball(detail, W, at(x, y + 0.15, z), 0.03, 0xffffff, 14)
      }
    }
}

/** A small ball of eight sides: enough for things on a shelf. */
function ball(out, W, p, r, colour, kind = 16, sides = 8, rows = 5) {
  out.grid(sides, rows, (u, v) => {
    const a = u * TAU
    const b = v * Math.PI
    out.vertex(
      W.off(p, Math.sin(a) * Math.sin(b) * r, Math.cos(b) * r, Math.cos(a) * Math.sin(b) * r),
      W.tone(colour, 0.75 + 0.35 * Math.cos(b)),
      kind,
      u,
      v,
    )
  })
}

/** The tools of the game for a thing that stands free on the island, facing `yaw`. */
function free({ n, W }, x, north, yaw, up = 0) {
  const p = W.vec(x, n.height(x, -north) + up, -north)
  p.yaw = yaw
  const main = n.batch('structure', p)
  const detail = n.batch('detail', p)
  const lit = n.batch('light', p)
  // Away from the viewer is +y in the same sense as for things beside the road.
  const at = (g, m, y = 0) => W.turn(p, y, m, g, yaw)
  return {
    at,
    box: (g, m, y, a, b, c, colour, kind = 16, out = main) =>
      out.box(at(g, m, y), c, b, a, yaw, colour, kind),
    beam: (a, b, c, d, e, f, w, h, colour, kind = 16, out = main) =>
      out.beam(at(a, b, c), at(d, e, f), w, h, colour, kind),
    rod: (a, b, c, d, e, f, r, colour, kind = 16, out = main) =>
      out.rod(at(a, b, c), at(d, e, f), r, colour, kind),
    main,
    lit,
    detail,
    pos: p,
  }
}

function stalls(k) {
  const { n, W, track, m } = k
  const end = track.length
  // Along the start street, on the side of the square.
  for (const [s, what, cloth] of [
    [end - 12, 1, 0],
    [end - 7.4, 0, 1],
    [end - 2.8, 2, 2],
    [3.4, 3, 0],
    [8, 0, 3],
    [12.6, 1, 1],
  ]) {
    const r = W.ls(n, s, 1, 1.25, 3, 1.9, 0.3)
    if (r) stall(k, r, { what, cloth: CLOTH[cloth] })
  }
  // A ring of stalls round the tree. They look outwards, to the road.
  for (let q = 0; q < 7; q++) {
    const a = -1.95 + q * 0.56
    const x = TREE.x + Math.sin(a) * 4.7
    const north = TREE.north + Math.cos(a) * 4.7
    const p = W.vec(x, 0, -north)
    if (!n.clear(p, 1.5)) continue
    // The normal of the counter points along the angle.
    stall(k, free(k, x, north, a + Math.PI / 2), { what: q % 4, cloth: CLOTH[q % 4], w: 2.6 })
  }
  void m
}

// ---- the big tree ----

/** Rings of branches with needles, snow on top, glass balls and a star. */
function bigTree(k) {
  const { n, W, roll, fair } = k
  const base = place(k, TREE.x, TREE.north, -0.1)
  const h = TREE.height
  const trunk = n.batch('structure', base)
  trunk.rod(base, W.up(base, h * 0.92), 0.27, 0x7a5236, 11, 0.05, 9)
  trunk.rod(W.up(base, -0.1), W.up(base, 0.55), 1.05, 0x9b6f44, 19, 1.2, 12)
  trunk.rod(W.up(base, 0.5), W.up(base, 0.62), 1.22, SNOWY, 5, 0.9, 12)
  firTree(k, base, h, {
    rows: n.quality ? 23 : 14,
    wide: 0.33,
    low: 0.95,
    per: n.quality ? 5.2 : 3.6,
  })
  star(k, W.up(base, h + 0.38), 0.62, 0xffcf66)
  const count = n.quality ? 120 : 60
  for (let q = 0; q < count; q++) {
    const t = (q + 0.5) / count
    const y = mix(1.35, h * 0.93, t ** 0.92)
    const r = firWidth(y / h, 0.33) * h * (0.93 + roll() * 0.1)
    const a = q * 2.39996
    fair.balls.push({
      p: W.off(base, Math.sin(a) * r, y - 0.12, Math.cos(a) * r),
      r: mix(0.17, 0.085, t) * (0.8 + roll() * 0.4),
      colour: [0xc8241f, 0xe0a030, 0xd9e2ec, 0xc8241f, 0x2458b0][q % 5],
    })
  }
  // One string of bulbs winds up to the star.
  const bulbs = n.quality ? 300 : 150
  for (let q = 0; q < bulbs; q++) {
    const t = q / bulbs
    const y = mix(1.05, h * 0.96, t)
    const r = firWidth(y / h, 0.33) * h * 1.02
    const a = t * TAU * 10.5 * (1 - t * 0.12)
    fair.bulbs.push({
      p: W.off(base, Math.sin(a) * r, y - 0.05 + 0.05 * Math.sin(q * 1.7), Math.cos(a) * r),
      colour: 0xffc46a,
      size: 0.034,
      beat: roll(),
    })
  }
  fair.tree = W.up(base, h)
  fair.pools.push({ at: W.up(base, 0.1), r: 5.4, power: 0.75 })
}

const firWidth = (t, wide) => wide * Math.pow(clamp(1 - t), 0.86) + 0.012

function firTree({ n, W, roll }, base, h, { rows, wide, low, per, snow = 1 }) {
  const out = n.batch('fir', base)
  for (let row = 0; row < rows; row++) {
    const t = row / rows
    const y = mix(low, h * 0.985, Math.pow(t, 0.9))
    const r = firWidth(y / h, wide) * h
    const count = Math.max(4, Math.round(4 + r * per))
    const spin = roll() * TAU
    for (let q = 0; q < count; q++) {
      const a = spin + ((q + (roll() - 0.5) * 0.5) / count) * TAU
      const long = r * (0.86 + roll() * 0.26) + 0.1
      frond(
        out,
        W,
        W.up(base, y),
        a,
        long,
        long * (0.5 + roll() * 0.14) + 0.12,
        0.2 + roll() * 0.16,
        roll,
        snow,
      )
    }
  }
}

/** One branch: two leaves of needles in the shape of a roof, bent down at the tip. */
function frond(out, W, root, a, long, wide, sag, roll, snow) {
  const sin = Math.sin(a)
  const cos = Math.cos(a)
  const at = (r, side, y) => W.off(root, sin * r + cos * side, y, cos * r - sin * side)
  const dark = 0.72 + roll() * 0.4
  const u0 = roll() < snow * 0.8 ? 0 : 0.5
  for (const side of [-1, 1]) {
    const first = out.tile.length
    for (let q = 0; q <= 2; q++) {
      const v = q / 2
      const r = long * v
      const y = 0.08 * long * v - sag * long * v * v * 1.7
      const shade = mix(0.42, 1, v) * dark
      const c = W.tone(0xffffff, shade)
      out.vertex(at(r, 0, y + 0.02), c, 16, u0 + 0.25, 1 - v)
      out.vertex(at(r, (side * wide) / 2, y - 0.2 * wide), c, 16, u0 + 0.25 + side * 0.235, 1 - v)
    }
    for (let q = 0; q < 2; q++) {
      const f = first + q * 2
      out.face(f, f + 1, f + 3, f + 2)
    }
  }
}

// ---- lake, hill and woods ----

function lake(k) {
  const { n, W, m, roll, track } = k
  // Fir twigs in the snow mark the road over the ice, as on real winter roads.
  for (let s = m.lake + 4; s < m.shore + 3; s += 3.1)
    for (const side of [-1, 1]) {
      const p = n.edge(s, side, 0.34 + roll() * 0.12, 0.02)
      const h = 0.62 + roll() * 0.3
      n.batch('detail', p).rod(p, W.up(p, h), 0.014, 0x6b4a32, 11, 0.008, 5)
      firTree(k, W.up(p, 0.08), h, { rows: 4, wide: 0.3, low: 0.1, per: 5, snow: 0.6 })
    }
  for (let s = m.lake + 7, q = 0; s < m.shore - 2; s += 3.1, q++) candle(k, s, q % 2 ? 1 : -1)
  gate(k, m.lake - 3.4)
  rink(k, 70, 41, 5)
  // Huts of fishermen with a light inside, and a jetty.
  for (const [x, north, yaw, paint] of [
    [61, 28, 0.5, 0xb3483a],
    [61.5, 35.5, -0.2, 0x3f6d8e],
    [44, 53, 2.4, 0xd29a3e],
  ])
    hut(k, x, north, yaw, paint)
  statue(k, 79.5, 35, -0.9)
  jetty(k, 60, 13.5)
  void track
}

/** A candle in a small tower of ice blocks. */
function candle(k, s, side) {
  const { n, W, roll, fair } = k
  const p = n.edge(s, side, 0.62, -0.04)
  const glass = n.batch('ice', p)
  for (let y = 0; y < 3; y++)
    for (let q = 0; q < 5; q++) {
      const a = p.yaw + ((q + (y % 2) * 0.5) / 5) * TAU
      const r = 0.17 - y * 0.018
      const at = W.off(p, Math.sin(a) * r, 0.07 + y * 0.135, Math.cos(a) * r)
      glass.box(at, 0.17, 0.125, 0.08, -a, W.tone(0xffffff, 0.7 + roll() * 0.6), 25)
    }
  n.batch('light', p).rod(W.up(p, 0.02), W.up(p, 0.3), 0.05, W.tone(WARM, 2.6), 16, 0.03, 6)
  n.spark(W.up(p, 0.24), 0xffb45c, 0.62, 0.3)
  fair.pools.push({ at: p, r: 1.1, power: 0.75 })
}

/** Clean ice for skaters, with a bank of snow and lamps on wires around it. */
function rink(k, x, north, r) {
  const { n, W, roll, fair } = k
  const c = W.vec(x, LAKE.level, -north)
  if (!n.clear(c, r + 1.2)) return
  // The highest ground under the ice, so that no snow comes through it.
  let level = LAKE.level
  for (let q = 0; q < 24; q++) {
    const a = (q / 24) * TAU
    const far = r * (q % 2 ? 1 : 0.5)
    level = Math.max(level, n.height(c.x + Math.sin(a) * far, c.z + Math.cos(a) * far))
  }
  c.y = level + 0.03
  const ice = n.batch('ice', c)
  ice.grid(28, 4, (u, v) => {
    const a = u * TAU
    const p = W.off(c, Math.sin(a) * v * r, 0, Math.cos(a) * v * r)
    ice.vertex(p, W.tone(0xffffff, 0.8), 6, p.x * 0.17, p.z * 0.17)
  })
  // The bank: what the shovels pushed aside.
  const bank = n.batch('structure', c)
  const rows = [
    [-0.12, 0],
    [0.1, 0.2],
    [0.36, 0.3],
    [0.7, 0.2],
    [1.05, -0.12],
  ]
  const wave = Array.from({ length: 40 }, () => 0.75 + roll() * 0.5)
  bank.grid(40, 4, (u, v) => {
    const a = u * TAU
    const [out, up] = rows[Math.round(v * 4)]
    const p = W.off(c, 0, up * wave[Math.round(u * 40) % 40], 0)
    p.x += Math.sin(a) * (r + out)
    p.z += Math.cos(a) * (r + out)
    bank.vertex(p, SNOWY, 5, a * r, out)
  })
  const poles = 7
  const top = []
  for (let q = 0; q < poles; q++) {
    const a = ((q + 0.3) / poles) * TAU
    const foot = W.off(c, Math.sin(a) * (r + 0.45), -0.3, Math.cos(a) * (r + 0.45))
    const p = W.up(foot, 2.9)
    bank.rod(foot, p, 0.05, 0x6b4a32, 11, 0.038, 7)
    bank.rod(p, W.up(p, 0.08), 0.065, SNOWY, 5, 0.02, 7)
    fair.pools.push({
      at: W.off(c, Math.sin(a) * r * 0.75, 0, Math.cos(a) * r * 0.75),
      r: 2.6,
      power: 0.8,
    })
    top.push(p)
  }
  top.forEach((a, q) => {
    const b = top[(q + 1) % poles]
    fair.wires.push({ a, b, s: q, sag: 0.45, kind: q % 3 })
  })
  const p = W.vec(c.x, c.y, c.z)
  n.rink = { p, r }
}

/** Two towers of ice blocks with light inside and a beam of fir between them. */
function gate(k, s) {
  const { n, W, roll, fair } = k
  const at = W.turn
  const mid = n.track.sample(s)
  for (const side of [-1, 1]) {
    const c = n.edge(s, side, 1.02, -0.1)
    const main = n.batch('structure', c)
    const glass = n.batch('ice', c)
    const lit = n.batch('light', c)
    lit.rod(W.up(c, 0.1), W.up(c, 2.7), 0.34, W.tone(0x9fd4ff, 0.62), 16, 0.3, 8)
    for (let y = 0; y < 8; y++)
      for (let q = 0; q < 8; q++) {
        const a = ((q + (y % 2) * 0.5) / 8) * TAU
        const p = W.off(c, Math.sin(a) * 0.56, 0.18 + y * 0.365, Math.cos(a) * 0.56)
        glass.box(p, 0.4, 0.34, 0.25, -a, W.tone(0xffffff, 0.75 + roll() * 0.6), 25)
      }
    for (let q = 0; q < 6; q++) {
      const a = (q / 6) * TAU
      glass.box(
        W.off(c, Math.sin(a) * 0.55, 3.22, Math.cos(a) * 0.55),
        0.34,
        0.3,
        0.26,
        -a,
        0xf2f9ff,
        6,
      )
    }
    main.rod(W.up(c, 2.98), W.up(c, 3.1), 0.74, SNOWY, 5, 0.6, 10)
    n.spark(W.up(c, 1.6), 0xa9dcff, 1.5, 0.2)
    fair.pools.push({ at: c, r: 2.6, power: 1.1, cool: true })
  }
  const a = n.edge(s, -1, 1.02, 2.62)
  const b = n.edge(s, 1, 1.02, 2.62)
  const arch = t => {
    const p = a.clone().lerp(b, t)
    p.y += 0.86 * Math.sin(t * Math.PI)
    return p
  }
  const parts = 22
  const out = n.batch('detail', mid)
  for (let q = 0; q < parts; q++) {
    out.rod(
      arch(q / parts),
      arch((q + 1) / parts),
      0.15,
      W.tone(0x3d7549, 0.7 + roll() * 0.5),
      13,
      0.15,
      7,
      false,
    )
    const p = arch((q + 0.5) / parts)
    firTree(k, W.up(p, -0.12), 0.42, { rows: 2, wide: 0.7, low: 0.05, per: 7 })
    fair.bulbs.push({
      p: W.off(p, 0, -0.17 + 0.05 * Math.sin(q * 2.1), 0),
      colour: 0xffc46a,
      size: 0.036,
      beat: roll(),
    })
  }
  void at
}

function hut(k, x, north, yaw, paint) {
  const { W, fair, n } = k
  if (!n.clear(W.vec(x, 0, -north), 1.7)) return
  const { at, box, main, rod } = free(k, x, north, yaw)
  const floor = LAKE.level + 0.12 - at(0, 0).y
  const wall = W.tone(paint, 1.1)
  box(0, floor + 0.85, 0.8, 1.9, 1.7, 1.6, wall, 2)
  for (const q of [-0.7, 0.7]) box(q, floor + 0.02, 0.8, 0.12, 0.1, 2.2, 0x6b4a32, 19)
  for (const q of [-1, 1]) {
    main.quad(
      at(0, floor + 2.35, -0.2),
      at(q * 1.15, floor + 1.6, -0.2),
      at(q * 1.15, floor + 1.6, 1.85),
      at(0, floor + 2.35, 1.85),
      SNOWY,
      5,
      1,
      1,
    )
    main.quad(
      at(0, floor + 2.2, -0.2),
      at(q * 1.15, floor + 1.46, -0.2),
      at(q * 1.15, floor + 1.6, -0.2),
      at(0, floor + 2.35, -0.2),
      0xf7f0e0,
      19,
    )
    main.quad(
      at(q * 1.15, floor + 1.46, -0.2),
      at(q * 1.15, floor + 1.46, 1.85),
      at(q * 1.15, floor + 1.6, 1.85),
      at(q * 1.15, floor + 1.6, -0.2),
      SNOWY,
      5,
    )
  }
  for (const y of [0, 1.6])
    main.tri(at(-0.95, floor + 1.7, y), at(0, floor + 2.24, y), at(0.95, floor + 1.7, y), wall, 2)
  const r = free(k, x, north, yaw)
  window(
    k,
    { ...r, box: (g, m, y, ...rest) => r.box(g, m + floor, y, ...rest) },
    -0.42,
    1,
    0.55,
    0.55,
    W.tone(WARM, 1.7),
    2,
  )
  box(0.42, floor + 0.78, -0.02, 0.62, 1.34, 0.06, 0xf0e4cc, 19)
  rod(0.6, floor + 1.7, 1.1, 0.6, floor + 2.7, 1.1, 0.08, IRON, 10)
  fair.smoke.push(at(0.6, floor + 2.8, 1.1))
  fair.pools.push({ at: at(-0.4, floor + 0.02, -0.9), r: 1.6, power: 0.8 })
}

/** A rover cut from ice, twice the size of a real one. */
function statue({ n, W, fair }, x, north, yaw) {
  const p = W.vec(x, LAKE.level, -north)
  if (!n.clear(p, 1.6)) return
  p.yaw = yaw
  const out = n.batch('ice', p)
  const at = (g, m, y) => W.turn(p, g, m, y, yaw)
  const snow = n.batch('structure', p)
  snow.rod(W.up(p, -0.1), W.up(p, 0.42), 1.5, SNOWY, 5, 1.25, 14)
  const c = W.tone(0xffffff, 0.95)
  out.box(at(0, 1.42, 0), 1.02, 0.86, 1.36, yaw, c, 25)
  out.box(at(0, 1.92, 0), 1.08, 0.16, 1.42, yaw, W.tone(0xffffff, 1.2), 25)
  out.rod(at(0, 2, 0.2), at(0, 2.3, 0.2), 0.2, c, 25, 0.17, 10)
  for (const side of [-1, 1])
    for (const z of [-0.5, 0, 0.5])
      out.rod(at(side * 0.5, 0.72, z), at(side * 0.68, 0.72, z), 0.27, c, 25, 0.27, 12)
  out.rod(at(-0.4, 2, -0.4), at(-0.4, 3.1, -0.4), 0.03, c, 25, 0.02, 5)
  n.batch('light', p).box(at(0, 1.42, 0), 0.5, 0.4, 0.8, yaw, W.tone(0x8fc7ff, 0.5), 16)
  n.spark(at(0, 1.5, 0), 0xa9dcff, 2.4, 0.16)
  fair.pools.push({ at: p, r: 3, power: 1, cool: true })
}

function jetty({ n, W, roll }, x, north) {
  const top = LAKE.level + 0.42
  for (let q = 0; q < 17; q++) {
    const p = W.vec(x + (roll() - 0.5) * 0.04, top, -(north + q * 0.42))
    n.batch('structure', p).box(p, 1.5, 0.07, 0.36, 0, W.tone(PLANK, 0.8 + roll() * 0.3), 19)
    n.batch('structure', p).box(W.up(p, 0.06), 1.3 + roll() * 0.2, 0.06, 0.4, 0, SNOWY, 5)
    if (q % 4 === 0)
      for (const side of [-0.7, 0.7]) {
        const c = W.off(p, side, 0, 0)
        n.batch('structure', p).rod(W.up(c, -0.7), W.up(c, 0.55), 0.07, 0x6b4a32, 11, 0.06, 7)
        n.batch('structure', p).rod(W.up(c, 0.55), W.up(c, 0.63), 0.08, SNOWY, 5, 0.03, 7)
      }
  }
}

function hill(k) {
  const { n, W, m, roll } = k
  // Poles show the edge of the climb in deep snow.
  for (let s = m.climb - 4; s < m.landing + 6; s += 4.3)
    for (const side of [-1, 1]) {
      const p = n.edge(s, side, 0.3, -0.05)
      const out = n.batch('detail', p)
      for (let q = 0; q < 5; q++)
        out.rod(
          W.up(p, q * 0.21),
          W.up(p, (q + 1) * 0.21),
          0.028,
          q % 2 ? 0xf4f1ea : 0xc8322b,
          16,
          0.028,
          6,
          q === 4,
        )
    }
  // Inns on the way: one looks down the climb, one stands at the top.
  W.chalet(n, m.top - 3.5, -1, 2.2, 7.4)
  W.chalet(n, m.top + 9, -1, 2.6, 6.2)
  W.chalet(n, m.climb + 5, 1, 2.6, 6)
  for (const s of [m.climb + 2, m.climb + 12, m.top - 10, m.top + 1, m.run + 1, m.landing + 3])
    for (const side of [-1, 1]) lantern(k, s + side * 1.2, side)
  for (let s = m.climb; s < m.wood; s += 2.7)
    for (const side of [-1, 1])
      if (roll() < 0.4) {
        const p = n.edge(s, side, 1.6 + roll() * 2.4)
        if (n.clear(p, 0.9)) {
          p.y = n.height(p.x, p.z) - 0.1
          W.rock(n, p, 0.8 + roll() * 1.5, 0.6 + roll() * 0.9, 0x8d93a3, true)
        }
      }
}

function woods(k) {
  const { n, W, track, roll, m } = k
  // Firs near the road have real branches; far ones are the pictures of the game.
  const end = track.length
  const town = s => s > m.town - 11 || s < m.gate - 2
  let near = 0
  for (let q = 0; q < 900; q++) {
    const s = roll() * end
    const side = roll() < 0.5 ? -1 : 1
    const wood = s > m.landing - 4 && s < m.town - 8
    const climb = s > m.shore + 2 && s < m.landing
    const icy = s > m.lake - 4 && s < m.shore + 2
    const out = (wood ? 0.95 : 1.7) + roll() ** 1.6 * (wood ? 9 : 14)
    if (town(s) && out < 7) continue
    if (!wood && !climb && roll() < 0.45) continue
    const p = n.edge(s, side, out)
    if (icy && shore(p.x, p.z) < 1.2) continue
    if (!n.clear(p, wood ? 0.8 : 1.3) || shore(p.x, p.z) < 0.8) continue
    if (Math.hypot(p.x - SQUARE.x, -p.z - SQUARE.north) < SQUARE.r + 1) continue
    p.y = n.height(p.x, p.z) - 0.06
    if (p.y < n.seaLevel + 0.25) continue
    if (crowd(k, p, wood ? 1.15 : 1.5)) continue
    const h = 2.6 + roll() * 4.4
    const gap = n.nearest(p.x, p.z).distance
    if (gap < 4.2 && near < (n.quality ? 90 : 30)) {
      near++
      const tall = Math.min(h, 1.6 + gap * 1.9)
      n.batch('structure', p).rod(p, W.up(p, tall * 0.9), tall * 0.022, 0x6b4a32, 11, 0.012, 6)
      const wide = Math.min(0.3, (gap - 0.1) / tall)
      firTree(k, p, tall, { rows: n.quality ? 10 : 7, wide, low: tall * 0.09, per: 3.1 })
    } else W.tree(n, p, h + 1.6, 4)
  }
}

/** True when another tree already stands within `room` metres. */
function crowd(k, p, room) {
  k.trees ??= new Map()
  const key = (x, z) => Math.floor(x / 2) * 4096 + Math.floor(z / 2)
  for (let a = -1; a < 2; a++)
    for (let b = -1; b < 2; b++)
      for (const t of k.trees.get(key(p.x + a * 2, p.z + b * 2)) ?? [])
        if (Math.hypot(t.x - p.x, t.z - p.z) < room) return true
  const at = key(p.x, p.z)
  if (!k.trees.has(at)) k.trees.set(at, [])
  k.trees.get(at).push(p)
  return false
}

// ---- wires over the road ----

function wires(k) {
  const { n, W, m, fair, track, roll } = k
  const end = track.length
  const list = [end - 16, end - 9.5, end - 3.4, 5.2, 11.4, 17.8, 25.5, 33, 41]
  for (let s = m.town - 4; s < end - 20; s += 7.2) list.push(s)
  // Four over the ice, close together where the people stand.
  for (const q of [30, 40, 47, 54]) list.push(m.lake + q)
  list.push(m.climb + 8, m.top - 6, m.landing + 5, m.landing + 14)
  /** The end of a wire: a hook on a house or a pole with a snow cap. */
  const hook = (s, side) => {
    const gap = f => Math.abs(((s - f.s + end * 1.5) % end) - end / 2)
    const front = k.fronts.find(f => f.side === side && gap(f) < f.half - 0.25)
    if (front) return n.edge(s, side, front.out - 0.12, Math.min(front.h - 0.2, 3.9 + roll() * 0.5))
    const tall = 3.3 + roll() * 0.4
    const p = n.edge(s, side, 0.8, tall)
    const out = n.batch('structure', p)
    out.rod(W.up(p, -tall - 0.3), W.up(p, 0.08), 0.052, 0x6b4a32, 11, 0.04, 7)
    out.rod(W.up(p, 0.08), W.up(p, 0.16), 0.065, SNOWY, 5, 0.02, 7)
    return p
  }
  list.forEach((s, q) => {
    const a = hook(s, -1)
    const b = hook(s + 0.6 + roll(), 1)
    fair.wires.push({ a, b, s, sag: 0.55 + roll() * 0.25, kind: q % 3 })
  })
}

// ---- the needles of a fir ----

/** Two branches side by side: one under snow, one green. The tip is at row 0. */
function needles(W) {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  const roll = W.dice(4242)
  const line = (a, b, c, d, wide, colour) => {
    pen.strokeStyle = colour
    pen.lineWidth = wide
    pen.beginPath()
    pen.moveTo(a, b)
    pen.lineTo(c, d)
    pen.stroke()
  }
  pen.lineCap = 'round'
  for (let half = 0; half < 2; half++) {
    const x = size * (0.25 + half * 0.5)
    const wide = size * 0.225
    line(x, size, x, 14, 8, '#3d2c1e')
    // Side twigs, long at the root and short at the tip.
    for (let q = 0; q < 24; q++) {
      const t = q / 23
      const y = size - 10 - t * (size - 40)
      const long = wide * (0.98 - 0.76 * t) * (0.8 + roll() * 0.26)
      for (const side of [-1, 1]) {
        const tx = x + side * long
        const ty = y - long * (0.42 + roll() * 0.24)
        line(x, y, tx, ty, 3, '#43321f')
        const many = Math.ceil(long / 1.9)
        const along = Math.atan2(ty - y, tx - x)
        for (let k = 0; k <= many; k++) {
          const u = k / many
          const px = x + (tx - x) * u
          const py = y + (ty - y) * u
          const long2 = (13 + roll() * 8) * (1 - 0.35 * u)
          for (const up of [-1, 1]) {
            const a = along + up * (0.55 + roll() * 0.55)
            // Fresh green at the ends of the twigs, dark near the wood.
            const g = 44 + 46 * u + roll() * 34
            const ink = `rgb(${(g * 0.46) | 0},${g | 0},${(g * 0.66) | 0})`
            line(px, py, px + Math.cos(a) * long2, py + Math.sin(a) * long2, 1.5, ink)
          }
        }
      }
    }
    if (half) continue
    // Snow lies in pads on the twigs and leaves the ends of the needles free.
    for (let q = 0; q < 24; q++) {
      const t = q / 23
      const y = size - 14 - t * (size - 48)
      for (const side of [-1, 1]) {
        const long = wide * (0.8 - 0.62 * t)
        for (let k = 0; k < 9; k++) {
          if (roll() < 0.3) continue
          const u = (k + roll()) / 9
          const r = (5 + roll() * 8) * (1 - 0.45 * u) * (1 - 0.3 * t)
          const v = 214 + roll() * 40
          pen.fillStyle = `rgb(${(v * 0.93) | 0},${(v * 0.97) | 0},${v | 0})`
          pen.beginPath()
          pen.ellipse(
            x + side * long * u,
            y - long * u * 0.5,
            r * 1.5,
            r * 0.72,
            side * -0.45,
            0,
            7,
          )
          pen.fill()
        }
      }
    }
  }
  const { data } = pen.getImageData(0, 0, size, size)
  // Empty texels take the colour of needles, so that no dark rim appears far away.
  for (let q = 0; q < data.length; q += 4)
    if (data[q + 3] < 20) {
      const snowy = (q / 4) % size < size / 2
      data[q] = snowy ? 96 : 34
      data[q + 1] = snowy ? 118 : 72
      data[q + 2] = snowy ? 122 : 48
    }
  const map = new W.Data(new Uint8Array(data.buffer), size, size)
  map.magFilter = 1006
  map.minFilter = 1008
  map.generateMipmaps = true
  map.colorSpace = 'srgb'
  map.anisotropy = 4
  map.needsUpdate = true
  const material = new W.Lambert({ map, vertexColors: true, side: 2, alphaTest: 0.36 })
  material.name = 'Fir needles'
  material.customProgramCacheKey = () => 'fir'
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'outgoingLight+=diffuseColor.rgb*vec3(.10,.09,.09);\n#include <opaque_fragment>',
    )
  }
  return material
}

// ---- the light of lamps and windows ----

/**
 * Lamps and windows light the snow, the road and the walls near them. All of it
 * is one picture from above: red is warm light, blue is cool light, green is
 * the height of the ground.
 */
function lamplight({ n, W, fair }) {
  const box = { x: -46, z: -74, w: 166, h: 142 }
  const wide = n.quality ? 512 : 320
  const high = Math.round((wide * box.h) / box.w)
  const warm = new Float32Array(wide * high)
  const cool = new Float32Array(wide * high)
  const cell = box.w / wide
  for (const pool of fair.pools) {
    const at = pool.at ?? n.edge(pool.s, pool.side, pool.out - 0.8)
    const r = (pool.r ?? pool.reach) * 1.75
    const to = pool.cool ? cool : warm
    const u = (at.x - box.x) / cell
    const v = (at.z - box.z) / cell
    const reach = Math.ceil(r / cell)
    for (let b = -reach; b <= reach; b++)
      for (let a = -reach; a <= reach; a++) {
        const x = Math.round(u) + a
        const y = Math.round(v) + b
        if (x < 0 || y < 0 || x >= wide || y >= high) continue
        const d = (Math.hypot(x - u, y - v) * cell) / r
        if (d < 1) to[y * wide + x] += pool.power * (1 - d * d) ** 2 * (0.35 + 0.65 * (1 - d))
      }
  }
  const data = new Uint8Array(wide * high * 4)
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++) {
      const q = y * wide + x
      // Two bright lamps together do not burn the picture out.
      const soft = v => 255 * (1 - Math.exp(-v * 0.85))
      data[q * 4] = soft(warm[q])
      data[q * 4 + 2] = soft(cool[q])
      data[q * 4 + 3] = 255
      if (warm[q] + cool[q] > 0.002)
        data[q * 4 + 1] =
          clamp(n.height(box.x + (x + 0.5) * cell, box.z + (y + 0.5) * cell) / 10) * 255
    }
  const map = new W.Data(data, wide, high)
  map.magFilter = map.minFilter = 1006
  map.needsUpdate = true
  n.maps.lamps = map
  n.fairLight = W.vec(0, 0, 0)
  const shared = {
    lampMap: { value: map },
    lampBox: { value: { x: box.x, y: box.z, z: 1 / box.w, w: 1 / box.h } },
    burstLight: { value: n.fairLight },
  }
  for (const key of ['structure', 'road', 'groves', 'foliage', 'fir'])
    lit(n.materials[key], key, shared)
}

const LAMPS = `
uniform sampler2D lampMap; uniform vec4 lampBox; uniform vec3 burstLight;
vec3 lampLight(vec3 site, vec3 up){
  vec3 l=texture2D(lampMap,(site.xz-lampBox.xy)*lampBox.zw).rgb;
  float h=max(0.,site.y-l.g*10.);
  float fall=(.58+.42*up.y)/(1.+h*h*.11);
  return (l.r*l.r*vec3(2.9,1.34,.42)+l.b*l.b*vec3(.5,1.15,2.2))*fall+burstLight*(.25+.75*max(0.,up.y));
}`
// Cut ice: pale, with light inside and white scratches.
const CARVED = `
  if (blockKind == 25.) {
    vec3 veins=texture2D(rallyNoise,vMeters*vec2(.23,.31)+vSite.xy*.05).rgb;
    vec3 look=normalize(cameraPosition-vSite);
    vec3 face=normalize(cross(dFdx(vSite),dFdy(vSite))+vec3(1e-7));
    float rim=pow(1.-abs(dot(look,face)),2.2);
    float scratch=smoothstep(.56,.78,veins.r*.6+veins.b*.4);
    blockColor=vec3(.42,.6,.78)+.3*scratch;
    blockRelief=vec3((veins.xy-.5)*.22,.16);
    totalEmissiveRadiance=vColor.rgb*(vec3(.1,.25,.46)*(.55+.75*veins.g)+vec3(.24,.32,.38)*scratch+vec3(.3,.42,.55)*rim);
  }
  diffuseColor.rgb *= blockColor;`

function lit(material, key, shared) {
  if (!material) return
  const before = material.onBeforeCompile
  const name = material.customProgramCacheKey()
  material.customProgramCacheKey = () => name + '-fair'
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, shared)
    if (!shader.vertexShader.includes('vSite')) {
      shader.vertexShader =
        'varying vec3 vSite;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvSite=position;',
        )
      shader.fragmentShader = 'varying vec3 vSite;\n' + shader.fragmentShader
    }
    if (key === 'structure')
      shader.fragmentShader = shader.fragmentShader.replace(
        '  diffuseColor.rgb *= blockColor;',
        CARVED,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', LAMPS + '\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight+=diffuseColor.rgb*lampLight(vSite,transformDirectionByInverseViewMatrix(normal,viewMatrix));
        #include <opaque_fragment>`,
      )
  }
  material.needsUpdate = true
}
