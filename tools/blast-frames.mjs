// Visible browser cadence, not a pure physics microbenchmark. Include the
// input handler, renderer and every frame up to the last flying fragment.
// No screenshots, clock overrides, forced graphics sync or discarded stalls.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, writeFileSync as write } from 'node:fs'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'
const args = process.argv.slice(2)
const root = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const software = args.includes('--software')
const aerial = args.includes('--aerial')
const engine = args.includes('--webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin' ? { channel: 'chromium' } : {}),
  ...(engine === chromium && (software || process.platform === 'darwin')
    ? { args: [software ? '--use-angle=swiftshader' : '--use-angle=metal'] }
    : {}),
})
const rounds = args.includes('--quick') ? 1 : 3
const failures = []
const summaries = []
const scenarios =
  engine === webkit
    ? [[390, 844, 2, 1]]
    : software
      ? [[360, 690, 1, 1], ...(args.includes('--wide') ? [[1440, 900, 1, 1]] : [])]
      : [
          [1440, 900, 1, 1],
          [390, 844, 3, 4],
          [320, 568, 2, 6],
        ]
const percentile = (v, p) => v[Math.ceil(p * v.length) - 1]
function stats(frames, clock = 0) {
  const values = frames.map(f => f[clock]).sort((a, b) => a - b)
  const elapsed = values.reduce((sum, v) => sum + v, 0)
  const q = p => Number(percentile(values, p).toFixed(2))
  return {
    frames: values.length,
    fps: +((values.length / elapsed) * 1000).toFixed(2),
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    max: q(1),
    over25: values.filter(v => v > 25).length,
    over50: values.filter(v => v > 50).length,
    peak: Math.max(...frames.map(f => f[1])),
    draws: Math.max(...frames.map(f => f[2])),
  }
}
async function measure([width, height, dpr, slowdown]) {
  const touch = width < 700
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: dpr,
  })
  page.on('pageerror', err => {
    console.error(err.message)
    failures.push(err.message)
  })
  page.on('console', m => {
    if (m.type() === 'error') failures.push(m.text())
  })
  if (engine === chromium && (slowdown !== 1 || software)) {
    const protocol = await page.context().newCDPSession(page)
    await protocol.send('Emulation.setCPUThrottlingRate', { rate: slowdown })
    await protocol.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 4 })
  }
  await page.goto(root + 'd/islands/index.html?test&lang=ru')
  await page.waitForFunction(() => window.sample)
  await page.locator('#shatter').click()
  await page.waitForFunction(() => !document.getElementById('blast-fire').disabled)
  const info = await page.evaluate(() => {
    const {
      scene,
      app: { e },
    } = sample
    const gl = scene.view.renderer.getContext()
    const device = scene.blast.device
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      graphics: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      threads: navigator.hardwareConcurrency,
      blocks: e.Land_solid.value,
      quality: scene.blast.level,
      pixels: [device.canvas.width, device.canvas.height],
      backend: device.backend,
    }
  })
  if (software) assert.equal(info.backend, 'raster')
  if (aerial) await page.locator('#blast-mode').click()
  console.log(width, height, '×', slowdown, info)
  const rows = await page.evaluate(
    async ({ rounds, quick, aerial }) => {
      const {
        app: { e },
        scene,
      } = sample
      const wait = () => new Promise(r => requestAnimationFrame(r))
      const fire = document.getElementById('blast-fire')
      const reset = document.getElementById('blast-undo')
      const rows = []
      for (let i = 0; i < rounds; i++) {
        if (i > 0) {
          reset.click()
          if (aerial) document.getElementById('blast-mode').click()
        }
        for (let k = 0; k < 12; k++) await wait()
        const steady = []
        const burst = []
        let last = await wait()
        let wall = performance.now()
        function add(arr, t) {
          const now = performance.now()
          arr.push([
            +(t - last).toFixed(3),
            e.airborne.value + e.moving.value,
            scene.blast.device.calls,
            e.Land_solid.value,
            scene.blast.level,
            +(now - wall).toFixed(3),
            scene.blast.device.submitted,
            e.moving.value ? e.birthCount.value : 0,
            scene.blast.device.backend === 'raster' ? 1 : 0,
          ])
          last = t
          wall = now
        }
        while (steady.length < (quick ? 55 : 130)) add(steady, await wait())
        const at = performance.now()
        fire.click()
        const call = performance.now() - at
        do {
          add(burst, await wait())
        } while (e.Land_solid.value + e.airborne.value + e.moving.value > 0 && burst.length < 2500)
        rows.push({
          steady,
          burst,
          call,
          launched: e.launched.value,
          broken: e.blastBroken.value,
          left: e.Land_solid.value,
        })
      }
      return rows
    },
    { rounds, quick: args.includes('--quick'), aerial },
  )
  for (const { burst, steady, call, broken, launched, left } of rows) {
    assert.equal(left, 0)
    assert.equal(broken, info.blocks)
    assert.equal(launched, info.blocks)
    assert.ok(launched > 0 && burst.length > 0 && steady.length > 0)
    assert.ok(burst.every(f => f[2] <= 7 && f[6] === f[7]))
    assert.equal(Math.max(...burst.map(f => f[6])), info.blocks)
    assert.equal(burst.at(-1)[1], 0)
    console.log(
      width,
      'input',
      call,
      'flying',
      launched,
      JSON.stringify({ steady: stats(steady), burst: stats(burst) }),
    )
  }
  const explosion = rows.flatMap(r => r.burst)
  // Report the busiest period separately so the empty tail of a long
  // trajectory cannot hide a slowdown during the initial release.
  const dense = explosion.filter(f => f[1] > info.blocks * 0.75)
  assert.ok(dense.length > 0)
  summaries.push({
    width,
    height,
    dpr,
    slowdown,
    ...info,
    rows,
    baseline: stats(rows.flatMap(r => r.steady)),
    explosion: stats(explosion),
    dense: stats(dense),
    callback: stats(explosion, 5),
    rasterFrames: explosion.filter(f => f[8]).length,
  })
  await page.close()
}
try {
  for (const scenario of scenarios)
    if (!args.includes('--small') || scenario[0] === 320) await measure(scenario)
  assert.deepEqual(failures, [])
  assert.ok(summaries.length > 0, 'No matching browser scenario')
  const file =
    args.find(s => s.startsWith('--file='))?.slice(7) ||
    '.tmp/blast/' +
      engine.name() +
      (software ? '-software' : '') +
      (aerial ? '-aerial' : '') +
      '-frames.json'
  mkdirSync('.tmp/blast', { recursive: true })
  write(
    file,
    JSON.stringify({
      browser: engine.name(),
      version: browser.version(),
      device: cpus()[0].model,
      rounds,
      software,
      aerial,
      samples: [
        'frameIntervalMs',
        'airborne',
        'drawCalls',
        'blocksRemaining',
        'quality',
        'callbackIntervalMs',
        'submitted',
        'launchedWhileActive',
        'softwareRenderer',
      ],
      summaries,
    }) + '\n',
  )
} finally {
  await browser.close()
}
