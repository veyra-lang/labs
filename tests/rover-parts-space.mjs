// Which parts of a rover stand in each other, and what stands in the fire. Counts
// the cubes of 5 mm that two parts of different lines share.
const CELL = 0.005
const at = v => Math.floor(v / CELL) + 256
const key = (x, y, z) => at(x) + at(y) * 1024 + at(z) * 1048576

/** The cubes that the faces of a part go through. */
function cubes(f, part) {
  const out = new Set()
  const point = k => [f.p[k * 3], f.p[k * 3 + 1], f.p[k * 3 + 2]]
  for (let k = part.start; k < part.end; k += 3) {
    const [a, b, c] = [point(f.i[k]), point(f.i[k + 1]), point(f.i[k + 2])]
    const long = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
    const n = Math.max(1, Math.ceil(Math.max(long(a, b), long(b, c), long(a, c)) / 0.0024))
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const [u, v, w] = [i / n, j / n, 1 - i / n - j / n]
        out.add(key(...a.map((x, q) => x * w + b[q] * u + c[q] * v)))
      }
  }
  return out
}
export const plain = name => name.replace(/(-(left|right|\d))+$/, '')

/** Gives a function: a model -> [[the two parts, how many cubes they share]]. */
export function space() {
  const known = new Map()
  const keep = (id, make) => {
    if (!known.has(id)) known.set(id, make())
    return known.get(id)
  }
  return ({ body, lid }) => {
    const list = [body, lid].flatMap(f =>
      f.parts.map(p => {
        const ends = [...f.p.slice(p.first * 3, p.first * 3 + 6), ...f.p.slice(p.last * 3 - 3)]
        const id = [p.name, p.end - p.start, ...ends.slice(0, 9).map(v => v.toFixed(4))].join()
        return { ...p, id, cubes: keep(id, () => cubes(f, p)) }
      }),
    )
    const found = []
    for (const [k, a] of list.entries())
      for (const b of list.slice(k + 1)) {
        if (a.line === b.line) continue
        const n = keep(a.id + '&' + b.id, () => {
          const [few, many] = a.cubes.size < b.cubes.size ? [a, b] : [b, a]
          let sum = 0
          for (const c of few.cubes) if (many.cubes.has(c)) sum++
          return sum
        })
        if (n) found.push([plain(a.name) + ' × ' + plain(b.name), n])
      }
    return found
  }
}

/** Parts right in front of a turbine or of an exhaust pipe. */
export function burnt({ body, lid, nozzles, pipes }) {
  const holes = [
    ...nozzles.map(h => ({ ...h, dx: 0, dy: 0, dz: 1, far: 0.3 })),
    ...pipes.map(h => ({ ...h, far: 0.2 })),
  ]
  const found = new Set()
  for (const f of [body, lid])
    for (const p of f.parts)
      for (let k = p.start; k < p.end; k += 3)
        for (const [u, v] of [
          [1, 0],
          [0, 1],
          [0, 0],
          [0.33, 0.33],
          [0.5, 0],
          [0, 0.5],
          [0.5, 0.5],
        ]) {
          const [x, y, z] = [0, 1, 2].map(
            q =>
              f.p[f.i[k] * 3 + q] * u +
              f.p[f.i[k + 1] * 3 + q] * v +
              f.p[f.i[k + 2] * 3 + q] * (1 - u - v),
          )
          for (const h of holes) {
            if (h.part === p.name) continue
            const d = [x - h.x, y - h.y, z - h.z]
            const along = d[0] * h.dx + d[1] * h.dy + d[2] * h.dz
            if (along < 0.012 || along > h.far) continue
            const off = Math.hypot(d[0] - along * h.dx, d[1] - along * h.dy, d[2] - along * h.dz)
            if (off < h.r * 0.8) found.add(`${plain(h.part)} blows at ${plain(p.name)}`)
          }
        }
  return [...found]
}
