import test from 'node:test'
import assert from 'node:assert/strict'
import { close, holes, seen, veil } from '../web/rover-pack/veil.mjs'
import { Paint, T } from './rover-parts-scene.mjs'

const at = (x, y, z) => ({ x, y, z })
// The chase camera on a desktop and on a phone that stands upright; the rover is at 0.
const EYES = [at(0, 1.02, 2.45), at(0, 1.5, 3.4)]
const me = at(0, 0.36, 0)

test('what stands in the way dissolves, what stands beside or ahead stays', () => {
  for (const eye of EYES) {
    const way = z => seen(0, 0.5, z, eye, me)
    assert.ok(way(1.2) < 0.05, 'right behind your rover')
    assert.equal(seen(0, 0.4, -1.5, eye, me), 1, 'ahead of it')
    assert.equal(seen(1.1, 0.4, 0.4, eye, me), 1, 'beside it')
    assert.equal(seen(0, 0, -0.3, eye, me), 1, 'the road under it')
    assert.equal(seen(eye.x + 0.5, eye.y, eye.z, eye, me), 0, 'next to the camera')
    // No hard edge: from one centimetre to the next only a little goes.
    for (let z = -1; z < eye.z; z += 0.01) assert.ok(Math.abs(way(z) - way(z + 0.01)) < 0.12)
  }
})

test('every place that is hidden belongs to a rover that is looked at', () => {
  for (const eye of EYES)
    for (let x = -5; x <= 5; x += 0.25)
      for (let z = -5; z <= 8; z += 0.25) {
        if (close(x, 0.4, z, eye, me)) continue
        for (const [a, y, b] of [
          ...[-0.35, 0.35].flatMap(a => [-0.5, 0.5].map(b => [a, 0.1, b])),
          [0, 1.25, 0.3],
          [0, 0.8, -0.4],
        ])
          assert.equal(seen(x + a, y, z + b, eye, me), 1, `${x} ${z}`)
      }
})

test('the shader leaves out points before it counts light', () => {
  const text = holes('varying vec3 vViewPosition;\nvoid main() {\n  light();\n}')
  assert.ok(text.indexOf('discard') < text.indexOf('light()'))
  assert.ok(text.indexOf('float veiled') < text.indexOf('void main'))
})

test('a rival has holes only while it is in the way, only in the chase camera of a race', () => {
  const race = { countdown: 0 }
  const pack = {}
  veil({ T, race: () => race }, pack)
  const [scene, root] = [new T.Group(), new T.Group()]
  const material = new Paint()
  material.userData.look = { value: 1 }
  const [body, wheels] = [new T.Mesh({}, material), new T.Instanced({}, material, 6)]
  const shade = new T.Mesh({}, new Paint())
  root.add(body, wheels, shade)
  scene.add(root)
  const cover = pack.veil.over(root, material)
  assert.equal(root.children.length, 4, 'one more thing to draw behind the loading screen')
  assert.equal(root.children[3].visible, false)
  const camera = { position: at(0, 1.02, 2.45) }
  const look = (z, cam = 0, i = 1) => {
    pack.eye(camera, [{ x: 0, y: 0, z: 0 }], 0, cam)
    root.position.set(0, 0, z)
    return cover.step(i)
  }
  assert.equal(look(-4), 1)
  assert.equal(root.children.length, 3)
  assert.equal(body.material, material)
  assert.ok(look(1.1) < 0.1)
  assert.equal(pack.veil.left(1), look(1.1))
  assert.ok(body.material !== material && body.material === wheels.material)
  assert.ok(shade.material !== body.material, 'the shadow stays')
  assert.equal(material.userData.look.value, 1)
  // A part that is put on meanwhile gets them as well.
  const late = new T.Mesh({}, material)
  root.add(late)
  look(1.1)
  assert.equal(late.material, body.material)
  const whole = () => root.children.every(o => o === shade || o.material === material)
  for (const [what, set] of [
    ['roof camera', () => look(1.1, 1)],
    ['television', () => look(1.1, 5)],
    ['photo', () => look(1.1, 6)],
    ['your own rover', () => look(1.1, 0, 0)],
    ['the flight before the start', () => ((race.countdown = 4), look(1.1))],
    ['the replay', () => (Object.assign(race, { countdown: 0, results: [] }), look(1.1))],
    ['no race', () => (delete race.results, (race.watch = true), look(1.1))],
  ]) {
    race.countdown = 0
    if (what !== 'the replay' && what !== 'no race') assert.ok(look(1.1) < 0.1)
    assert.equal(set(), 1, what)
    assert.ok(whole(), what)
  }
  cover.dispose()
})
