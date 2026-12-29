import assert from 'node:assert/strict'
import test from 'node:test'
import * as R from '../packages/engine/render/index.mjs'
import { coloredBatch } from '../gallery/colored-batch.mjs'
import { locate, linePath } from '../gallery/rail/models.mjs'
import { ocean, sky } from '../gallery/islet/sea.mjs'

const near = (x, y, error = 1e-5) => assert(Math.abs(x - y) < error, x + ' differs from ' + y)

test('painted parts keep their transformed vertices, normals and independent triangle indices', () => {
  const box = R.box(2, 4, 6).rotateY(0.7).translate(-3, 5, 7)
  const sheet = R.plane(8, 3).rotateX(-1.1).translate(3, 8, 2).toNonIndexed()
  const combined = coloredBatch([
    { geometry: box, color: 0xff0000 },
    { geometry: sheet, color: '#00ff00' },
  ])
  const cut = box.attributes.position.count
  for (const key of ['position', 'normal']) {
    const field = combined.attributes[key].array
    assert.deepEqual(field.slice(0, cut * 3), box.attributes[key].array)
    assert.deepEqual(field.slice(cut * 3), sheet.attributes[key].array)
  }
  assert.deepEqual(
    Array.from(combined.index.array.slice(0, box.index.count)),
    Array.from(box.index.array),
  )
  assert.deepEqual(
    Array.from(combined.index.array.slice(box.index.count)),
    Array.from({ length: sheet.attributes.position.count }, (_, i) => cut + i),
  )
  assert.deepEqual(
    Array.from(combined.attributes.color.array.slice(cut * 3 - 3, cut * 3 + 3)),
    [1, 0, 0, 0, 1, 0],
  )
  assert.equal(combined.attributes.uv, undefined)
})

test('large landmarks address vertices above 65,535 without wrapping', () => {
  const count = 65535
  const mesh = new R.Geometry({
    positions: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    indices: [0, 1, count - 1],
  })
  const small = R.plane()
  const combined = coloredBatch([
    { geometry: mesh, color: 0 },
    { geometry: small, color: 0xffffff },
  ])
  assert(combined.index.array instanceof Uint32Array)
  assert.deepEqual(
    [...combined.index.array].slice(3),
    [...small.index.array].map(i => count + i),
  )
})

test('carriages traverse both switches continuously and stop at the right platform', () => {
  const platforms = [
    [5.3, -6.3],
    [14.5, -3.6],
    [13.2, 6.2],
  ]
  for (const [path, destination] of platforms.entries()) {
    const length = [21.8, 30.7, 29.2][path]
    const [x, z] = locate(path, 100)
    near(x, destination[0])
    near(z, destination[1])
    let previous = locate(path, 0)
    near(previous[0], -15)
    near(previous[1], -1)
    for (let i = 1; i <= 2000; i++) {
      const p = locate(path, (i * length) / 2000)
      assert(p.every(Number.isFinite))
      const step = Math.hypot(p[0] - previous[0], p[1] - previous[1])
      assert(step > 0.005 && step < 0.03, 'Unexpected step ' + step)
      previous = p
    }
    for (const switchAt of path === 0 ? [9] : [9, 18]) {
      const before = locate(path, switchAt - 1e-6)
      const after = locate(path, switchAt + 1e-6)
      before.forEach((value, i) => near(value, after[i]))
    }
  }
})

test('each illuminated turnout surrounds the matching route and has closed rings', () => {
  for (const route of [0, 1, 2, 3]) {
    const marker = linePath(route)
    const position = marker.attributes.position
    assert.equal(position.count % 6, 0)
    assert.equal(marker.index.count, (position.count - 6) * 6)
    assert([...marker.index.array].every(i => i < position.count))
    const path = [0, 1, 1, 2][route]
    const start = route < 2 ? 9 : 18
    for (let i = 0; i < position.count; i += 6) {
      const [x, z] = locate(path, start + 0.15 + (i / 6) * 0.092)
      for (let j = i; j < i + 6; j++) {
        const [u, y, v] = position.array.slice(j * 3, j * 3 + 3)
        near(Math.hypot(u - x, y - 0.23, v - z), 0.085)
      }
    }
  }
})

test('reflections mirror the lens, clip out the sea itself and restore the target on error', () => {
  const scene = new R.Scene()
  const sun = new R.Vec3(-1, 1, 0).normalize()
  const clouds = sky(scene, sun)
  const field = { spec: { width: 4, depth: 3 }, density: new Uint8Array(12 * 12) }
  const sea = ocean(scene, sun, field, true)
  const surface = scene.children.find(x => x.material === sea.material)
  const eye = new R.Perspective(44, 1.56, 0.12, 630)
  eye.position.set(13, 25, -35)
  eye.lookAt(12, 13, 44)
  eye.updateMatrixWorld()
  const main = {}
  let target = main
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: x => {
      target = x
    },
    render(world, lens) {
      assert.equal(world, scene)
      assert.equal(target.texture, sea.material.uniforms.reflection.value)
      assert.equal(surface.visible, false)
      assert.equal(clouds.reflected.value, true)
      near(lens.position.y, 2 * surface.position.y - eye.position.y)
      const real = eye.getWorldDirection(),
        reflected = lens.getWorldDirection()
      near(real.x, reflected.x)
      near(real.y, -reflected.y)
      near(real.z, reflected.z)
      const sample = new R.Vec3(12, surface.position.y, 44)
      const throughLens = sample.clone().project(lens)
      const inShader = sample.applyMatrix4(sea.material.uniforms.reflectedView.value)
      near(throughLens.x, inShader.x)
      near(throughLens.y, inShader.y)
    },
  }
  sea.reflect(renderer, eye, clouds)
  assert.equal(target, main)
  renderer.render = () => {
    throw Error('Interrupted draw')
  }
  assert.throws(() => sea.reflect(renderer, eye, clouds), /Interrupted draw/)
  assert.equal(target, main)
  assert.equal(surface.visible, true)
  assert.equal(clouds.reflected.value, false)
  for (const [y, weight] of [
    [7, 34],
    [8, 66],
    [9, 155],
  ]) {
    field.density[y * 12 + 4] = 1
    sea.update()
    assert.equal(sea.material.uniforms.shore.value.data[4], weight)
    field.density[y * 12 + 4] = 0
  }
  sea.update()
  assert.equal(sea.material.uniforms.shore.value.data[4], 0)
})
