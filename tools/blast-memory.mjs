// An instrumented deterministic replay. Run blast-frames.mjs separately
// for real animation cadence without buffer readbacks or synthetic time.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { observeShards, memorySnapshot, verifyEveryCell } from './lib/blast-verification.mjs'

const args = process.argv.slice(2)
const software = args.includes('--software')
const engine = args.includes('--webkit') ? webkit : chromium
const base = args.find(arg => /^https?:/.test(arg)) || pathToFileURL(resolve('docs')).href + '/'
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin' ? { channel: 'chromium' } : {}),
  ...(engine === chromium && (software || process.platform === 'darwin')
    ? { args: [software ? '--use-angle=swiftshader' : '--use-angle=metal'] }
    : {}),
})
const tag = engine.name() + (software ? '-software' : '')
const file =
  args.find(arg => arg.startsWith('--file='))?.slice(7) || '.tmp/blast/' + tag + '-memory.json'
const errors = []
const phases = []
const runs = []

// Read at a frozen simulation tick before comparing an identical new frame.
async function restoreGraphics(page) {
  return page.evaluate(async () => {
    const { scene, draw } = sample
    const { renderer } = scene.view
    const gl = renderer.getContext()
    const ext = gl.getExtension('WEBGL_lose_context')
    if (!ext) return null
    function frame() {
      draw(0)
      const width = gl.drawingBufferWidth,
        height = gl.drawingBufferHeight
      const pixels = new Uint8Array(width * height * 4)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const before = frame()
    const { e } = sample.app
    const age = e.blastAge.value
    const total = e.birthCount.value
    const event = name =>
      new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error('Missing ' + name)), 8000)
        gl.canvas.addEventListener(
          name,
          () => {
            clearTimeout(timeout)
            resolve()
          },
          { once: true },
        )
      })
    const lost = event('webglcontextlost')
    ext.loseContext()
    await lost
    draw(1 / 60)
    if (!renderer.lost || e.blastAge.value !== age || e.birthCount.value !== total)
      throw Error('A lost display advanced the blast')
    await new Promise(resolve => setTimeout(resolve, 120))
    const restored = event('webglcontextrestored')
    ext.restoreContext()
    await restored
    const after = frame()
    if (renderer.lost || before.length !== after.length) throw Error('Display did not recover')
    let different = 0,
      maximum = 0
    for (let i = 0; i < before.length; i++)
      if (before[i] !== after[i]) {
        different++
        maximum = Math.max(maximum, Math.abs(before[i] - after[i]))
      }
    const data = window.readShards()
    if (data.at(-1)?.instances !== total) throw Error('Missing stream after restoration')
    return { total, testedBytes: before.length, different, maximum }
  })
}

try {
  const page = await browser.newPage({
    viewport: { width: 968, height: 610 },
    deviceScaleFactor: 1,
  })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(observeShards)
  const url = base + 'd/islands/index.html?capture'
  const response = await page.goto(url)
  const html = url.startsWith('file:')
    ? readFileSync(resolve('docs/d/islands/index.html'))
    : await response.body()
  const pageSha256 = createHash('sha256').update(html).digest('hex')
  await page.waitForFunction(() => window.sample)
  async function inspect(name) {
    const data = await page.evaluate(memorySnapshot)
    assert.equal(data.error, 0, name + ' WebGL status')
    assert.equal(data.bufferCount, data.counters.buffers)
    phases.push({ name, ...data })
    return data
  }
  const initial = await inspect('title')
  await page.evaluate(() => {
    window.initialWorld = sample.app.a.Land_cells.slice()
  })
  await page.locator('#shatter').click()
  await page.locator('#blast-fire:enabled').waitFor()
  const reserved = await inspect('armed')
  const backend = await page.evaluate(() => sample.scene.blast.device.backend)
  if (software) assert.equal(backend, 'raster')
  assert.equal(initial.blocks, 78263)
  assert.equal(reserved.blocks, initial.blocks)
  assert.ok(reserved.backupBytes > 0)
  assert.ok(reserved.trajectoryCapacity >= initial.blocks * 8)
  assert.ok(reserved.pendingCapacity >= initial.blocks * 12)
  await page.evaluate(() => {
    window.reserved = sample.app.e.memory.buffer
    window.readShards()
  })
  const checksum = await page.evaluate(async () => {
    const data = new Uint8Array(await crypto.subtle.digest('SHA-256', initialWorld))
    return Array.from(data, b => b.toString(16).padStart(2, '0')).join('')
  })
  const repeats = args.includes('--quick') ? 1 : 3
  let recovery
  for (let i = 0; i < repeats; i++) {
    if (i) {
      await page.locator('#blast-undo').click()
      await page.evaluate(() => {
        sample.draw(0)
        window.readShards()
      })
      const reset = await inspect('restored-' + (i + 1))
      assert.equal(reset.gameBytes, reserved.gameBytes)
      assert.equal(reset.blocks, initial.blocks)
    }
    await page.locator('#blast-fire:enabled').click()
    const run = await page.evaluate(() => {
      const {
        app: { e },
        scene: { blast },
      } = sample
      const total = e.Land_solid.value
      const rows = []
      let previous = 0
      for (let i = 0; i < 420; i++) {
        sample.draw(1 / 60)
        const n = e.birthCount.value
        if (
          n !== e.blastBroken.value ||
          n + e.Land_solid.value !== total ||
          n !== e.moving.value + e.fallen.value ||
          e.memory.buffer !== window.reserved
        )
          throw Error('Invalid trajectory count or growth at tick ' + i)
        const streams = window.readShards()
        const actual = e.moving.value ? n : 0
        if (blast.device.submitted !== actual) throw Error('Missing submission at tick ' + i)
        if (blast.device.backend === 'webgl') {
          if (streams.length !== +(actual > 0) || (actual && streams[0].instances !== actual))
            throw Error('Incorrect indexed cube draw at tick ' + i)
          if (actual) {
            const uploads = streams[0].transfers
            const expected = (n - previous) * 8
            if (
              uploads.length !== +(expected > 0) ||
              (expected && (uploads[0][0] !== previous * 8 || uploads[0][1] !== expected))
            )
              throw Error(
                'Incorrect trajectory upload ' + JSON.stringify({ i, previous, n, uploads }),
              )
          }
        }
        rows.push([i, n, e.moving.value, e.Land_solid.value, streams[0]?.transfers[0]?.[1] ?? 0])
        previous = n
        if (n === total) {
          if (!e.moving.value) throw Error('No active bodies at release')
          return { rows, flightBytes: streams[0]?.bytes ?? 0 }
        }
      }
      throw Error('Release did not finish')
    })
    const peak = await inspect('released-' + (i + 1))
    const cells = await page.evaluate(verifyEveryCell)
    assert.equal(
      cells.reduce((a, b) => a + b, 0),
      initial.blocks,
    )
    assert.equal(peak.launched, initial.blocks)
    assert.equal(peak.gameBytes, reserved.gameBytes)
    assert.equal(peak.backupBytes, reserved.backupBytes)
    assert.equal(peak.bufferBytes, reserved.bufferBytes)
    assert.equal(peak.bufferCount, reserved.bufferCount)
    assert.equal(peak.softwareBytes, reserved.softwareBytes)
    if (backend === 'webgl') {
      assert.equal(run.flightBytes, reserved.trajectoryCapacity)
      assert.equal(
        run.rows.reduce((sum, row) => sum + row[4], 0),
        peak.trajectoryUsed,
      )
      if (i === repeats - 1 && !args.includes('--no-loss')) {
        recovery = await restoreGraphics(page)
        if (recovery) assert.equal(recovery.different, 0)
      }
    } else assert.ok(peak.softwareBytes > 0)
    const end = await page.evaluate(() => {
      const {
        app: { e },
        scene,
      } = sample
      for (let t = 0; t < 1200 && e.moving.value; t++) scene.update(1 / 60)
      sample.draw(0)
      return e.memory.buffer === window.reserved && e.fallen.value === e.birthCount.value
    })
    assert.ok(end)
    const empty = await inspect('empty-' + (i + 1))
    assert.equal(empty.moving, 0)
    assert.equal(empty.blocks, 0)
    assert.equal(empty.retired, initial.blocks)
    runs.push({ ...run, cells })
  }
  await page.locator('#blast-out').click()
  const intact = await page.evaluate(() => {
    sample.draw(0)
    return sample.app.a.Land_cells.every((v, i) => v === window.initialWorld[i])
  })
  assert.ok(intact)
  await inspect('returned')
  const released = await page.evaluate(() => {
    sample.scene.blast.dispose()
    sample.scene.view.dispose()
    return { ...sample.scene.view.renderer.info.memory }
  })
  for (const key of ['buffers', 'programs', 'textures', 'targets']) assert.equal(released[key], 0)
  assert.deepEqual(errors, [])
  mkdirSync('.tmp/blast', { recursive: true })
  const report = {
    pageSha256,
    engine: engine.name(),
    version: browser.version(),
    backend,
    seed: 902,
    checksum,
    columns: ['tick', 'launched', 'moving', 'remaining', 'uploadedBytes'],
    phases,
    runs,
    recovery,
    released,
    intact,
  }
  writeFileSync(file, JSON.stringify(report, null, 2) + '\n')
  console.log(
    tag,
    backend,
    initial.gameBytes,
    reserved.gameBytes,
    initial.blocks,
    recovery,
    'checked',
    repeats,
  )
} finally {
  await browser.close()
}
