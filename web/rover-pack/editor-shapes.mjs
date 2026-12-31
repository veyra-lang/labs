// Shapes to begin with. A shape is a closed stroke, as if somebody had drawn it well.
const ring = (n, fn) => Array.from({ length: n }, (_, k) => fn((k / n) * 2 * Math.PI))
const at = (x, z) => ({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 })
const { sin, cos } = Math

/** Corners of a shape, cut round. */
function corners(list, cut = 0.3) {
  const out = []
  for (let k = 0; k < list.length; k++) {
    const [px, pz] = list.at(k - 1)
    const [x, z] = list[k]
    const [nx, nz] = list[(k + 1) % list.length]
    const go = (a, b, t) => a + (b - a) * t
    for (const t of [0.5, 0.35, 0.2])
      out.push(at(go(x, px, Math.max(t, cut * 0.6)), go(z, pz, Math.max(t, cut * 0.6))))
    for (const t of [0.2, 0.35])
      out.push(at(go(x, nx, Math.max(t, cut * 0.6)), go(z, nz, Math.max(t, cut * 0.6))))
  }
  return out.filter((p, k) => k === 0 || Math.hypot(p.x - out[k - 1].x, p.z - out[k - 1].z) > 0.5)
}

export const SHAPES = [
  { name: 'Oval', line: ring(60, a => at(34 * cos(a), 18 * sin(a))) },
  {
    name: 'Kidney',
    line: corners([
      [-36, 8],
      [-30, -20],
      [30, -20],
      [36, 8],
      [22, 22],
      [0, 4],
      [-22, 22],
    ]),
  },
  { name: 'Eight', line: ring(90, a => at(36 * sin(a), 19 * sin(2 * a))) },
  {
    name: 'Horseshoe',
    line: corners([
      [-34, 24],
      [-34, -24],
      [34, -24],
      [34, 24],
      [14, 24],
      [14, -4],
      [-14, -4],
      [-14, 24],
    ]),
  },
  {
    name: 'Clover',
    line: ring(120, a => {
      const r = 23 + 8 * cos(3 * a)
      return at(r * cos(a) * 1.15, r * sin(a) * 1.05)
    }),
  },
  {
    name: 'Snake',
    line: [
      ...Array.from({ length: 25 }, (_, k) =>
        at(-36 + 3 * k, -10 + 6 * cos((k * 3 * Math.PI) / 18)),
      ),
      ...corners([
        [44, -4],
        [44, 19],
        [-44, 19],
        [-44, -4],
      ]).slice(1, -1),
    ],
  },
]
