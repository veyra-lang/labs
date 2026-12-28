import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/ink/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function press() {
  const { exports: e, arrays: a } = instantiate(module)
  const get = key => e[key].value
  function place(lines) {
    e.strokes.value = lines.length
    for (const [j, line] of lines.entries())
      for (const [i, key] of ['x', 'y', 'u', 'v', 'spot'].entries()) a['pen.' + key][j] = line[i]
    e.plan()
  }
  return { e, a, get, place }
}

function verify({ e, a, get }, name) {
  const n = get('strokes')
  const seen = new Uint8Array(n)
  let distance = 0,
    length = 0,
    ink = 0,
    last = null,
    reversed = 0
  e.path(name === 'route')
  for (const code of a[name].subarray(0, n)) {
    const i = Math.abs(code) - 1
    assert.ok(i >= 0 && i < n)
    assert.equal(seen[i]++, 0)
    assert.ok(a['pen.spot'][i] >= ink)
    ink = a['pen.spot'][i]
    const x = a[code > 0 ? 'pen.x' : 'pen.u'][i],
      y = a[code > 0 ? 'pen.y' : 'pen.v'][i]
    const u = a[code > 0 ? 'pen.u' : 'pen.x'][i],
      v = a[code > 0 ? 'pen.v' : 'pen.y'][i]
    assert.ok(x !== u || y !== v)
    if (last) distance += Math.hypot(x - last[0], y - last[1])
    length += Math.hypot(x - u, y - v)
    if (code < 0) reversed++
    last = [u, v]
  }
  assert.ok(seen.every(x => x === 1))
  assert.ok(Math.abs(distance - get(name === 'initial' ? 'original' : 'travel')) < 0.00001)
  assert.ok(Math.abs(a.elapsed[2 * n] - distance - length) < 0.00001)
  if (name === 'route') assert.equal(get('flipped'), reversed)
  return { length, distance }
}

test('Ink Engine: a benchmark plate saves over 30 percent of pen-up movement without changing a stroke', () => {
  const rig = press(),
    { e, a, get } = rig
  for (let i = 0; i < a.rgba.length; i++) a.rgba[i] = ((i * 67) ^ (i >> 4)) & 255
  e.prepare()
  e.render(5, 0, 0, true)
  assert.equal(get('strokes'), 27642)
  assert.equal(get('clipped'), 0)
  const initial = verify(rig, 'initial')
  const route = verify(rig, 'route')
  const shorter = 100 * (1 - route.distance / initial.distance)
  assert.ok(Math.abs(shorter - get('saving')) < 0.00001)
  assert.ok(shorter > 30)
  assert.ok(Math.abs(initial.length - route.length) < 0.00001)
  assert.ok(Math.abs(get('length') - route.length) < 0.00001)
  const replay = a.route.slice(0, get('strokes'))
  e.plan()
  assert.deepEqual(a.route.subarray(0, get('strokes')), replay)
})

// Exhaustive reference with no dynamic-programming table or spatial bins.
function shortest(lines) {
  let low = Infinity
  function visit(todo, last, cost) {
    if (cost >= low) return
    if (!todo.length) {
      low = cost
      return
    }
    const ink = Math.min(...todo.map(line => line[4]))
    for (const [i, [x, y, u, v, spot]] of todo.entries()) {
      if (spot !== ink) continue
      const rest = todo.filter((_, j) => i !== j)
      for (const [sx, sy, ex, ey] of [
        [x, y, u, v],
        [u, v, x, y],
      ]) {
        const move = last ? Math.hypot(sx - last[0], sy - last[1]) : 0
        visit(rest, [ex, ey], cost + move)
      }
    }
  }
  visit(lines, null, 0)
  return low
}
test('Ink Engine: reversible subset solver agrees with an exhaustive search, including two ink passes', () => {
  const rig = press(),
    { get, place } = rig
  const lines = [
    [6, 7, 12, 8, 2],
    [5, 4, 3, 1, 1],
    [9, 9, 10, 19, 1],
    [39, 13, 44, 2, 2],
    [28, 14, 39, 20, 1],
    [84, 53, 4, 4, 2],
    [15, 11, 30, 30, 1],
  ]
  for (let n = 0; n <= 7; n++) {
    const selection = lines.slice(0, n)
    for (const mono of [true, false]) {
      const group = mono ? selection.map(row => [...row.slice(0, 4), 1]) : selection
      place(group)
      verify(rig, 'route')
      assert.ok(Math.abs(shortest(group) - get('travel')) < 0.00001)
    }
  }
})

test('Ink Engine: scrubbing is by geometric length, including pen lifts and a rewind to the start', () => {
  const { place, e, get } = press()
  place([
    [0, 40, 20, 40, 1],
    [60, 40, 80, 40, 1],
  ])
  e.path(false)
  for (const [t, x, up, index] of [
    [0, 0, 0, 0],
    [0.125, 10, 0, 0],
    [0.25, 20, 1, 1],
    [0.5, 40, 1, 1],
    [0.75, 60, 0, 1],
    [1, 80, 0, 2],
    [0.125, 10, 0, 0],
    [0, 0, 0, 0],
  ]) {
    e.seek(t)
    assert.equal(get('tipX'), x)
    assert.equal(get('tipY'), 40)
    assert.equal(get('lifted'), up)
    assert.equal(get('current'), index)
  }
  place([])
  e.seek(0.3)
  assert.ok(['travel', 'saving', 'tipX', 'tipY', 'current'].every(k => get(k) === 0))
})

test('Ink Engine: a black border pixel cannot produce a zero-length mark at a clipped endpoint', () => {
  const rig = press(),
    { e, a, get } = rig
  a.rgba.fill(255)
  for (let y = 0; y < 600; y++) a.rgba.fill(0, (600 * y + 599) * 4, (600 * y + 600) * 4)
  e.prepare()
  for (const mode of [0, 1, 2]) {
    e.render(3, 10, mode, true)
    verify(rig, 'initial')
    verify(rig, 'route')
    assert.ok(get('travel') <= get('original'))
  }
})

test('Ink Engine: nearest endpoint search covers all four edges, mixed inks and touching lines', () => {
  const rig = press(),
    { e, a, get } = rig
  for (let i = 0; i < a.rgba.length; i += 4) {
    const x = (i / 4) % 600,
      y = Math.floor(i / 2400)
    const bright = (x ^ y) % 47 < 23
    a.rgba[i] = x % 31 < 12 ? 255 : bright ? 250 : 8
    a.rgba[i + 1] = a.rgba[i + 2] = bright ? 245 : 22
    a.rgba[i + 3] = 255
  }
  e.prepare()
  for (const mode of [0, 1, 2])
    for (const pitch of [3, 12]) {
      e.render(pitch, 15, mode, true)
      assert.ok(get('strokes') > 10)
      const initial = verify(rig, 'initial')
      const route = verify(rig, 'route')
      assert.ok(route.distance <= initial.distance)
      assert.ok(Math.abs(route.length - initial.length) < 0.00001)
      for (const t of [0, 0.001, 0.1, 0.975, 1]) {
        e.seek(t)
        for (const k of ['tipX', 'tipY']) assert.ok(get(k) >= 0 && get(k) <= 599)
      }
    }
})
