import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../packages/engine/render/index.mjs'
import { Frame } from '../packages/engine/render/frame.mjs'

const near = (x, y, tolerance = 1e-5) =>
  assert.ok(Math.abs(x - y) < tolerance, x + ' differs from ' + y)
const distance = (a, b) => near(a.distanceTo(b), 0, 1e-4)
const dot = (a, b) => near(Math.abs(a.dot(b)), 1)
const axes = { X: new R.Vec3(1, 0, 0), Y: new R.Vec3(0, 1, 0), Z: new R.Vec3(0, 0, 1) }

test('all six rotation conventions agree with independent axis products, including gimbal lock', () => {
  for (const order of ['XYZ', 'YZX', 'ZXY', 'XZY', 'YXZ', 'ZYX']) {
    for (let i = 0; i < 80; i++) {
      const angle = new R.Euler(
        Math.sin(i * 0.271) * 3,
        Math.sin(i * 0.97) * 4,
        Math.cos(i * 0.13) * 2,
        order,
      )
      if (i === 2 || i === 3) angle[order[1].toLowerCase()] = ((i === 2 ? 1 : -1) * Math.PI) / 2
      const q = new R.Quat().setFromEuler(angle),
        ref = new R.Quat()
      for (const axis of order)
        ref.multiply(new R.Quat().setFromAxisAngle(axes[axis], angle[axis.toLowerCase()]))
      dot(q, ref)
      const converted = new R.Euler().setFromQuaternion(q, order)
      dot(new R.Quat().setFromEuler(converted), q)
      const node = new R.Node()
      node.rotation.copy(angle)
      dot(node.quaternion, q)
      const local = new R.Mat4().compose(new R.Vec3(3, -2, 7), q, new R.Vec3(-1, 4, 1.3))
      const pt = new R.Vec3(0.3, 1, -1)
      distance(pt.clone().applyMatrix4(local).applyMatrix4(local.clone().invert()), pt)
      let rot = new R.Quat()
      local.decompose(new R.Vec3(), rot, new R.Vec3())
      dot(rot, q)
    }
  }
})
test('colour transforms round trip and remain linear during multiplication', () => {
  for (let i = 0; i < 256; i++) {
    const rgb = i * 0x010101
    assert.equal(new R.RGB(rgb).getHex(), rgb)
  }
  assert.equal(new R.RGB('#fa2').getHex(), 0xffaa22)
  assert.equal(new R.RGB().setHSL(1 / 3, 1, 0.5).getHex(), 0x00ff00)
  near(new R.RGB(0x808080).r, 0.21586, 1e-4)
})
test('projected pixels pick the intended instance and both sets of texture coordinates', () => {
  const scene = new R.Scene()
  const mesh = new R.Instances(R.box(), new R.Diffuse(), 4)
  mesh.geometry.setAttribute('uv1', mesh.geometry.getAttribute('uv').clone())
  mesh.setMatrixAt(0, new R.Mat4().makeTranslation(3, 0, 1))
  mesh.setMatrixAt(1, new R.Mat4().makeTranslation(1, 2, -1))
  mesh.setMatrixAt(2, new R.Mat4().makeTranslation(0, 1.1, 0))
  mesh.setMatrixAt(3, new R.Mat4().makeTranslation(-3, 0, 1))
  scene.add(mesh)
  for (const camera of [
    new R.Perspective(65, 1.4, 0.1, 80),
    new R.Orthographic(-6, 6, 6, -6, 0.1, 80),
  ]) {
    camera.position.set(0, 1, 8)
    camera.lookAt(0, 1, 0)
    camera.setViewOffset(640, 480, 14, 17, 640, 480)
    camera.updateMatrixWorld()
    const pt = new R.Vec3(0, 1.1, 0),
      uv = pt.clone().project(camera)
    distance(uv.clone().unproject(camera), pt)
    const hits = new R.Raycaster().setFromCamera(uv, camera).intersectObject(scene)
    assert.equal(hits[0].instanceId, 2)
    assert.deepEqual(hits[0].uv, hits[0].uv1)
    near(hits[0].point.z, 0.5)
    near(hits[0].uv.x, 0.5)
  }
  assert.throws(() => (mesh.count = 5), RangeError)
  assert.throws(() => mesh.add(scene), /itself/)
})
test('the compiled graph preserves composed transforms across a page boundary and culls unseen meshes', () => {
  const scene = new R.Scene(),
    branch = new R.Group(),
    frame = new Frame()
  branch.position.set(1, 2, -12)
  branch.scale.set(1.7, 2.1, 1.6)
  branch.rotation.y = 0.62
  const camera = new R.Perspective(60, 1, 0.1, 30)
  scene.add(branch)
  for (let i = 0; i < 8190; i++) branch.add(new R.Node())
  const box = new R.Mesh(R.box()),
    hidden = new R.Mesh(R.sphere())
  hidden.position.z = 50
  box.position.set(0.5, 0.4, 0.7)
  box.rotation.y = 1.6
  branch.add(box, hidden)
  scene.updateMatrixWorld()
  const ref = box.matrixWorld.clone(),
    local = box.matrix.clone()
  for (let n = 0; n < 3; n++) {
    frame.collect(scene)
    const draw = []
    frame.project(camera, false, node => draw.push(node))
    assert.deepEqual(
      draw.map(n => n.id),
      [box.id],
    )
    assert.equal(frame.pages.length, 2)
    for (let i = 0; i < 16; i++) {
      near(box.matrixWorld.elements[i], ref.elements[i])
      near(box.matrix.elements[i], local.elements[i])
    }
  }
  branch.clear()
  frame.collect(scene)
  assert.equal(frame.pages.length, 1)
  assert.ok(frame.bytes <= 2 * 1024 * 1024)
})
test('adaptive resolution distinguishes GPU budget, CPU work, a hidden tab and recovery', () => {
  const q = new R.DisplayQuality(),
    frame = (n, dt, cost, draw = 2) => {
      for (let i = 0; i < n; ++i) q.observe(dt, draw, cost)
      q.resize(1440, 900, 2)
    }
  q.resize(1440, 900, 2)
  assert.deepEqual([q.width, q.height, q.shadows], [2880, 1800, 'full'])
  frame(150, 33.3, 4)
  assert.equal(q.width, 2880)
  frame(1, 2500, -1)
  frame(60, 33.33, 26)
  assert.equal(q.shadows, 'low')
  assert.equal(q.width, 2880)
  frame(150, 33.33, 25)
  assert.ok(q.width < 2880)
  frame(2500, 16.67, 4)
  assert.deepEqual([q.width, q.height, q.shadows], [2880, 1800, 'full'])
  q.reset()
  frame(280, 33.3, -1, 30)
  assert.equal(q.width, 2880)
  q.setMode('sharp')
  frame(500, 44, 41)
  assert.equal(q.width, 2880)
  q.setMode('fast')
  frame(200, 16.67, 4)
  assert.equal(q.width, Math.round(Math.sqrt((960000 * 1440) / 900)))
  assert.ok(q.width <= 1280)
  q.resize(1366, 768, 1)
  assert.equal(q.width, 1280)
  q.setMode('auto')
  q.resize(390, 844, 3)
  assert.deepEqual([q.width, q.height], [1170, 2532])
  q.dispose()
})
