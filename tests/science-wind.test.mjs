import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { configuration, runTrial, records, changeLabel, relative } from '../gallery/wind/trial.mjs'
const source = read(new URL('../gallery/wind/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
const W = 432,
  H = 216,
  N = W * H
test('Wind tunnel uses the same displayed and simulated viscosity from the first step', () => {
  const artifact = compile(source, { tests: true })
  for (const entry of artifact.manifest.tests) instantiate(artifact).call(entry.name)
  const { exports: e } = instantiate(module)
  const initial = e.relax.value
  assert.ok(Math.abs((1 / initial - 0.5) / 3 - 0.028) < 1e-7)
  e.fluid(0.097, 0.028)
  assert.equal(e.relax.value, initial)
  for (const value of [0.014, 0.028, 0.044, 0.09]) {
    e.fluid(0.087, value)
    assert.ok(Math.abs((1 / e.relax.value - 0.5) / 3 - value) < 1e-7)
  }
})

test('the 640-cell allowance charges only new sites, protects both designs and refunds erasures', () => {
  const { exports: e, arrays: a } = instantiate(module)
  e.shelter(0)
  assert.equal(e.protect(96, 90, 25, 24), 0)
  assert.equal(e.protect(231, 71, 40, 52), 1)
  for (let x = 45; x <= 345; x += 4) e.stroke(x, 111, 6, 1)
  assert.equal(a.costs[0], 640)
  assert.equal(e.stroke(100, 109, 6, 1), 0)
  assert.equal(
    a.designs.subarray(0, N).reduce((a, b) => a + b, 0),
    640,
  )
  assert.equal(e.stroke(46, 111, 5, 0) < 0, true)
  const left = a.costs[0]
  e.duplicate()
  e.use(1)
  assert.equal(a.costs[1], left)
  e.clearPlan()
  assert.equal(a.costs[0], left)
  assert.equal(a.costs[1], 0)
  assert.equal(e.stroke(250, 106, 5, 1), 0)
  assert.equal(e.protect(49, 101, 32, 28), 0)
  e.use(0)
  for (let y = 68; y < 126; y++)
    for (let x = 228; x < 274; x++) assert.equal(a['flow.wall'][x + y * W], 0)
})

test('the target measures every cell and the palette can preserve exact cells at 2×', () => {
  const { exports: e, arrays: a } = instantiate(module)
  e.shelter(3)
  assert.equal(e.protect(30, 40, 12, 12), 1)
  a['flow.x'].fill(3)
  a['flow.y'].fill(4)
  assert.equal(e.measure(), 5)
  a['flow.y'][40 * W + 30] = 0
  assert.ok(Math.abs(e.measure() - (5 - 2 / 144)) < 1e-5)
  assert.equal(e.peakSpeed.value, 5)
  for (let i = 0; i < 1025; i++) a.ramp[i] = i
  for (let i = 0; i < N; i++) a.display[i] = i % 2 ? 1 : -1
  e.rasterize(W * 2, H * 2, true)
  for (let y = 0; y < 2 * H; y += 13)
    for (let x = 0; x < 2 * W; x++)
      assert.equal(a.raster[x + y * 2 * W], Math.floor(x / 2) % 2 ? 1024 : 0)
  e.rasterize(W * 2, H * 2, false)
  assert.equal(a.raster[1], 256)
})

test('paired trials ignore live time and use an identical inlet, target and sampling schedule', async () => {
  const vm = instantiate(module),
    e = vm.exports
  e.shelter(0)
  e.use(1)
  for (let y = 84; y <= 128; y += 2) e.stroke(192, y, 4, 1)
  assert.equal(vm.arrays.costs[1], 401)
  const config = configuration(vm)
  const a = await runTrial(config, 0)
  e.advance(57)
  const b = await runTrial(configuration(vm), 1)
  assert.equal(a.repairs + b.repairs, 0)
  assert.ok(b.mean < a.mean * 0.9)
  assert.equal(changeLabel([a, b], 'mean'), '-37.2%')
  assert.equal(changeLabel([a, b], 'peak'), '+11.2%')
  assert.equal(changeLabel([b, a], 'mean'), '+59.2%')
  assert.equal(changeLabel([b, a], 'peak'), '-10.0%')
  assert.equal(relative([a, a], 'mean'), 0)
  assert.equal(changeLabel([{ mean: 0 }, a], 'mean'), '—')
  const csv = records(config, [a, b]).trim().split('\n')
  assert.equal(csv.length, 25)
  for (let i = 0; i < 24; i++) {
    const [plan, cost, inlet, nu, body, x, y, w, h, step, mean, peak, resets] =
      csv[i + 1].split(',')
    assert.equal(plan, i < 12 ? 'A' : 'B')
    assert.equal(+cost, i < 12 ? 0 : 401)
    assert.equal(+inlet, e.inlet.value)
    assert.equal(+nu, e.viscosity.value)
    assert.equal(+body, 0)
    assert.deepEqual([+x, +y, +w, +h], config.zone)
    assert.equal(+step, 750 + 30 * (i % 12))
    assert.ok(+peak >= +mean && +mean > 0)
    assert.equal(+resets, 0)
  }
  assert.equal(e.frame.value, 57)
})
