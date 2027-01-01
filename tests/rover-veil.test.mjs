import test from 'node:test'
import assert from 'node:assert/strict'
import { freeSide, gap, hidden, holes, veil } from '../web/rover-pack/veil.mjs'
import { COURIER } from '../web/rover-pack/parts/mounts.mjs'
import { MOUNTS } from '../web/rover-pack/kinds.mjs'
import { Paint, T } from './rover-parts-scene.mjs'

const at = (x, y, z, yaw = 0) => ({ x, y, z, yaw })
const box = { w: 0.29, h: 0.67, l: 0.46 }
// The chase camera on a desktop and on a phone that stands upright; your rover is at 0.
const EYES = [at(0, 0.93, 2.24), at(0, 1.06, 2.9)]

test('a rover right behind yours hides it, one beside or ahead does not', () => {
  for (const eye of EYES) {
    const by = (...where) => hidden(eye, at(0, 0, 0), at(...where), box)
    assert.ok(by(0, 0, 1) >= 6)
    assert.ok(by(0.2, 0, 1.1, 0.2) >= 3, 'a little to the side')
    assert.equal(by(0, 0, -1), 0, 'ahead')
    for (const x of [-0.62, 0.62]) assert.equal(by(x, 0, 0), 0, 'side by side')
    assert.equal(by(1.1, 0, 0.6), 0)
    // The same picture, turned: the whole race drives the other way.
    const turned = v => at(-v.x, v.y, -v.z, Math.PI)
    assert.equal(
      hidden(turned(eye), at(0, 0, 0, Math.PI), turned(at(0.1, 0, 1)), box),
      by(0.1, 0, 1),
    )
  }
  assert.ok(gap(at(0, 0.93, 2.24), at(0, 0, 1.7), box) < 0.4)
  assert.ok(Math.abs(gap(at(2, 0.3, 0), at(0, 0, 0), box) - 1.71) < 1e-9)
})

test('the shader leaves out points before it counts light', () => {
  const text = holes('varying vec3 a;\nvoid main() {\n  light();\n}')
  assert.ok(text.indexOf('discard') < text.indexOf('light()'))
  assert.equal(text.split('void main').length, 2)
})

test('a rival dissolves as a whole and comes back, only in the chase camera of a race', () => {
  const race = { countdown: 0 }
  const pack = {}
  veil({ T, race: () => race }, pack)
  const [scene, root] = [new T.Group(), new T.Group()]
  const material = new Paint()
  material.userData.look = { value: 1 }
  const [body, wheels] = [new T.Mesh({}, material), new T.Instanced({}, material, 6)]
  wheels.isInstancedMesh = true
  const shade = new T.Mesh({}, new Paint())
  root.add(body, wheels, shade)
  scene.add(root)
  const cover = pack.veil.over(root, material, COURIER)
  assert.equal(root.children.length, 4, 'one more thing to draw behind the loading screen')
  assert.equal(root.children[3].visible, false)
  // The dentable shell is allocated after the veil, before the first draw.
  // The warm-up must not upload the discarded, undeformable shell again.
  body.geometry = new T.Geometry()
  cover.prepare()
  assert.equal(root.children[3].children[0].geometry, body.geometry)
  assert.equal(root.children[3].children[1].geometry, wheels.geometry)
  const camera = { position: EYES[0] }
  const look = (z, { cam = 0, i = 1, dt = 1 } = {}) => {
    pack.eye(camera, [at(0, 0, 0)], 0, cam)
    root.position.set(0, 0, z)
    return cover.step(i, dt)
  }
  assert.equal(look(-4), 1)
  assert.equal(root.children.length, 3)
  assert.equal(body.material, material)
  const half = look(1, { dt: 0.1 })
  assert.ok(half > 0.4 && half < 0.6, 'it takes a moment')
  assert.equal(look(1), 0)
  assert.equal(pack.veil.left(1), 0)
  assert.equal(pack.veil.left(2), 1)
  assert.ok(body.material !== material && body.material === wheels.material)
  assert.ok(shade.material !== body.material, 'the shadow stays')
  assert.equal(material.userData.look.value, 1)
  // A part that is put on meanwhile goes as well.
  const late = new T.Mesh({}, material)
  root.add(late)
  look(1)
  assert.equal(late.material, body.material)
  const whole = () => root.children.every(o => o === shade || o.material === material)
  assert.equal(look(-4), 1)
  assert.ok(whole())
  for (const [what, how, change = {}] of [
    ['roof camera', { cam: 1 }],
    ['television', { cam: 5 }],
    ['photo', { cam: 6 }],
    ['your own rover', { i: 0 }],
    ['the flight before the start', {}, { countdown: 4 }],
    ['the replay', {}, { results: [] }],
    ['a race one only watches', {}, { watch: true }],
  ]) {
    assert.equal(look(1), 0)
    Object.assign(race, change)
    assert.equal(look(1, how), 1, what)
    assert.ok(whole(), what)
    Object.assign(race, { countdown: 0, results: null, watch: false })
  }
  cover.dispose()
})

test('after the finish the camera stands on the side where no rival is in the way', () => {
  for (const yaw of [0, 1, 2.5, -2]) {
    const car = at(3, 0.2, -5, yaw)
    /** So many metres to the right of the rover and ahead of it. */
    const by = (right, ahead) =>
      at(
        3 + Math.cos(yaw) * right + Math.sin(yaw) * ahead,
        0.2,
        -5 + Math.sin(yaw) * right - Math.cos(yaw) * ahead,
        yaw,
      )
    for (const usual of [1, -1]) {
      assert.equal(freeSide(car, [], usual), usual)
      assert.equal(freeSide(car, [by(0, -1.5), by(0, 9)], usual), usual, 'behind, far ahead')
      assert.equal(freeSide(car, [by(0.62, 0.9)], usual), -1)
      assert.equal(freeSide(car, [by(-0.62, 0.9)], usual), 1)
      assert.equal(freeSide(car, [by(1, 1.9)], usual), -1, 'where the camera would stand')
      // Both sides are taken: the farther one is smaller on the picture.
      assert.equal(freeSide(car, [by(0.9, 1.4), by(-0.6, 0.6)], usual), -1)
    }
  }
  // It is decided once.
  const pack = {}
  veil({ T, race: () => ({ countdown: 0 }) }, pack)
  const cars = [at(0, 0, 0), at(0.62, 0, -0.9)]
  pack.eye({ position: EYES[0] }, cars, 0, 0)
  assert.equal(pack.side(cars[0], true, 1), -1)
  cars[1].x = -0.62
  assert.equal(pack.side(cars[0], false, 1), -1)
  assert.equal(pack.side(cars[0], true, 1), 1)
})

test('no kind of rover stays half dissolved, wherever it drives', () => {
  const pack = {}
  veil({ T, race: () => ({ countdown: 0 }) }, pack)
  for (const kind of Object.values(MOUNTS)) {
    const root = new T.Group()
    const cover = pack.veil.over(root, new Paint(), kind)
    for (const eye of EYES)
      for (let x = -1; x <= 1; x += 0.1) {
        let before = 1
        let changes = 0
        for (let z = 2.6; z > -1.5; z -= 0.01) {
          pack.eye({ position: eye }, [at(0, 0, 0)], 0, 0)
          root.position.set(x, 0, z)
          const left = cover.step(1, 1)
          assert.ok(left === 0 || left === 1)
          changes += left !== before
          before = left
        }
        assert.equal(before, 1)
        assert.ok(changes <= 2, `${kind.id} ${x}: goes once, comes back once`)
      }
  }
})

test('a corrected rival dissolves across model detail levels without hiding the driver or neighbours', () => {
  const pack = {}
  veil({ T, race: () => ({ countdown: 0 }) }, pack)
  const cars = [at(0, 0, 0), at(0, 0, -12), at(0.8, 0, -12)]
  const camera = { position: EYES[0] }
  const root = new T.Group()
  const material = new Paint()
  const body = new T.Mesh({}, material)
  const wheel = new T.Mesh({}, material)
  root.add(body, wheel)
  const cover = pack.veil.over(root, material, COURIER)
  pack.eye(camera, cars, 0, 1)
  cars[0].netFade = 1
  cars[1].netFade = 0.75
  assert.equal(cover.step(0, 0.01), 1)
  assert.equal(pack.veil.batch(0, cars[0], box, 0.01, false), 1)
  assert.equal(pack.veil.batch(1, cars[1], box, 0.01, false), 0.25)
  assert.equal(pack.veil.batch(2, cars[2], box, 0.01, false), 1)
  assert.equal(pack.veil.left(1), 0.25)
  assert.equal(cover.step(1, 0.01), 0.25)
  assert.notEqual(body.material, material)
  assert.equal(body.material, wheel.material)
  assert.equal(cover.distant(1), body.material)
  const shader = { uniforms: {}, fragmentShader: 'void main() {}' }
  body.material.onBeforeCompile(shader, {})
  assert.equal(shader.uniforms.veil.value.x, 0.25)
  cars[1].netFade = 1
  assert.equal(cover.step(1, 0.01), 0)
  assert.equal(shader.uniforms.veil.value.x, 0)
  assert.equal(pack.veil.left(2), 1)
  // The focus of a spectator camera stays solid.
  pack.eye(camera, cars, 1, 5)
  assert.equal(cover.step(1, 0.01), 1)
  assert.equal(cover.distant(1), material)
  assert.equal(body.material, material)
  pack.eye(camera, cars, 0, 0)
  cars[1].netFade = 0
  root.position.set(0, 0, -12)
  assert.equal(cover.step(1, 0.01), 1)
  assert.equal(pack.veil.left(1), 1)
  cover.dispose()
})
