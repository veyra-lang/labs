import { readFileSync as read, mkdtempSync, rmSync, readdirSync as ls } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { experiments } from '../web/ideas/experiments.mjs'
import { frameReader, maskAt } from '../web/ideas/frame.mjs'
import { scenes } from '../web/ideas/scenes.mjs'
import { compile, instantiate } from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
import { captureViews } from '../src/views.mjs'
const out = mkdtempSync(join(tmpdir(), 'veyra-seeds-'))
let pairs = 0
let frames = 0
let views = 0
assert.equal(experiments.length, 30)
assert.deepEqual(ls('examples/seeds').sort(), experiments.map(e => e.id + '.vey').sort())
assert.deepEqual(
  Object.keys(scenes),
  experiments.map(item => item.id),
)

const sum = a => a.reduce((s, n) => s + n, 0)
const near = (x, y, tolerance = 1e-5) =>
  assert.ok(Math.abs(x - y) <= tolerance * Math.max(1, Math.abs(y)), x + ' differs from ' + y)
const bits = (mask, n) => Array.from({ length: n }, (_, i) => maskAt(mask, i))
const indices = n => Array.from({ length: n }, (_, i) => i)
// Every panel has an independent check of a quantity used in the drawing.
// The checks read the finished guest memory instead of recalculating it in the UI.
function checkFrame(id, { a, n, e, answer, digits }) {
  switch (id) {
    case 'kiln':
      near(sum(a.rim), 800)
      near(answer, Math.max(...a.rim) - Math.min(...a.rim))
      break
    case 'night-shift':
      assert.equal(answer, (20 - n) * 1000)
      assert.deepEqual(
        Array.from(a.target),
        indices(20).map(i => i % n),
      )
      assert.equal(sum(bits(a.reserved, 20000)), 20000 - answer)
      break
    case 'lens':
      for (const [i, y] of a.hits.entries()) near(y, (i - 16) * (1 - n / 100), 1e-12)
      near(answer, Math.abs(1 - n / 100) * Math.sqrt((33 ** 2 - 1) / 12), 1e-12)
      break
    case 'garden':
      for (let i = 0; i < 128; i++) {
        assert.equal(a['plant.age'][i], 24)
        const extra = Math.floor((24 + i) / n) - Math.floor((12 + i) / n)
        assert.equal(a['plant.buds'][i], 2 + extra)
      }
      assert.equal(sum(a['plant.buds']), answer)
      break
    case 'last-snow':
      for (let i = 1; i <= 16; i++)
        assert.equal(a.stock[i - 1] - a.stock[i], i > n && i % 4 !== 0 ? 3 : 0)
      assert.equal(a.stock[16], answer)
      break
    case 'ink-relay':
      for (let i = 0; i < 256; i++)
        assert.equal(maskAt(a.shared, i), maskAt(a.east, i) || maskAt(a.west, i))
      assert.equal(sum(bits(a.shared, 256)), 192 - n)
      assert.equal(answer, 192 - n)
      break
    case 'bridge':
      near(answer, (1 - ((n - 16) / 16) ** 2) ** 2)
      break
    case 'paper': {
      const cut = bits(a.cut, 1024)
      assert.equal(answer, 1024 - sum(cut))
      for (let i = 0; i < 1024; i++) {
        assert.equal(cut[i], cut[i ^ 31])
        assert.equal(cut[i], cut[i ^ 992])
      }
      break
    }
    case 'ice-chart':
      for (const [i, t] of a.thickness.entries()) {
        const erosion = sum(indices(n).map(j => ((i + j) % 3 === 0 ? 3 : 2)))
        assert.equal(t, 8 + ((i * 13) % 17) - erosion)
      }
      assert.equal(a.thickness.filter(t => t >= 6).length, answer)
      break
    case 'orchestra':
      assert.equal(
        answer,
        indices(60 * n)
          .map(i => i + 1)
          .find(t => t % 12 === 0 && t % 20 === 0 && t % n === 0),
      )
      break
    case 'ferry':
      assert.equal(a.angles[0], 0)
      assert.equal(a.angles[120], answer)
      for (let i = 1; i <= 120; i++) assert.ok((a.angles[i] - a.angles[i - 1]) * (n - 50) >= 0)
      // Closed form of a one-second drag integration, with 120 velocity updates.
      {
        const decay = 1 - 1.6 / 120
        const lag = (decay * (1 - decay ** 120)) / (1 - decay)
        near(answer, ((n - 50) / 1.6) * (1 - lag / 120))
      }
      break
    case 'city':
      assert.equal(answer, 48 - n - 5 + Math.max(0, Math.min(n, 21) - 16))
      assert.equal(answer, 48 - sum(bits(a.dark, 48)))
      break
    case 'understudy':
      assert.equal(a.Jump_input[0], (n - 4) * 0.25)
      assert.equal(a.Jump_output[0], answer)
      near(
        answer,
        1 / (1 + Math.exp(-(a.Jump_input[0] * a.Jump_weights[0] + a.Jump_bias[0]))),
        1e-4,
      )
      break
    case 'fog-post':
      near(answer, sum(Array.from(a['dots.offset'], Math.abs)) / 2048, 5e-5)
      break
    case 'rain':
      for (const [step, v] of a.collected.entries()) assert.equal(v, Math.min(1024, step * n))
      assert.equal(e.lower.value, answer)
      assert.equal(e.upper.value + answer, 2048)
      break
    case 'wild-type':
      for (let i = 0; i <= 64; i++) {
        assert.equal(a['stroke.x'][i], i)
        near(a['stroke.y'][i], (n * (1 - ((i - 32) / 32) ** 2)) / 2)
      }
      near(
        sum(indices(64).map(i => Math.hypot(1, a['stroke.y'][i + 1] - a['stroke.y'][i]))),
        answer,
      )
      break
    case 'shadow':
      for (let i = 0; i < 256; i++)
        assert.equal(maskAt(a.changed, i), maskAt(a.pose, i) ^ maskAt(a.observed, i))
      assert.equal(answer, sum(bits(a.changed, 256)))
      break
    case 'bus':
      assert.equal(answer, a.departures.find(t => t >= n + 2) - n)
      assert.equal(a.checked[a.departures.indexOf(n + answer)], 1)
      assert.ok([6, 7].includes(sum(a.checked)))
      break
    case 'print-rescue':
      assert.equal(answer, 16 * n)
      for (let i = 0; i < 1024; i++)
        assert.equal(maskAt(a.floating, i), maskAt(a.layer, i) * (1 - maskAt(a.bed, i)))
      break
    case 'ledger':
      assert.equal(digits.balance, String(9007199254740993n + BigInt(n)))
      assert.equal(digits.remaining, String(3 + n))
      assert.equal(answer, (3 + n) % 10)
      break
    case 'hourglass':
      assert.equal(sum(bits(a.grains, 128)), 48)
      assert.equal(sum(bits(a.grains, 128).slice(64)), answer)
      break
    case 'booth':
      assert.equal(answer, n)
      for (const [i, host] of a.sender.entries())
        assert.equal(host, i < 60 ? 1 : i < 60 + n ? 0 : 2)
      break
    case 'needle-map':
      assert.equal(sum(a.degree), 2 * n)
      assert.equal(a.degree[0], n)
      assert.equal(answer, Math.ceil(n / 2))
      break
    case 'theatre':
      assert.equal(sum(bits(a.committed, 128)), 32)
      assert.equal(e.position.value, 32)
      assert.equal(answer, n * 32)
      break
    case 'pantry':
      assert.equal(digits.winning, String(6n ** BigInt(n) - 5n ** BigInt(n)))
      assert.equal(digits.winning.length, answer)
      break
    case 'council':
      assert.equal(sum(a.counts), 1000)
      assert.equal(e.ties.value, a.counts[10])
      assert.equal(sum(a.counts.slice(11)), answer)
      break
    case 'harbour':
      for (const [i, d] of a.waits.entries()) assert.equal(d, i * Math.max(n - 3, 0))
      assert.equal(answer, a.waits[59])
      break
    case 'calendar':
      assert.equal(digits.drift, String(n * 75))
      assert.equal(answer, Math.floor((n * 75) / 10000))
      break
    case 'translation':
      assert.equal(a.widths.filter(x => x > n).length, answer)
      break
    case 'fireflies':
      near(a.gap[0], 2.4)
      for (let i = 1; i <= 48; i++) assert.ok(a.gap[i] <= a.gap[i - 1])
      near(answer, (1 + Math.cos(a.gap[48])) / 2)
      break
    default:
      assert.fail('No drawing check for ' + id)
  }
}
try {
  for (const item of experiments) {
    const src = read('examples/seeds/' + item.id + '.vey', 'utf8')
    const native = join(out, item.id)
    const release = compile(src)
    const browser = compile(src, { simd: false, metadata: false })
    const reader = frameReader(
      new WebAssembly.Module(browser.bytes),
      browser.manifest.arrays,
      browser.manifest.big,
    )
    const scene = scenes[item.id]
    assert.ok(scene.probe[0] >= item.min && scene.probe[0] <= item.max)
    for (let n = item.min; n <= item.max; n++) {
      const frame = reader(n)
      const expected = instantiate(release).call('main', n)
      assert.equal(frame.answer, expected, item.id + ' result at ' + n)
      assert.doesNotMatch(scene.caption(frame), /\b(?:NaN|undefined|Infinity)\b/)
      try {
        checkFrame(item.id, frame)
      } catch (err) {
        throw Error(item.id + ' at ' + n, { cause: err })
      }
      frames++
    }
    const demo = instantiate(release)
    demo.call('main')
    for (const chart of captureViews(demo).views) {
      assert.ok(chart.values.length > 0 && chart.values.every(row => row.every(Number.isFinite)))
      views++
    }
    const debug = compile(src, { debug: true, tests: true, fuel: 10000000 })
    const tests = debug.manifest.tests
    assert.ok(tests.length > 0, item.id)
    for (const t of tests) instantiate(debug).call(t.name)
    const main = release.manifest.functions.find(f => f.name === 'main')
    assert.ok(main.params.length === 1 && main.params[0].type === 'int')
    const n = main.params[0].default
    assert.ok(n >= item.min && n <= item.max)
    buildNative(src, native)
    for (const v of new Set([item.min, item.max, n, Math.round((item.min + item.max) / 2)])) {
      const answer = instantiate(release).call('main', v)
      const slow = instantiate(debug).call('main', v)
      const plain = Number(execFileSync(native, [String(v)], { encoding: 'utf8' }))
      const eq = (x, y) =>
        Number.isFinite(x) &&
        Math.abs(x - y) <=
          Math.max(1, Math.abs(y)) *
            (main.result === 'real' ? 1e-5 : main.result === 'double' ? 1e-11 : 0)
      assert.ok(
        eq(plain, answer) && eq(slow, answer),
        item.id + ' ' + v + ' ' + [plain, answer, slow],
      )
      pairs++
    }
    console.log(item.id, instantiate(release).call('main'))
  }
  console.log(
    experiments.length,
    'seeds,',
    pairs,
    'matching native, debug and optimised Wasm executions',
  )
  console.log(frames, 'illustrated Wasm inputs and', views, 'declared views checked')
} finally {
  rmSync(out, { recursive: true, force: true })
}
