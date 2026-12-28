import test from 'node:test'
import assert from 'node:assert/strict'
import { load, compile, densityVolume, LiveModule, Timeline } from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync as read, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
const declaration = (size = '23,18,19', side = 8) =>
  'volume Coast[' + size + '] chunk ' + side + ' { air, clay, moss }'
const grid = (...args) => densityVolume(load(declaration(...args)), 'Coast')
function triangles(mesh, fn) {
  const { indices, positions, vertices, normals, materials } = mesh
  assert.equal(positions.length, vertices * 3)
  assert.equal(indices.length, mesh.triangles * 3)
  assert.equal(materials.length, vertices)
  for (let i = 0; i < vertices; i++) {
    assert.ok(materials[i] > 0 && materials[i] < 3)
    assert.ok(Math.abs(1 - Math.hypot(...normals.subarray(i * 3, i * 3 + 3))) < 1e-5)
  }
  for (const id of indices) assert.ok(id >= 0 && id < vertices)
  const p = k => Array.from(positions.subarray(3 * k, 3 * k + 3))
  for (let i = 0; i < indices.length; i += 3)
    fn(p(indices[i]), p(indices[i + 1]), p(indices[i + 2]))
}
function normal(a, b, c) {
  const u = b.map((x, i) => x - a[i]),
    v = c.map((x, i) => x - a[i])
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
}
const dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0)
function checkClosed(v, style, center) {
  const edges = new Map()
  const corners = new Map()
  let faces = 0
  for (let i = 0; i < v.spec.chunks; i++) {
    const chunk = v.mesh(i, style)
    for (let k = 0; k < chunk.vertices; k++) {
      const tag = chunk.positions.slice(k * 3, k * 3 + 3).join('/')
      const normal = chunk.normals.slice(k * 3, k * 3 + 3).join('/') + '#' + chunk.materials[k]
      if (corners.has(tag)) assert.equal(corners.get(tag), normal, 'shading at shared corner')
      corners.set(tag, normal)
    }
    triangles(chunk, (a, b, c) => {
      const n = normal(a, b, c)
      assert.ok(Math.hypot(...n) > 1e-10, 'nonzero face area')
      if (center)
        assert.ok(
          dot(
            n,
            a.map((x, i) => x - center[i]),
          ) > 0,
          'outward winding',
        )
      for (const [from, to] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const edge = from.join('/') + '>' + to.join('/')
        edges.set(edge, (edges.get(edge) ?? 0) + 1)
      }
      faces++
    })
  }
  assert.ok(faces > 0)
  for (const [edge, count] of edges) {
    assert.equal(count, 1, 'duplicate edge ' + edge)
    assert.equal(edges.get(edge.split('>').reverse().join('>')), 1, 'seam ' + edge)
  }
  assert.deepEqual(v.dirtyChunks(), [])
  return faces
}
test('exterior boundary caps, vertex positions and winding close a single occupied cell', () => {
  const g = grid('1,1,1', 4)
  assert.ok(g.set(0, 0, 0, 1))
  assert.equal(checkClosed(g, 0, [0, 0, 0]), 12)
  assert.equal(g.mesh(0, 0).vertices, 8)
  assert.equal(g.solid, 1)
  assert.equal(
    g.mesh(0, 0, true).positions.every(n => Math.abs(n) === 0.5),
    true,
  )
  assert.equal(g.set(0, 0, 0, 1), false)
  assert.deepEqual(g.dirtyChunks(), [])
  g.clear()
  assert.equal(g.solid, 0)
  assert.equal(g.mesh(0).triangles, 0)
})
test('overlapping chunks share vertices, normals, material IDs and orientation on all axes', () => {
  const g = grid()
  const center = [10, 8, 9]
  g.ball(...center, 7.15, 1)
  g.paint(...center, 7.3, 2)
  const copy = g.mesh(0, 2, true)
  const held = copy.positions.slice()
  const counts = []
  for (const spacing of [1, 2, 4, 8]) {
    assert.equal(g.detail(spacing), true)
    if (spacing > 1) assert.equal(g.dirtyChunks().length, g.spec.chunks)
    const sizes = [0, 1, 2].map(style => checkClosed(g, style, style === 2 ? center : undefined))
    assert.equal(new Set(sizes).size, 1)
    counts.push(sizes[0])
  }
  assert.ok(counts.every((n, i) => i === 0 || n < counts[i - 1]))
  assert.deepEqual(copy.positions, held)
  assert.equal(g.detail(3), false)
  assert.equal(g.spacing, 8)
  assert.throws(() => g.mesh(-1), /chunk/)
  assert.throws(() => g.mesh(1, 3), /style/)
})
test('a corner invalidates eight neighbours, an interior change only one, empty edits none', () => {
  const g = grid('21,21,21')
  assert.ok(g.set(8, 8, 8, 1, 2))
  assert.deepEqual(g.dirtyChunks(), [0, 1, 3, 4, 9, 10, 12, 13])
  assert.equal(checkClosed(g, 2, [8, 8, 8]), 12)
  assert.ok(g.set(12, 12, 12, 0.7, 1))
  assert.deepEqual(g.dirtyChunks(), [13])
  g.mesh(13)
  assert.equal(g.carve(-6, 1, 1, 1), 0)
  assert.equal(g.set(2, 2, 2, NaN), false)
  assert.equal(g.set(1, 1, 1, 0.6, 0), false)
  assert.equal(g.set(1, 1, 1, -1, 0), false)
  assert.deepEqual(g.dirtyChunks(), [])
  assert.equal(g.get(12, 12, 12), Math.fround(0.7))
  assert.equal(g.material(8, 8, 8), 2)
  assert.equal(g.sample(8.5, 8, 8), 0.5)
})
test('a tunnel opens a continuous arch and a matching stroke closes the ray again', () => {
  const g = grid()
  g.ball(10, 8, 9, 7)
  assert.ok(g.ray(10, 8, 18, 0, 0, -1, 20))
  assert.ok(Math.abs(g.hit.z - 16) < 0.001)
  assert.ok(g.tunnel(10, 8, 0, 10, 8, 18, 2) > 0)
  assert.equal(g.ray(10, 8, 18, 0, 0, -1, 20), false)
  assert.equal(g.hit, null)
  checkClosed(g, 2)
  assert.ok(g.stroke(10, 8, 0, 10, 8, 18, 2, 2) > 0)
  assert.equal(g.material(10, 8, 9), 2)
  assert.equal(g.ray(10, 8, 9, 0, 0, 0, 20), false)
  assert.ok(g.ray(10, 8, 9, 0, 1, 0, 20))
  assert.ok(g.hit.distance > 6)
})
test('mesh counts and per-chunk indices agree with exposed block sides on irregular extents', () => {
  const g = grid('15,13,9', 4)
  const { width: w, depth: d, height: h } = g.spec
  for (let y = 0; y < h; y++)
    for (let z = 0; z < d; z++)
      for (let x = 0; x < w; x++) {
        if ((x + y + z) % 2) g.set(x, y, z, 1)
      }
  let total = 0
  for (let i = 0; i < g.spec.chunks; i++) {
    const mesh = g.mesh(i, 0)
    total += mesh.triangles
    assert.ok(mesh.vertices <= 125)
    triangles(mesh, () => {})
  }
  assert.equal(total, g.solid * 12)
  assert.ok(g.dirtyChunks().length === 0)
})
test('a metered stop leaves a chunk dirty and a saved timeline reproduces the same mesh', () => {
  const vm = load(declaration(), { fuel: 3000000 })
  const g = densityVolume(vm, 'Coast')
  g.ball(4, 4, 4, 3)
  const timeline = new Timeline(vm, { steps: 2 })
  timeline.save()
  vm.exports.$fuel.value = 36
  assert.throws(() => g.mesh(0), WebAssembly.RuntimeError)
  assert.ok(g.dirtyChunks().includes(0))
  vm.exports.$fuel.value = 3000000
  const first = g.mesh(0, 1, true)
  g.clear()
  assert.equal(timeline.rewind(), 1)
  assert.deepEqual(g.mesh(0, 1, true), first)
})
test('a volume has a typed API, a checked memory budget and explicit edit methods', () => {
  for (const bad of [
    'volume A[64,4,4] {rock}',
    'volume A[1,2,3] {air,ball}',
    'volume A[1,2,3] {air,cache}',
    'volume A[4,4,4] chunk 3 {air,gold}',
    'volume A[1,0,4] {air,red}',
    declaration() + ' pub fn f(){ Coast.spacing = 0 }',
    declaration() + ' pub fn f(){ Coast.cells[0] = 1 }',
    declaration() + ' pub fn f(){ Coast[0,0] = 1.0 }',
  ])
    assert.throws(
      () => compile(bad),
      err => err.name === 'VeyraError',
      bad,
    )
  assert.throws(() => compile(declaration(), { maxBytes: 8192 }))
  const src =
    declaration() +
    ' pub fn main()->int{ for x,y,z in Coast { Coast[x,y,z]=0.5 } return Coast.solid }'
  const vm = load(src)
  assert.equal(vm.call('main'), 23 * 18 * 19)
  assert.equal(vm.manifest.worlds.length, 0)
  assert.equal(vm.manifest.volumes.length, 1)
  const session = new LiveModule(src)
  assert.throws(() => session.replace(src.replace('clay, moss', 'moss, clay')), /volume/)
})
test(
  'the same Veyra extraction program returns the same result with C11 and WebAssembly',
  { skip: !!spawnSync('cc', ['--version']).error },
  () => {
    const dir = mkdtempSync(tmpdir() + '/veyra-volume-')
    try {
      const code = read('examples/arch.vey', 'utf8')
      buildNative(code, dir + '/arch')
      const actual = Number(execFileSync(dir + '/arch', [], { encoding: 'utf8' }))
      const vm = load(code)
      assert.ok(actual > 0)
      assert.equal(vm.call('main'), actual)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
