// Rock with layers. A steep bank of the island was a stretched lawn, and a big
// rock was a grey cone. Now both are built from layers that stand out more or
// less, with ledges between them, dark joints and a dark wet foot.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = (a, b, v) => ((v = clamp((v - a) / (b - a))), v * v * (3 - 2 * v))
const mix = (a, b, t) => a + (b - a) * t
/** A number from 0 to 1 that is always the same for the same place. */
export const dice = (a, b = 0) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453
  return v - Math.floor(v)
}
const ROCK = 24
const STONE = 12

/** Colours of the layers and of the ledges between them: one line for each island. */
const LAYERS = [
  { rock: [0xa39b8e, 0x8b8478, 0xb3aa9a, 0x7d776c], ledge: 0x8c9660, soft: 13 },
  { rock: [0xe2c39a, 0xd2a97f, 0xeed8b4, 0xc79a70], ledge: 0xecd9b4, soft: 3 },
  { rock: [0x86836f, 0x716f60, 0x979079, 0x66655a], ledge: 0x7c8c4c, soft: 13 },
]
const RED = { rock: [0xc8714a, 0xb35c3b, 0xdc946a, 0xa04e35, 0xe2b18a], ledge: 0xd9a57c, soft: 12 }
const look = track => (track.theme === 'cliff' && track.region === 1 ? RED : LAYERS[track.region])

/** How far a layer stands out, 0 to 1, and its colour. */
const layer = (kind, j) => ({
  out: dice(j, 3),
  colour: kind.rock[Math.floor(dice(j, 9) * kind.rock.length)],
})

/**
 * Cut the part with v between lo and hi out of a triangle. A point is a list of
 * numbers and v is the first one. Returns the points in order.
 */
export function slice(triangle, lo, hi) {
  const cut = (points, at, sign) => {
    const out = []
    points.forEach((p, k) => {
      const q = points[(k + 1) % points.length]
      const [a, b] = [(p[0] - at) * sign, (q[0] - at) * sign]
      if (a >= 0) out.push(p)
      if (a >= 0 !== b >= 0) {
        const t = a / (a - b)
        const c = p.map((x, i) => mix(x, q[i], t))
        c[0] = at
        out.push(c)
      }
    })
    return out
  }
  const above = cut(triangle, lo, 1)
  return above.length ? cut(above, hi, -1) : above
}

/** Layers of rock over every steep bank of the island. Returns the number of parts. */
export function cliffs(W, n) {
  const { track, quality } = n
  const kind = look(track)
  if (!kind || !n.land || n.style.snow) return 0
  const P = n.land.geometry.attributes.position.array
  const total = P.length / 3
  let cols = 1
  while (cols < total && P[cols * 3 + 2] === P[2]) cols++
  const rows = Math.floor(total / cols)
  if (rows < 3 || cols < 3) return 0
  const X = i => P[i * 3]
  const Y = i => P[i * 3 + 1]
  const Z = i => P[i * 3 + 2]
  const dx = X(1) - X(0)
  const dz = Z(cols) - Z(0)
  const thick = [0.72, 0.5, 0.4][quality]
  const nodes = new Map()
  // [layer number, x, y, z, way out x, way out z, how steep, height over the foot]
  const node = i => {
    let v = nodes.get(i)
    if (v) return v
    const c = i % cols
    const r = Math.floor(i / cols)
    const gx =
      (Y(i + (c < cols - 1 ? 1 : 0)) - Y(i - (c ? 1 : 0))) / (dx * (c && c < cols - 1 ? 2 : 1))
    const gz =
      (Y(i + (r < rows - 1 ? cols : 0)) - Y(i - (r ? cols : 0))) /
      (dz * (r && r < rows - 1 ? 2 : 1))
    const long = Math.hypot(gx, gz) || 1
    let low = Y(i)
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++) {
        const [q, w] = [r + a, c + b]
        if (q >= 0 && q < rows && w >= 0 && w < cols) low = Math.min(low, Y(q * cols + w))
      }
    const [x, y, z] = [X(i), Y(i), Z(i)]
    const free = clamp((n.nearest(x, z).distance - 0.45) / 0.7)
    const wave = 0.3 * Math.sin(x * 0.31 + z * 0.2) + 0.12 * Math.sin(x * 0.9 - z * 0.7)
    const steep = smooth(0.55, 1.15, long) * free
    v = [(y + wave) / thick, x, y, z, -gx / long, -gz / long, steep, y - low]
    nodes.set(i, v)
    return v
  }
  let made = 0
  const sea = n.seaLevel
  /** A point of the triangle, moved out as far as its layer stands out. */
  const push = (p, j, foot) => {
    const block = 0.5 + 0.5 * Math.sin(p[1] * 2.1 + p[3] * 1.7 + j * 2.4)
    const out = mix(-0.14, 0.07 + 0.3 * layer(kind, j).out + 0.12 * block - foot, p[6])
    return W.vec(p[1] + p[4] * out, p[2], p[3] + p[5] * out)
  }
  /** Dark at the foot of a wall and close to the sea, light where the sun comes. */
  const light = (p, j) => {
    const wet = smooth(0.75, 0.05, Math.min(p[7], p[2] - sea))
    const joint = Math.sin(p[1] * 5.3 + p[3] * 4.1 + j * 1.9) > 0.86 ? 0.62 : 1
    return (0.8 + 0.3 * dice(Math.round(p[1] * 3), Math.round(p[3] * 3))) * (1 - 0.52 * wet) * joint
  }
  const wall = triangle => {
    const steepest = Math.max(...triangle.map(p => p[6]))
    if (steepest < 0.06) return
    const top = Math.max(...triangle.map(p => p[0]))
    const low = Math.min(...triangle.map(p => p[0]))
    if (Math.max(...triangle.map(p => p[2])) < sea - 0.4) return
    const out = n.batch('structure', W.vec(triangle[0][1], 0, triangle[0][3]))
    for (let j = Math.floor(low); j <= Math.floor(top); j++) {
      const part = slice(triangle, j, j + 1)
      if (part.length < 3) continue
      const { colour } = layer(kind, j)
      const first = part.map(p => {
        const f = p[0] - j
        const foot = f < 0.02 ? 0.07 : 0
        const along = p[1] * p[5] - p[3] * p[4]
        const tone = W.tone(colour, light(p, j) * (foot ? 0.7 : 1.06))
        return out.vertex(push(p, j, foot), tone, ROCK, along * 0.3, p[2] * 0.34)
      })
      for (let k = 1; k + 1 < first.length; k++) out.face(first[0], first[k], first[k + 1])
      made++
      // The ledge between this layer and the next one.
      const edge = part.filter(p => p[0] >= j + 1 - 1e-6)
      if (edge.length !== 2) continue
      const [a, b] = edge
      const up = layer(kind, j).out > layer(kind, j + 1).out
      out.quad(
        push(a, j, 0),
        push(b, j, 0),
        push(b, j + 1, 0.07),
        push(a, j + 1, 0.07),
        W.tone(up ? kind.ledge : colour, up ? 0.62 + 0.4 * light(a, j) : 0.38),
        up ? kind.soft : ROCK,
        0.4,
        0.2,
      )
    }
  }
  for (let r = 0; r + 1 < rows; r++)
    for (let c = 0; c + 1 < cols; c++) {
      const i = r * cols + c
      const q = [i, i + 1, i + cols + 1, i + cols]
      const high = Math.max(Y(q[0]), Y(q[1]), Y(q[2]), Y(q[3]))
      if (high - Math.min(Y(q[0]), Y(q[1]), Y(q[2]), Y(q[3])) < dx * 0.6 || high < sea) continue
      const [a, b, d, e] = q.map(node)
      wall([a, b, d])
      wall([d, e, a])
    }
  return made
}

/** A big rock of layers. `wide` and `high` in metres; p is the middle of its foot. */
export function boulder(W, n, p, wide, high, seed = 0) {
  const kind = look(n.track) ?? LAYERS[0]
  const out = n.batch('structure', p)
  const sides = [8, 11, 14][n.quality]
  const many = clamp(Math.round(high / [0.7, 0.5, 0.42][n.quality]), 2, 8)
  const turn = dice(p.x, p.z) * 6.283
  const at = [dice(p.z, seed + 1), dice(p.x, seed + 2), dice(p.x + p.z, seed + 3)]
  const crack = [Math.floor(at[0] * sides), Math.floor(at[1] * sides)]
  const lean = 0.16 * (at[2] - 0.5)
  /** The outline: long and uneven, the same for all layers of one rock. */
  const reach = k => {
    const a = (k / sides) * 6.283
    const r =
      0.5 +
      0.09 * Math.sin(a * 2 + at[0] * 6) +
      0.06 * Math.sin(a * 3 + at[1] * 6) +
      0.05 * (dice(k % sides, at[2] * 9) - 0.5)
    return r * (crack.includes(k % sides) ? 0.87 : 1)
  }
  // Every layer has its own small shift at every corner, so it is no cylinder.
  const ring = (j, far, own) => k => {
    const a = (k / sides) * 6.283 + turn
    const r = reach(k) * wide * far * (0.92 + 0.16 * dice((k % sides) + own * 17, at[1] * 9))
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r * 0.82
    const y = -0.3 + step(j) * (high + 0.3) + (x * lean + z * lean * 0.6) * (j ? 1 : 0)
    return W.off(p, x, y, z)
  }
  const step = j => (j <= 0 ? 0 : j >= many ? 1 : (j + 0.5 * (dice(j, at[2] * 30) - 0.5)) / many)
  const profile = t => 1 - 0.3 * t - 0.42 * t ** 4
  const far = j => profile(step(j)) * (0.95 + 0.1 * dice(j, at[0] * 40))
  const near = p.y - n.seaLevel < 0.8 ? 0.45 : 0.7
  for (let j = 0; j < many; j++) {
    const [r0, r1] = [far(j), (far(j) * profile(step(j + 0.8))) / profile(step(j))]
    const next = j + 1 < many ? far(j + 1) : 0
    const [low, top, inner] = [ring(j, r0, j), ring(j + 1, r1, j), ring(j + 1, next, j + 1)]
    const { colour } = layer(kind, j + Math.floor(at[0] * 20))
    for (let k = 0; k < sides; k++) {
      const joint = crack.includes(k) || crack.includes((k + 1) % sides) ? 0.72 : 1
      const tone = W.tone(colour, (j ? 0.84 + 0.26 * dice(k, j + at[1]) : near) * joint)
      const u = (k / sides) * wide * 0.9
      out.quad(low(k + 1), low(k), top(k), top(k + 1), tone, ROCK, wide * 0.09, 0.15, u, j * 0.15)
      if (next) {
        const up = next < r1
        const ledge = W.tone(up ? kind.ledge : colour, up ? 0.92 : 0.42)
        out.quad(top(k + 1), top(k), inner(k), inner(k + 1), ledge, up ? kind.soft : ROCK, 0.3, 0.2)
      } else {
        const tip = W.off(p, 0, high + 0.08 * wide * 0.3, 0)
        out.tri(top(k + 1), top(k), tip, W.tone(kind.ledge, 0.86 + 0.14 * dice(k, 5)), kind.soft)
      }
    }
  }
}
