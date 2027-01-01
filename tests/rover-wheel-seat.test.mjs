import assert from 'node:assert/strict'
import test from 'node:test'
import { wheel } from '../web/rover-pack/parts/tires.mjs'

const tires = 'road mud rain studs cobble terrain tracks winter slick balloon paddle spikes'.split(
  ' ',
)

test('the inboard brake bowl meets every bead exactly around its whole circumference', () => {
  for (const tire of tires)
    for (const wheels of [null, 0, 1, 2, 3, 4])
      for (const detail of [0, 1, 2, 3]) {
        const { p, i } = wheel(detail, { tire, wheels: wheels ?? 0 }, { rim: wheels !== null })
        const tag = [tire, wheels ?? 'custom', detail].join(' ')
        // The first lathed ring is the inboard bead. The smooth sidewall
        // and brake dish have separate normals at their common seam.
        const r = Math.hypot(p[0], p[2]),
          y = p[1]
        const key = k => [p[k], p[k + 1], p[k + 2]].map(n => Math.round(n * 1e7)).join()
        const bead = new Map()
        let centre = false
        for (let k = 0; k < p.length; k += 3) {
          const d = Math.hypot(p[k], p[k + 2])
          if (d === 0 && p[k + 1] < 0) centre = true
          if (Math.abs(d - r) > 1e-8 || Math.abs(p[k + 1] - y) > 1e-8) continue
          const id = key(k)
          if (!bead.has(id)) bead.set(id, bead.size)
        }
        assert.ok(centre, tag)
        const n = bead.size
        assert.ok(n >= 20, tag + ' has only ' + n + ' segments')
        const order = new Int16Array(p.length / 3).fill(-1)
        for (let k = 0; k < order.length; k++) {
          if (Math.abs(p[3 * k + 1] - y) < 1e-8) order[k] = bead.get(key(k * 3)) ?? -1
        }
        const f = new Uint8Array(n),
          b = new Uint8Array(n)
        for (let k = 0; k < i.length; k += 3)
          for (let j = 0; j < 3; j++) {
            const a = order[i[k + j]],
              z = order[i[k + ((j + 1) % 3)]]
            if (a < 0 || z < 0) continue
            if ((a + 1) % n === z) f[a]++
            if ((z + 1) % n === a) b[z]++
          }
        assert.ok(
          f.every(k => k === 1) && b.every(k => k === 1),
          tag + ' contains a crack or duplicate face',
        )
      }
})

test('a distant slick keeps both curved sidewall stripes', () => {
  const { p, c } = wheel(0, { tire: 'slick', wheels: 1 })
  const angles = new Set()
  for (let k = 0; k < p.length; k += 3) {
    if (c[k] > 0.7 && c[k + 1] > 0.35 && c[k + 2] < 0.08) {
      angles.add(Math.round(Math.atan2(p[k], p[k + 2]) * 1e6))
    }
  }
  assert.ok(angles.size >= 18)
})
