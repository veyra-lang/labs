import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync as read, mkdtempSync, writeFileSync as write } from 'node:fs'
import { createHash } from 'node:crypto'
import { compile, instantiate, format, load } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'
import { captureViews, viewsHTML } from '../src/views.mjs'
import { documentInfo } from '../src/language-service.mjs'
import { references } from '../src/reference.mjs'
import { guide } from '../src/guide.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const code = `const W=4
field trail[8]{x:real,y:double}
buffer bins:int[8]
pub fn main()->int {
    for i in 0..8 {
        trail[i].x = real(i)
        trail[i].y = double(i * i)
        bins[i] = i - 4
    }
    return bins[6]
}
`
const spec = `view "Path" = path(trail.x,trail.y)
view "Heights" = bars(bins)
view "Map" = heatmap(bins,W,2)
view "Scores" = plot(trail.y)
view "Points" = scatter(trail.x,trail.y)
`
test('views add only metadata to a release program and preserve typed sources', () => {
  const text = code + spec
  assert.deepEqual(
    compile(text, { metadata: false }).bytes,
    compile(code, { metadata: false }).bytes,
  )
  assert.deepEqual(compileC(text).code, compileC(code).code)
  const a = compile(text),
    b = compile(code)
  assert.deepEqual(a.manifest.footprint, b.manifest.footprint)
  assert.equal(instantiate(a.bytes).manifest.views.length, 5)
  assert.equal(load('pub fn main()->int { let view = 10 return view }').call('main'), 10)
  const vm = instantiate(a.bytes)
  assert.equal(vm.call('main'), 2)
  const data = captureViews(vm)
  assert.deepEqual(
    data.views.map(x => x.kind),
    ['path', 'bars', 'heatmap', 'plot', 'scatter'],
  )
  assert.deepEqual(data.views[2].grid, { width: 4, height: 2, rows: 2, columns: 4 })
  assert.deepEqual(data.views[1].values[0], [-4, -3, -2, -1, 0, 1, 2, 3])
  vm.arrays.bins.fill(3)
  assert.equal(data.views[2].values[0][0], -4)
  assert.equal(captureViews(vm).views[2].values[0][0], 3)
  vm.arrays['trail.y'][5] = NaN
  assert.equal(captureViews(vm).views[0].values[1][5], null)
  assert.equal(format(format(text)), format(text))
  assert.equal(load(guide('views').examples.views).manifest.views.length, 1)
  assert.equal(documentInfo(text).diagnostics.length, 0)
  assert.equal(references(text).get(text.indexOf('heatmap')).key, 'view.heatmap')
})

test('views reject mismatched lengths and do not reach private working storage', () => {
  const bad = [
    ['view "Q" = plot(missing)', 'V2406'],
    ['view "Q" = plot(trail)', 'V2406'],
    ['view "Q" = bars(trail.z)', 'V2406'],
    ['view "Q" = heatmap(bins,5,2)', 'V2408'],
    ['view "Q" = heatmap(bins,0,8)', 'V2408'],
    ['view "Q" = heatmap(bins,bins[0],1)', 'V2408'],
    ['view "Q" = chart(bins)', 'V2402'],
    ['view "   " = path(trail.x,trail.y)', 'V2404'],
    ['view "Q" = plot(bins) view "Q" = bars(bins)', 'V2405'],
    ['buffer times: real[4] view "Q" = path(times,bins)', 'V2407'],
    ['world Land[4,4,4] {air,rock} view "Q" = plot(Land_filled)', 'V2406'],
    ['net Brain[2] {4 tanh 1 sigmoid} view "Q" = plot(Brain.frozenBias)', 'V2406'],
    [Array.from({ length: 33 }, (_, i) => 'view "' + i + '"=plot(bins)').join('\n'), 'V2403'],
  ]
  for (const [suffix, diagnostic] of bad)
    assert.throws(
      () => compile(code + suffix),
      e => e.code === diagnostic,
      suffix,
    )
})

test('sampling wide or tall data respects the total point budget and includes endpoints', () => {
  for (const [width, height] of [
    [4, 4096],
    [4096, 4],
    [100, 100],
    [257, 1],
    [1, 257],
  ]) {
    const text = `buffer d: real[${width * height}]
view "Map" = heatmap(d,${width},${height})
view "Line" = plot(d)`
    const vm = load(text)
    const { views } = captureViews(vm, { maxPoints: 128 })
    assert(views.every(v => v.indices.length <= 64))
    for (const v of views) {
      assert(v.indices.every(i => i >= 0 && i < width * height))
      assert.equal(new Set(v.indices).size, v.indices.length)
    }
    assert.equal(views[1].indices.at(-1), width * height - 1)
    assert.throws(() => captureViews(vm, { maxPoints: 2 }))
  }
})
test('network, packet, volume and tensor channels expose their actual layouts', () => {
  const source = `net Model[2] { 3 tanh 1 sigmoid }
packet Input[11] { seq:int }
volume Rock[8,4,4] chunk 4 {air,clay}
tensor key[2,3]
view "Weights"=bars(Model.weights)
view "Bytes"=bars(Input.bytes)
view "Density"=heatmap(Rock.density,8,16)
view "Values"=heatmap(key,3,2)`
  const vm = load(source)
  assert.deepEqual(
    captureViews(vm).views.map(v => v.count),
    [9, 10, 128, 6],
  )
})
test('an offline report keeps authored text inert and signs only the viewer', async () => {
  const vm = load(`buffer a:int[8] view "</script><p id='bad'>text" = plot(a)`)
  const markup = await viewsHTML(captureViews(vm))
  assert(!markup.includes('<p id='))
  const js = markup.split('<script>').at(-1).split('</script>')[0]
  const expected = createHash('sha256').update(js).digest('base64')
  assert(markup.includes('sha256-' + expected))
  assert(!markup.includes('unsafe-eval'))
})
test('CLI views work offline and reject mistaken outputs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-views-')),
    p = join(dir, 'a.vey'),
    out = join(dir, 'a.html')
  write(p, code + spec)
  const run = (...options) =>
    spawnSync(process.execPath, ['src/cli.mjs', 'view', p, ...options], { encoding: 'utf8' })
  assert.equal(run('-o', out).status, 0)
  assert.match(read(out, 'utf8'), /veyra.views.1/)
  assert.equal(JSON.parse(run('--json').stdout).result, 2)
  assert.equal(run('-o', p).status, 1)
  assert.equal(read(p, 'utf8'), code + spec)
  assert.equal(run('--points', '47').status, 1)
  assert.equal(run('--strip').status, 1)
})
