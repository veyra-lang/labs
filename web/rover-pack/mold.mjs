// Collects sheets of triangles and makes one shape of them.
/** Collects triangles with colour and place in the picture, then welds the normals. */
export class Mold {
  at = []
  uv = []
  tone = []
  index = []
  group = []
  part = 0
  constructor(T) {
    this.T = T
    this.colour = new T.Color()
  }
  vertex(p, u, v, colour, shade = 1) {
    this.at.push(p[0], p[1], p[2])
    this.uv.push(u, v)
    const c = this.colour.set(colour)
    this.tone.push(c.r * shade, c.g * shade, c.b * shade)
    this.group.push(this.part)
    return this.group.length - 1
  }
  /** A sheet of nu by nv fields. `fn(u, v)` returns [point, u, v, colour, shade]. */
  sheet(nu, nv, fn) {
    const first = this.group.length
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        this.vertex(...fn(i / nu, j / nv))
        if (i && j) {
          const a = first + j * (nu + 1) + i
          const b = a - nu - 1
          this.index.push(b - 1, b, a, b - 1, a, a - 1)
        }
      }
  }
  bake() {
    const { T, at, index, group } = this
    const sum = new Map()
    const key = k => [group[k], ...[0, 1, 2].map(q => Math.round(at[k * 3 + q] * 2e3))].join()
    const keys = group.map((_, k) => key(k))
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3]
      const u = [at[b] - at[a], at[b + 1] - at[a + 1], at[b + 2] - at[a + 2]]
      const v = [at[c] - at[a], at[c + 1] - at[a + 1], at[c + 2] - at[a + 2]]
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      for (let q = 0; q < 3; q++) {
        const k = keys[index[t + q]]
        const s = sum.get(k) ?? [0, 0, 0]
        for (let w = 0; w < 3; w++) s[w] += n[w]
        sum.set(k, s)
      }
    }
    const normal = keys.flatMap(k => {
      const n = sum.get(k) ?? [0, 1, 0]
      const l = Math.hypot(...n) || 1
      return n.map(v => v / l)
    })
    const g = new T.Geometry()
    const set = (name, list, size) =>
      g.setAttribute(name, new T.Attribute(new Float32Array(list), size))
    set('position', at, 3)
    set('normal', normal, 3)
    set('uv', this.uv, 2)
    set('color', this.tone, 3)
    g.setIndex(new T.Attribute(new Uint16Array(index), 1))
    return g
  }
}
