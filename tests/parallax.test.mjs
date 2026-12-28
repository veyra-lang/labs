import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { indexBuffer, history, ply, N, W, H } from '../gallery/parallax/geometry.mjs'
const source = read(new URL('../gallery/parallax/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
const fresh = () => instantiate(module)
const close = (a, b, tol = 2e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
function project(arrays, j) {
  const { mesh, matrix } = arrays
  const p = j * 8
  const [x, y, z] = mesh.slice(p, p + 3)
  const clip = Array.from(
    { length: 4 },
    (_, i) => matrix[i] * x + matrix[i + 4] * y + matrix[i + 8] * z + matrix[i + 12],
  )
  return [clip[0] / clip[3], clip[1] / clip[3], clip[2] / clip[3]]
}

test('portable software rasterizer reproduces the optimized depth and frame buffers', () => {
  const tests = compile(source, { tests: true })
  for (const entry of tests.manifest.tests) instantiate(tests).call(entry.name)
  const fast = fresh(),
    plain = instantiate(compile(source, { simd: false, optimize: false }))
  const hidden = fast.call('benchmark')
  assert.ok(hidden > 1000 && hidden < 10000)
  assert.equal(plain.call('benchmark'), hidden)
  for (const key of ['pixels', 'layer', 'z', 'mesh', 'cell.depth'])
    assert.deepEqual(fast.arrays[key], plain.arrays[key])
})

test('inverse projection reconstructs the original coordinates and colours', () => {
  const { exports: e, arrays: a } = fresh()
  e.study()
  e.extend()
  e.geometry(1)
  e.camera(0, 0, 0, 3.2)
  for (let j = 0; j < N * 4; j += 277) {
    const [x, y, z] = project(a, j)
    close(x, 2 * a.mesh[j * 8 + 3] - 1)
    close(y, 1 - 2 * a.mesh[j * 8 + 4])
    assert.ok(z >= -1 && z <= 1)
  }
  e.render(W, H, 0, true)
  assert.equal(e.revealed.value, 0)
  for (let i = 0; i < N; i++) {
    assert.equal(a.layer[i], 1)
    for (let k = 0; k < 4; k++) assert.equal((a.pixels[i] >>> (k * 8)) & 255, a.image[4 * i + k])
  }
  const front = (75 * W + 101) * 4,
    far = (14 * W + 101) * 4
  const offset = project(a, front)[0] - project(a, far)[0]
  e.camera(0.27, 0, 0, 3.2)
  const moved = project(a, front)[0] - project(a, far)[0]
  assert.ok(Math.abs(moved - offset) > 0.06)
})

test('a depth discontinuity opens a gap, occluded fragments lose the depth test', () => {
  const { exports: e, arrays: a } = fresh()
  e.infer(3, 16 / 9)
  a['cell.depth'].fill(0.05)
  for (let y = 22; y < 120; y++) a['cell.depth'].fill(0.88, y * W + 80, y * W + 160)
  const rgba = new Uint8Array(a.texture.buffer, a.texture.byteOffset, a.texture.byteLength)
  for (let y = 0; y < 432; y++)
    for (let x = 0; x < 768; x++) {
      const at = (x + y * 768) * 4
      rgba[at] = x >= 240 && x < 480 ? 255 : 0
      rgba[at + 2] = 255 - rgba[at]
      rgba[at + 3] = 255
    }
  e.extend()
  e.geometry(1)
  e.camera(0.3, 0, 0, 3.2)
  const y = 70 * W
  const near = (y + 80) * 4,
    back = (y + 79) * 4 + 1
  assert.ok(a.mesh[near * 8 + 2] < a.mesh[back * 8 + 2] - 2)
  const shift = project(a, near)[0] - project(a, back)[0]
  assert.ok(shift < 0)
  e.render(480, 270, 0, true)
  const x = Math.floor((1 + (project(a, near)[0] + project(a, back)[0]) * 0.5) * 240)
  assert.equal(a.pixels[135 * 480 + x] & 255, 255)
  const count = e.revealed.value
  assert.ok(count > 0)
  e.render(480, 270, 2, true)
  let marked = 0
  for (let i = 0; i < 480 * 270; i++)
    if (a.layer[i] === 2) {
      assert.equal(a.pixels[i] & 255, 255)
      assert.equal((a.pixels[i] >>> 8) & 255, 59)
      marked++
    }
  assert.equal(marked, count)
  assert.throws(() => e.render(5000, 5000, 0, 1), WebAssembly.RuntimeError)
})

test('colour-aware brush, bounded undo, redo and depth-map round trip', () => {
  const { exports: e, arrays: a } = fresh()
  e.infer(3, 1)
  for (let y = 0; y < H; y++) for (let x = W / 2; x < W; x++) a.image[(x + y * W) * 4] = 255
  const stack = history(a)
  const at = 72 * W + 128
  const before = a['cell.depth'][at]
  stack.push()
  e.brush(0.5, 0.5, 0.1, 0.2, 0, true)
  const after = a['cell.depth'][at]
  assert.ok(after > before + 0.18)
  assert.ok(a['cell.depth'][at - 1] < before + 0.015)
  assert.equal(stack.undo(), true)
  assert.equal(a['cell.depth'][at], before)
  assert.equal(stack.redo(), true)
  assert.equal(a['cell.depth'][at], after)
  for (let i = 0; i < 25; i++) stack.push()
  assert.equal(stack.count, 16)
  e.geometry(1)
  const map = a.brushMap.slice()
  e.importDepth()
  e.geometry(1)
  assert.deepEqual(map, a.brushMap)
  close(a['cell.depth'][at], after, 1 / 255)
  e.brush(0.5, 0.5, 0.09, 0.26, 1, false)
  assert.ok(a['cell.depth'][at] < after - 0.24)
  e.brush(0.5, 0.5, 0.09, 0.26, 3, false)
  close(a['cell.depth'][at], after, 1 / 255)
})

test('binary PLY includes the front mesh, valid indices and finite positions only', () => {
  const { exports: e, arrays: a } = fresh()
  e.study()
  e.geometry(1)
  const data = ply(a),
    view = new DataView(data.buffer)
  const prefix = new TextDecoder().decode(data.subarray(0, 512)),
    end = prefix.indexOf('end_header\n') + 11
  assert.ok(prefix.startsWith('ply\nformat binary_little_endian 1.0'))
  assert.ok(prefix.includes('element vertex ' + N * 4))
  assert.ok(prefix.includes('element face ' + N * 2))
  assert.equal(data.length, end + N * 4 * 16 + N * 2 * 13)
  let pos = end
  for (let i = 0; i < N * 4; i++) {
    for (let j = 0; j < 3; j++) {
      const n = view.getFloat32(pos, true)
      assert.ok(Number.isFinite(n))
      assert.equal(n, a.mesh[i * 8 + j])
      pos += 4
    }
    assert.equal(data[pos], a.image[(i >> 2) * 4])
    pos += 4
  }
  const indices = indexBuffer(N)
  for (let i = 0; i < N * 2; i++) {
    assert.equal(data[pos++], 3)
    for (let j = 0; j < 3; j++) {
      const index = view.getInt32(pos, true)
      assert.ok(index >= 0 && index < N * 4)
      assert.equal(index, indices[i * 3 + j])
      pos += 4
    }
  }
  assert.equal(pos, data.length)
})
