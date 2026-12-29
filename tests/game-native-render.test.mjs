import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { windRail } from '../gallery/islands/wind-rail.mjs'
import { Vec3, Geometry } from '../packages/engine/render/index.mjs'
import { flightPreset, flightTrial } from '../game/flight-case.mjs'

test('Flight presets tune whole constants once and carry over to the live flight trial', () => {
  const profile = read('game/profile.vey', 'utf8')
  function trial(source) {
    const files = ['profile', 'flight', 'bridge', 'bot'].map(key => ({
      name: key + '.vey',
      source: key === 'profile' ? source : read('game/' + key + '.vey', 'utf8'),
    }))
    return flightTrial(compile(files, { fuel: true }).bytes)
  }
  const baseline = trial(profile)
  for (const [name, speeds, boost, turn, assist, hue] of [
    ['comet', [172, 190, 209], 115, 98, 0.48, 0.057],
    ['mint', [87, 94, 106], 72, 64, 1, 0.405],
  ]) {
    const next = flightPreset(profile, name)
    const { exports: e } = instantiate(compile(next))
    assert.deepEqual(
      [0, 1, 2].map(n => e.cruise(n)),
      speeds,
    )
    assert.equal(e.turbo(), boost)
    assert.equal(e.turn(), turn)
    assert.ok(Math.abs(e.assist() - assist) < 0.00001)
    assert.ok(Math.abs(e.tint(0) - hue) < 0.00001)
    assert.ok(name === 'comet' ? trial(next) > baseline : trial(next) < baseline)
    assert.equal(flightPreset('172.0 0.053 114.05', name), '172.0 0.053 114.05')
  }
  assert.throws(() => flightPreset(profile, 'unknown'), /Unknown flight preset/)
})

test('Each guide rail is centred on all 129 wind samples and keeps its width through a vertical turn', () => {
  const points = Array.from(
    { length: 129 },
    (_, i) => new Vec3(Math.sin(i * 0.07), i * 0.07, Math.cos(i * 0.07)),
  )
  points[0].copy(points[1])
  points[3].copy(points[2])
  points[4].copy(points[2])
  points[5].copy(points[4]).add(new Vec3(0, 1, 0))
  const radius = 0.039
  const mesh = windRail(points, radius)
  assert.ok(mesh instanceof Geometry)
  assert.equal(mesh.index.count, 128 * 4 * 2 * 3)
  const data = mesh.attributes.position
  assert.equal(data.count, 129 * 4)
  assert.ok(mesh.index.array.every(k => k < data.count))
  const position = i => new Vec3(data.getX(i), data.getY(i), data.getZ(i))
  for (let i = 0; i < points.length; i++) {
    const total = new Vec3()
    for (let j = 0; j < 4; j++) {
      const p = position(4 * i + j)
      total.add(p)
      assert.ok(Math.abs(p.distanceTo(points[i]) - radius) < 0.000002)
    }
    assert.ok(total.multiplyScalar(0.25).distanceTo(points[i]) < 0.000002)
  }
  assert.throws(() => windRail([], radius), /dimensions/)
  assert.throws(() => windRail(points, 0), /dimensions/)
  mesh.dispose()
})
