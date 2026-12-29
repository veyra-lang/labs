// An opaque depth tie must keep the original launch order even after
// front-to-back traversal. These two rotating cubes cross a band boundary
// and share pixels at exactly the same depth. Swapping their launch order
// is a negative control for the geometry and the tie case.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { Perspective } from '../packages/engine/render/index.mjs'

const source = read(new URL('../gallery/islands/raster.vey', import.meta.url), 'utf8')
const module = compile(source)
const width = 143,
  height = 111,
  count = 78263
const cases = [
  [0.28, 16.019, 0.194],
  [0.39, 16.001, 0.211],
  [0.51, 16.105, 0.271],
]

function render([angle, r, time], broad, swap = false) {
  const { arrays: a, exports: e } = instantiate(module)
  const camera = new Perspective(59, width / height, 0.4, 560)
  const x = 10.5 + Math.sin(angle) * r,
    z = 20.5 + Math.cos(angle) * r
  camera.rotation.set(0, angle, 0, 'YXZ')
  camera.position.set(x, 10.5, z)
  camera.updateMatrixWorld()
  a.matrix.set(camera.matrixWorldInverse.elements)
  assert.ok(e.camera(width, height, height * camera.projectionMatrix.elements[5] * 0.5, x, 10.5, z))
  a.paint[1] = 0xffca7641
  a.paint[2] = 0xff29bcd9
  for (let i = 0; i < count; i++) {
    a.stream[2 * i] = 120 << 16
    a.stream[2 * i + 1] = 0x808080
  }
  const place = 10 | (10 << 8) | (20 << 16)
  const first = swap ? count - 1 : 0,
    second = swap ? 0 : count - 1
  a.stream[2 * first] = place | (1 << 24)
  a.stream[2 * first + 1] = 0x808080
  a.stream[2 * second] = place | (2 << 24)
  a.stream[2 * second + 1] = 0x808084
  const prefix = a.stream.slice()
  e.age(time)
  if (broad) {
    e.begin()
    assert.ok(e.flying(1))
    assert.equal(e.visible.value, 1)
  }
  e.begin()
  assert.equal(!!e.broadView.value, broad)
  a.picture.fill(0)
  assert.ok(e.flying(count))
  assert.equal(e.submitted.value, count)
  assert.equal(e.visible.value, 2)
  assert.equal(e.retired.value, 0)
  assert.equal(e.drawRank.value, 0)
  assert.deepEqual(a.stream, prefix)
  if (broad)
    assert.ok(
      a.ownerHigh.some(v => v !== 0),
      'A launch index above 65535 must survive',
    )
  const depth = a.depth.slice(0, width * height)
  const pixels = a.picture.slice(0, width * height)
  // Reusing the same depth buffer in another batch must not change ties.
  if (broad) {
    a.stream[2 * first] = place | (2 << 24)
    a.stream[2 * second] = place | (1 << 24)
    e.flying(count)
    assert.equal(e.submitted.value, count * 2)
    assert.deepEqual(a.picture.subarray(0, width * height), pixels)
    assert.deepEqual(a.depth.subarray(0, width * height), depth)
  }
  return { pixels, depth }
}

test('Skyloam software depth ties survive band order, high indices and repeated batches', () => {
  let differences = 0
  for (const sample of cases) {
    const original = render(sample, false)
    const ordered = render(sample, true)
    const reversed = render(sample, false, true)
    assert.deepEqual(original, ordered)
    assert.deepEqual(original.depth, reversed.depth)
    for (let i = 0; i < original.pixels.length; i++)
      if (original.pixels[i] !== reversed.pixels[i]) differences++
  }
  assert.ok(differences > 0, 'Reversing the original launches must affect equal-depth pixels')
})
