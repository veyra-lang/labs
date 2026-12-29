import { readFileSync as read } from 'node:fs'
import {
  launch,
  makeRaster,
  assembly,
  scenarios,
  controlSource,
  draftSource,
  hash,
} from './fixture.mjs'
import assert from 'node:assert/strict'
const context = launch()
const rasterA = makeRaster(controlSource(), context),
  rasterB = makeRaster(draftSource(), context)
const sourceA = read('.tmp/skyloam-order/auto/original.html', 'utf8'),
  sourceB = read('.tmp/skyloam-order/auto/candidate.html', 'utf8')
function strip(html, s) {
  const str = Buffer.from(assembly(s).artifact.bytes).toString('base64')
  const parts = html.split(str)
  assert.equal(parts.length, 2, 'A single embedded CPU rasterizer expected')
  return parts.join('CPU_RASTER').replace(/'sha256-[A-Za-z0-9+/=]+'/g, "'hash'")
}
assert.equal(hash(strip(sourceA, controlSource())), hash(strip(sourceB, draftSource())))
const hashes = {
  baseline: hash(sourceA),
  candidate: hash(sourceB),
  sim: context.sim,
  world: context.world,
  paths: context.paths,
}
assert.equal(
  hashes.baseline,
  JSON.parse(read('.tmp/skyloam-order/pixels.json', 'utf8')).hashes.baseline,
)
const report = {
  hashes,
  blocks: context.blocks,
  terrainFaces: context.count,
  softwareBytes: [rasterA.api.memory.buffer.byteLength, rasterB.api.memory.buffer.byteLength],
  compiledBytes: [rasterA.bytes, rasterB.bytes],
  gameMemory: context.e.memory.buffer.byteLength,
  rasterWasm: [rasterA.wasm, rasterB.wasm],
  matchesOutsideRaster: true,
  cases: [],
}
const images = [0, 63, 149, 188, 216, 281, 405, 611, 787]
const captures = process.argv.includes('--extended')
  ? [
      ...scenarios,
      { tag: 'odd-aerial', args: [true, 747, 411, false, 0.74, 0.57] },
      { tag: 'narrow-pivot', args: [false, 319, 671, true, -2.14] },
      { tag: 'small-detail', args: [true, 201, 383, true, 2.77, 2.42] },
      { tag: 'close-look', args: [false, 681, 554, false, 1.36] },
    ]
  : scenarios
for (const { tag, args } of captures) {
  const [aerial, width, height] = args
  const vms = [rasterA, rasterB]
  vms.forEach(vm => vm.pose(...args))
  for (const tick of images) {
    const wave = context.waves[tick]
    vms.forEach(vm => vm.frame(wave))
    const audit = (key, vm) => {
      const view = vm.b[key].subarray(0, width * height)
      return Buffer.from(view.buffer, view.byteOffset, view.byteLength)
    }
    const row = {
      tag,
      width,
      height,
      tick,
      ...wave,
      ordered: !!(rasterB.api.broadView.value && wave.count >= 8192),
    }
    for (const key of ['submitted', 'visible', 'retired', 'tiny']) {
      assert.equal(rasterA.api[key].value, rasterB.api[key].value, key)
      row[key] = rasterB.api[key].value
    }
    const all = vm => vm.api.solid.value + vm.api.occluded.value + vm.api.tiny.value
    assert.equal(all(rasterA), all(rasterB))
    assert.equal(all(rasterB), row.visible)
    row.solid = vms.map(vm => vm.api.solid.value)
    row.occluded = vms.map(vm => vm.api.occluded.value)
    for (const key of ['depth', 'picture']) {
      const a = audit(key, rasterA),
        b = audit(key, rasterB)
      if (!a.equals(b)) {
        let count = 0
        for (let i = 0; i < width * height; i++)
          if (a.readUInt32LE(4 * i) !== b.readUInt32LE(4 * i)) count++
        throw Error([width, height, tick, key, count].join(' '))
      }
      row[key] = hash(b)
    }
    report.cases.push(row)
  }
}
report.comparedPixels = report.cases.reduce((s, r) => s + r.width * r.height, 0)
report.orderedFrames = report.cases.filter(r => r.ordered).length
assert.ok(report.orderedFrames > 0)
report.rejected = report.cases
  .filter(r => r.ordered)
  .reduce((n, r) => n + r.occluded[1] - r.occluded[0], 0)
if (!process.argv.includes('--extended'))
  assert.deepEqual(report, JSON.parse(read('.tmp/skyloam-order/pixels.json')))

console.log(
  report.cases.length,
  'cases,',
  report.comparedPixels,
  'identical color and depth values,',
  report.orderedFrames,
  'ordered,',
  report.rejected,
  'extra hidden-solid rejections',
  report.softwareBytes,
  report.compiledBytes,
)
for (const tag of ['wide-aerial', 'portrait-aerial']) {
  const v = report.cases.find(r => r.tag === tag && r.tick === 188)
  console.log(tag, v.count, v.active, v.visible, v.solid, v.occluded)
}
