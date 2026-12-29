// Real browser callbacks from two self-contained local pages with matched settings.
// Run the fixed-state image checks separately. No timed frame is read back.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const mode = process.argv[2]
assert.ok(['auto', 'high', 'low'].includes(mode), 'Choose auto, high or low.')
const out = process.argv[3]
assert.ok(out, 'Choose an empty output directory.')
const rounds = 2
const profiles = [
  { view: 'aerial', width: 1440, height: 900 },
  { view: 'close', width: 360, height: 690 },
  { view: 'aerial', width: 360, height: 690 },
  { view: 'close', width: 1440, height: 900 },
].filter(p => mode === 'auto' || p.width === 1440)
const metric = [
  'requestAnimationFrame elapsed ms',
  'callback elapsed ms',
  'launched',
  'moving',
  'retired',
  'remaining',
  'submitted',
  'level',
  'width',
  'height',
  'age',
  'liveGameBytes',
  'drawCalls',
]
const sources = {
  original: '.tmp/skyloam-order/' + mode + '/original.html',
  candidate: '.tmp/skyloam-order/' + mode + '/candidate.html',
}
const sha = file => createHash('sha256').update(read(file)).digest('hex')
const pages = { original: sha(sources.original), candidate: sha(sources.candidate) }
assert.notEqual(pages.original, pages.candidate)
mkdirSync(out)
const failures = []
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--use-angle=swiftshader'],
})
function summarize(values) {
  const n = values.length
  assert.ok(n > 0)
  const sorted = values.slice().sort((a, b) => a - b)
  const elapsed = values.reduce((sum, v) => sum + v, 0)
  const q = p => sorted[Math.ceil(p * n) - 1]
  return {
    frames: n,
    elapsedMs: +elapsed.toFixed(3),
    fps: +((n * 1000) / elapsed).toFixed(3),
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    max: q(1),
    over16_7: values.filter(x => x > 16.7).length,
    over25: values.filter(x => x > 25).length,
    over50: values.filter(x => x > 50).length,
  }
}
function statistics(records) {
  const frames = records.filter(f => f.length)
  return {
    raf: summarize(frames.map(f => f[0])),
    wall: summarize(frames.map(f => f[1])),
    minPixels: Math.min(...frames.map(f => f[8] * f[9])),
    maxPixels: Math.max(...frames.map(f => f[8] * f[9])),
    sizeCounts: frames.reduce((r, f) => {
      const key = f[8] + 'x' + f[9]
      r[key] = 1 + (r[key] || 0)
      return r
    }, {}),
  }
}
async function run(profile, key, round, position) {
  const { width, height, view } = profile
  const tag = round + '-' + position + '-' + key + '-' + view + '-' + width
  const started = new Date().toISOString()
  const context = await browser.newContext({
    offline: true,
    viewport: { width, height },
    hasTouch: width < 700,
    isMobile: width < 700,
    deviceScaleFactor: 1,
  })
  const p = await context.newPage()
  p.on('pageerror', e => failures.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error') failures.push(m.text().slice(-600))
  })
  await p.route(/^https?:/, r => {
    failures.push('Unexpected request')
    return r.abort()
  })
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  await cdp.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 4 })
  await p.goto(pathToFileURL(resolve(sources[key])).href + '?test')
  await p.waitForFunction(() => window.sample)
  await p.locator('#shatter').click()
  await p.locator('#blast-fire:enabled').waitFor()
  if (view === 'aerial') await p.locator('#blast-mode').click()
  const info = await p.evaluate(() => {
    const {
        scene,
        app: { e },
      } = sample,
      device = scene.blast.device
    return {
      backend: device.backend,
      width: device.canvas.width,
      height: device.canvas.height,
      game: e.memory.buffer.byteLength,
      software: device.softwareBytes,
      blocks: e.Land_solid.value,
      overview: document.getElementById('blast-mode').textContent === 'Close up',
      dpr: devicePixelRatio,
    }
  })
  assert.equal(info.backend, 'raster')
  assert.equal(info.blocks, 78263)
  assert.equal(info.overview, view === 'aerial')
  const measured = await p.evaluate(async () => {
    const wait = () => new Promise(resolve => requestAnimationFrame(resolve))
    const {
      app: { e },
      scene,
    } = sample
    const fire = document.getElementById('blast-fire')
    const steady = [],
      active = []
    for (let i = 0; i < 12; i++) await wait()
    let last = await wait(),
      wall = performance.now()
    const sampleFrame = (arr, stamp) => {
      const now = performance.now(),
        device = scene.blast.device
      arr.push([
        +(stamp - last).toFixed(3),
        +(now - wall).toFixed(3),
        e.birthCount.value,
        e.moving.value,
        e.fallen.value,
        e.Land_solid.value,
        device.submitted,
        scene.blast.level,
        device.canvas.width,
        device.canvas.height,
        e.blastAge.value,
        e.memory.buffer.byteLength,
        device.calls,
      ])
      last = stamp
      wall = now
    }
    for (let i = 0; i < 130; i++) sampleFrame(steady, await wait())
    const before = performance.now()
    fire.click()
    const call = performance.now() - before
    do {
      sampleFrame(active, await wait())
    } while (e.Land_solid.value + e.airborne.value + e.moving.value > 0 && active.length < 3000)
    return {
      steady,
      active,
      call,
      launched: e.launched.value,
      broken: e.blastBroken.value,
      left: e.Land_solid.value,
    }
  })
  const { steady, active } = measured
  const dense = active.filter(f => f[3] > 0.75 * info.blocks)
  assert.equal(measured.launched, info.blocks)
  assert.equal(measured.broken, info.blocks)
  assert.equal(measured.left, 0)
  assert.equal(steady.length, 130)
  assert.ok(active.length < 3000 && dense.length > 0)
  assert.equal(active.at(-1)[3], 0)
  assert.equal(active.at(-1)[4], info.blocks)
  assert.equal(Math.max(...active.map(f => f[6])), info.blocks)
  for (const f of [...steady, ...active]) {
    assert.equal(f[2] + f[5], info.blocks)
    assert.equal(f[3] + f[4], f[2])
    assert.equal(f[6], f[3] ? f[2] : 0)
    assert.equal(f[11], info.game)
    assert.equal(f[12], 1)
    assert.ok(f[8] > 0 && f[9] > 0)
  }
  await p.locator('#blast-undo').click()
  const reset = await p.evaluate(() => [
    sample.app.e.Land_solid.value,
    sample.app.e.birthCount.value,
    sample.app.e.memory.buffer.byteLength,
  ])
  assert.deepEqual(reset, [info.blocks, 0, info.game])
  assert.deepEqual(failures, [])
  await context.close()
  const result = {
    tag,
    started,
    finished: new Date().toISOString(),
    round,
    position,
    key,
    profile,
    pageSha256: pages[key],
    info,
    steady: statistics(steady),
    active: statistics(active),
    dense: statistics(dense),
    reset,
  }
  write(
    resolve(out, tag + '.json'),
    JSON.stringify({ result, columns: metric, measured }, null, 0) + '\n',
    { flag: 'wx' },
  )
  console.log(
    tag,
    'dense FPS',
    result.dense.raf.fps,
    'active FPS',
    result.active.raf.fps,
    'p99',
    result.active.raf.p99,
    result.active.sizeCounts,
  )
  return result
}
const runs = [],
  summary = {
    rounds,
    profiles,
    pages,
    version: browser.version(),
    started: new Date().toISOString(),
    method:
      'Fresh offline Chromium context, software renderer, one browser, a complete launch per run using the ' +
      mode +
      ' profile, 12 warm-up callbacks, 130 idle intervals and all intervals through the last block. Dense means more than 75 percent in flight. No timing readbacks, artificial frame delay, or excluded stalls.',
    runs,
  }
try {
  for (let round = 0; round < rounds; round++) {
    const order = round % 2 ? profiles.slice().reverse() : profiles
    for (const p of order) {
      const flip = (profiles.indexOf(p) + round) % 2
      const names = flip ? ['candidate', 'original'] : ['original', 'candidate']
      for (let j = 0; j < names.length; j++) {
        runs.push(await run(p, names[j], round + 1, j + 1))
        write(resolve(out, 'progress.json'), JSON.stringify(summary, null, 2))
      }
    }
  }
  summary.finished = new Date().toISOString()
  write(resolve(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' })
} finally {
  await browser.close()
}
