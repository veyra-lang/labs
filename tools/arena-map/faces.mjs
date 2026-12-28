// Remove hidden sky faces and keep the original ordered polygon fans.
// Every face uses the baked brightness of its own grid of light samples.
import assert from 'node:assert/strict'
const projection = (v, axis) => v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2] + axis[3]
// Map-space projection is rounded once, before taking floor and ceiling.
const nearest = Math.fround
const extent = (values, axis) => {
  const projected = values.map(point => projection(point, axis) / 16)
  const start = Math.floor(nearest(Math.min(...projected)))
  const end = Math.ceil(nearest(Math.max(...projected)))
  return { start, n: end - start + 1 }
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
export function surfaces({ bodies, axes, vertices, lighting }) {
  const all = bodies.flatMap(b => b.faces)
  const lit = all.filter(f => f.offset >= 0).map(f => f.offset)
  const positions = [...new Set([...lit, lighting.length])].sort((a, b) => a - b)
  const sizes = new Map(positions.slice(0, -1).map((k, i) => [k, positions[i + 1] - k]))
  const patches = []
  for (const [part, b] of bodies.entries()) {
    for (const f of b.faces) {
      const info = axes[f.axis]
      if (['sky', 'clip', 'origin', 'null'].includes(info.name)) continue
      const polygon = f.points.map(i => vertices[i])
      const u = extent(polygon, info.u),
        v = extent(polygon, info.v)
      const area = u.n * v.n
      assert.ok(area <= 65536 && u.n < 256 && v.n < 256)
      const data = Buffer.alloc(area, 23)
      let measured = false
      if (f.offset >= 0 && f.styles.length) {
        const bytes = sizes.get(f.offset)
        const expected = area * 3 * f.styles.length
        assert.equal(bytes, expected, 'Unexpected number of lighting samples')
        {
          measured = true
          for (let i = 0; i < area; i++) {
            const index = f.offset + 3 * i
            // Convert to one 5-bit channel. The art pass supplies the colour.
            const tone = (lighting[index] * 3 + lighting[index + 1] * 6 + lighting[index + 2]) * 0.1
            data[i] = clamp(Math.round(Math.sqrt(tone / 255) * 31), 0, 31)
          }
        }
      }
      patches.push({
        part,
        plane: f.plane,
        sign: f.sign,
        kind: b.kind,
        offset: f.offset,
        indices: f.points,
        axis: f.axis,
        u,
        v,
        data,
        measured,
        source: info.name,
        bytes: sizes.get(f.offset),
        expected: area * 3 * f.styles.length,
      })
    }
  }
  return patches
}
