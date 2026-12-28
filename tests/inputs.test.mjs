import test from 'node:test'
import assert from 'node:assert/strict'
import { preview, sweep } from '../web/lab/probes.mjs'
import { assertion } from '../web/lab/plot.mjs'
import { listings } from '../web/lab/build.mjs'
import { compile, instantiate } from '../src/index.mjs'
import { captureViews, readViews } from '../src/views.mjs'
import { parseArguments } from '../src/arguments.mjs'

test('all lesson previews run their actual programs, pinned observations compile as tests', () => {
  let checked = 0
  for (const sample of listings) {
    const report = preview(sample)
    if (sample.language === 'ts') {
      assert.equal(report, null)
      continue
    }
    if (report === null) {
      const vm = instantiate(
        compile(sample.source, {
          file: 'main.vey',
          fuel: 28000000,
          maxBytes: 16 * 1024 * 1024,
          simd: false,
        }),
      )
      assert.ok(vm.manifest.views?.length, sample.id + ' missing preview and declared charts')
      const entry = sample.entry || 'main'
      const values = (sample.args ?? '').trim().split(/[ ,]+/).filter(Boolean)
      vm.call(entry, ...parseArguments(vm.manifest, entry, values))
      const report = readViews(captureViews(vm))
      for (const [i, spec] of vm.manifest.views.entries()) {
        const chart = report.views[i]
        assert.equal(chart.title, spec.title)
        const channel = vm.arrays[spec.channels[0].key]
        assert.ok(chart.indices.length > 0)
        assert.deepEqual(
          chart.values[0],
          chart.indices.map(k => (Number.isFinite(channel[k]) ? channel[k] : null)),
        )
      }
      checked++
      continue
    }
    const selected = report.points[report.chosen]
    const code = assertion(report, report.chosen)
    if (sample.id === 'debug') {
      assert.equal(code, null)
      assert.match(selected.failure, /Line 8.*distance/)
      assert.equal(report.points[8].y, 36)
      continue
    }
    assert.equal(selected.failure, undefined, sample.id)
    assert(code)
    const vm = instantiate(compile(sample.source + '\n' + code, { tests: true, fuel: 28000000 }))
    vm.call(vm.manifest.tests.at(-1).name)
    checked++
  }
  assert.equal(checked, listings.filter(s => s.language !== 'ts' && s.id !== 'debug').length)
})

test('the compiler distinguishes view declarations from comments in lesson previews', () => {
  const text = 'pub fn main()->int=4'
  const comment = preview({ source: '// view "comment" = plot(data)\n' + text })
  assert.equal(comment.points[comment.chosen].y, 4)
  assert.equal(preview({ source: 'buffer data:int[8]\nview   "Chart"=plot(data)\n' + text }), null)
})
test('parameter sweeps isolate state, keep other inputs and report individual failures', () => {
  const text = `state offset = 0
pub fn main(n: int, step: int = 2) -> int {
    offset += 1
    return n / step + offset
}`
  const report = sweep(text, 'main', ['5', '-1'], { index: 1, from: -2, to: 2 })
  assert.deepEqual(
    report.points.map(p => p.y),
    [-1, -4, undefined, 6, 3],
  )
  assert.equal(report.chosen, 1)
  assert.equal(assertion(report, 2), null)
  assert.match(assertion(report, 3), /main\(5, 1\) == 6/)
  const vm = instantiate(compile(text + '\n' + assertion(report, 3), { tests: true }))
  vm.call(vm.manifest.tests.at(-1).name)
})
test('numeric bounds, booleans and nonfinite outputs are explicit', () => {
  const bit = sweep('pub fn decide(x: bool) -> bool = !x', 'decide', ['false'])
  assert.deepEqual(
    bit.points.map(p => p.y),
    [1, 0],
  )
  assert.match(assertion(bit, 0), /decide\(false\) == true/)
  const broken = sweep('pub fn main() -> real = 0.0 / 0.0', 'main', [])
  assert.match(broken.points[0].failure, /NaN/)
  assert.equal(assertion(broken, 0), null)
  const src = 'pub fn main(x: int = 0) -> int = x'
  assert.throws(() => sweep(src, 'main', [], { from: '-2147483649' }), /signed/)
  assert.throws(() => sweep(src, 'main', [], { index: 5 }), /parameter/)
  assert.throws(() => sweep(src, 'main', [], { from: 2, to: 1 }), /above/)
  const span = sweep(src, 'main', [], { from: -2147483648, to: 2147483647 })
  assert(span.points.length <= 34)
  assert.equal(span.points[0].y, -2147483648)
  assert.equal(span.points.at(-1).y, 2147483647)
  const d = sweep('pub fn main(x: double = 4) -> double = x', 'main', [], {
    from: -1.7e308,
    to: 1.7e308,
  })
  assert(d.points.every(p => Number.isFinite(p.y)))
})
