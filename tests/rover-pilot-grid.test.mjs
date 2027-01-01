import test from 'node:test'
import assert from 'node:assert/strict'
import { neighbours } from '../web/rover-pack/course/traffic.mjs'

// Driving decisions depend on order as well as range: the floating point
// sum of lateral steering pushes must stay exactly as it was.
test('pilot candidates reproduce both original scans in index order, including wraparound', () => {
  const length = 330.001
  const n = 201
  const s = Float32Array.from({ length: n }, (_, i) =>
    i % 5 === 0 ? -i / 7 : (i * 4797.7311) % length,
  )
  const grid = neighbours(s, n, length)
  function all(at, speed, index) {
    const count = index ? grid.candidates(at, speed) : n
    const hits = []
    for (let i = 0; i < count; i++) {
      const j = count === n ? i : grid.ids[i]
      const q = s[j] - at
      const d = q - Math.round(q / length) * length
      if ((d >= 0.4 && d <= 4) || (d >= -0.7 && d <= 1.2 + speed * 0.5)) hits.push(j)
    }
    return hits
  }
  for (const speed of [-2, 0, 4, 7, 10, 13, 15, 39]) {
    grid.reset()
    for (const at of [0, 0.0005, length - 0.1, length + 1, -2, ...s])
      assert.deepEqual(all(at, speed, true), all(at, speed, false))
    // A water rescue, a teleport or a snapshot can move a rover across bins.
    s[24] = s[3] + 2
    s[191] = s[60] - 1
  }
  assert.equal(neighbours(s, n, 21), null)
  assert.equal(neighbours(s, 21, length), null)
})
