import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AIRS,
  blank,
  clear,
  HOURS,
  hourOf,
  sunAt,
  through,
  towards,
  under,
} from '../web/rover-pack/light/day.mjs'
import { COURSE_COUNT } from '../web/rover-pack/course/catalog.mjs'
import { glowOf } from '../web/rover-pack/light/glow.mjs'
import { heads, LAMPS } from '../web/rover-pack/light/heads.mjs'

const length = 90
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

test('the hour comes from the clock of the race and nothing else', () => {
  for (const id of Object.keys(HOURS)) {
    const start = hourOf(id, 0, length, 3)
    const end = hourOf(id, 1e5, length, 3)
    assert.equal(start, HOURS[id][0])
    assert.ok(end >= HOURS[id][1] && end < HOURS[id][1] + 1, id + ' stops after the flag')
    assert.equal(hourOf(id, 12.5, length, 3), hourOf(id, 12.5, length, 3))
    let last = start
    for (let t = 1; t < 200; t++) {
      const now = hourOf(id, t, length, 3)
      assert.ok(now >= last, 'time never runs back')
      last = now
    }
  }
  assert.equal(hourOf(1, 10, length, 3), null, 'a circuit without a line stays as it is')
  assert.ok(Object.keys(HOURS).length < COURSE_COUNT, 'not every circuit changes its light')
})

test('in a time attack the light stands still', () => {
  for (const id of Object.keys(HOURS)) {
    const at = hourOf(id, 0, length, 3, true)
    for (const t of [5, 40, 400]) assert.equal(hourOf(id, t, length, 3, true), at)
    assert.ok(at === HOURS[id][0] || at === HOURS[id][1])
  }
})

test('sun and moon move smoothly, and the beam only jumps while it is dark', () => {
  let old = null
  for (let h = 0; h <= 24; h += 0.02) {
    const light = { ...clear(h), dir: towards(h, 0.7), glow: sunAt(h, 0.7) }
    assert.ok(light.dir[1] > 0.05, 'the lamp of the scene is above the horizon at ' + h)
    if (old) {
      if (Math.min(light.sun, old.sun) > 0.001)
        assert.ok(gap(light.dir, old.dir) < 0.02, 'shadows jump at ' + h)
      assert.ok(gap(light.glow, old.glow) < 0.03, 'the glow jumps at ' + h)
      for (const k of ['sun', 'sky', 'flare', 'bright', 'lamps', 'stars', 'moon', 'exposure'])
        assert.ok(Math.abs(light[k] - old[k]) < 0.15, k + ' jumps at ' + h)
    }
    old = light
  }
  assert.ok(clear(12).sun > 4 && clear(12).lamps === 0 && clear(12).stars === 0)
  assert.ok(clear(23).sun < 0.7 && clear(23).lamps === 1 && clear(23).stars > 0.8)
})

test('clouds take the sun and keep the night dark', () => {
  const now = { cover: 1, gloom: 0.45, sun: 0.2, dust: 0, fogbank: 0 }
  const open = clear(13)
  const closed = under(clear(13), now)
  assert.ok(closed.sun < open.sun * 0.3)
  assert.ok(closed.zenith[2] - closed.zenith[0] < open.zenith[2] - open.zenith[0], 'greyer')
  const night = under(clear(23.5), now)
  assert.ok(night.horizon[1] < 0.05 && night.stars < 0.01)
  const clean = under(clear(13), { cover: 0, gloom: 0, sun: 1, dust: 0, fogbank: 0 })
  assert.deepEqual(clean.zenith, open.zenith)
  for (const air of Object.values(AIRS))
    for (const v of Object.values(through(clear(17), air)).flat())
      assert.ok(typeof v !== 'number' || (Number.isFinite(v) && v > -1.01))
  assert.ok(blank().zenith.length === 3)
})

test('the light of a lantern falls on the ground below it', () => {
  const box = [-20, -20, 20, 20]
  const { data, size } = glowOf({ at: [5, 2.6, -5], colour: [0.36, 0.2, 0.06], size: [1.14] }, box)
  const at = (x, z) => {
    const i = Math.floor(((x + 20) / 40) * size)
    const j = Math.floor(((z + 20) / 40) * size)
    return (data[(j * size + i) * 4] / 255) ** 2 * 2
  }
  assert.ok(at(5, -5) > 0.3 && at(5, -5) < 1.2, 'below: ' + at(5, -5))
  assert.ok(at(7, -5) < at(5, -5) && at(7, -5) > 0.02)
  assert.equal(at(-5, 5), 0)
  for (let i = 0; i < size; i++) assert.equal(data[i * 4], 0, 'black border')
})

class V4 {
  constructor(x, y, z, w) {
    this.set(x, y, z, w)
  }
  set(x, y, z, w) {
    Object.assign(this, { x, y, z, w })
  }
}
test('headlights: the nearest rovers, own lamps first, all dark by day', () => {
  const cars = Array.from({ length: 6 }, (_, i) => ({
    x: i * 2,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
  }))
  const lamp = () => [0.1, 0.4, -0.42]
  for (const quality of [0, 1, 2]) {
    const h = heads({ V4 }, quality)
    const lit = () => h.uniforms.headAt.value.filter(v => v.w > 0).map(v => Math.round(v.x / 2))
    h.update(
      cars,
      4,
      { x: 8, z: 3 },
      1,
      0,
      lamp,
      () => 0,
      () => 1,
    )
    assert.equal(lit().length, Math.min(LAMPS[quality], 6))
    assert.ok(lit().includes(4), 'own lamps')
    const own = h.uniforms.headAt.value.findIndex(v => Math.round(v.x / 2) === 4)
    const to = h.uniforms.headTo.value[own]
    assert.ok(Math.abs(to.z + 1) < 1e-9 && Math.abs(to.x) < 1e-9, 'they look ahead')
    assert.ok(Math.abs(h.uniforms.headAt.value[own].z + 0.42) < 1e-9)
    h.update(
      cars,
      4,
      { x: 8, z: 3 },
      0,
      0.02,
      lamp,
      () => 0,
      () => 1,
    )
    assert.equal(lit().length, 0)
  }
})
