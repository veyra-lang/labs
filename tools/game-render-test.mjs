// Keep display quality and loss tests separate from the unmodified FPS
// sample. Synthetic pressure here checks the response of the policy only.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const args = process.argv.slice(2)
const browserType = args.includes('--webkit') ? webkit : chromium
const browser = await browserType.launch({
  headless: true,
  ...(browserType === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const base = args.find(arg => arg.startsWith('http')) || pathToFileURL(resolve('docs')).href + '/'
const out = '.tmp/game-display/' + browserType.name()
mkdirSync(out, { recursive: true })
const errors = []

function sampleDisplay(pressure) {
  const view = window.demo?.view ?? window.sample.scene.view
  const { display, renderer } = view
  const gl = renderer.getContext()
  if (pressure !== null) {
    for (let i = 0; i < 2000 && display.pressure !== pressure; i++)
      if (pressure) display.observe(34, 2, 32)
      else display.observe(12, 1, 2)
  }
  if (window.demo) demo.draw()
  else window.sample.draw(0)
  return {
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    pressure: display.pressure,
    shadows: display.shadows,
    mode: display.mode,
    error: gl.getError(),
    density: window.demo?.sim.density,
    points: renderer.info.render.points,
    triangles: renderer.info.render.triangles,
    ...renderer.info.memory,
  }
}

async function race(page) {
  const settings = []
  for (const [quality, count] of [
    ['low', 16384],
    ['medium', 262144],
    ['high', 1048576],
    ['auto', 65536],
  ]) {
    await page.locator('#settings').click()
    await page.locator('#quality').selectOption(quality)
    await page.locator('#density').selectOption(String(count))
    await page.locator('#applySettings').click()
    const result = await page.evaluate(sampleDisplay, null)
    assert.equal(result.error, 0)
    assert.equal(result.density, count)
    assert.ok(result.points >= count, 'Every particle has reached a submitted draw')
    if (quality === 'low')
      assert.ok(result.width * result.height <= 962000 && result.mode === 'fast')
    if (quality === 'medium') assert.ok(result.width * result.height <= 1702000)
    if (quality === 'high') assert.equal(result.mode, 'sharp')
    if (quality === 'high' || quality === 'auto')
      assert.deepEqual([result.width, result.height], [2048, 1280])
    settings.push(result)
  }
  // The same live program powers both the race and the repeatable lesson.
  await page.locator('#code').click()
  await page.locator('#snippet').selectOption('comet')
  const source = await page.locator('#source').inputValue()
  assert.match(source, /172\.0/)
  await page.locator('#run').click()
  await page.waitForFunction(value => demo.sim.profile === value, source)
  await page.locator('[data-tab=study]').click()
  await page.getByText(/applied model flew farther/i).waitFor()
  await page.locator('#closeLab').click()
  return settings
}
async function recover(page) {
  return page.evaluate(async () => {
    const { view, draw, sim } = demo
    const gl = view.renderer.getContext()
    const extension = gl.getExtension('WEBGL_lose_context')
    if (!extension) return null
    function picture() {
      draw()
      const x = gl.drawingBufferWidth,
        y = gl.drawingBufferHeight
      const pixels = new Uint8Array(4 * x * y)
      gl.readPixels(0, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const before = picture(),
      distance = sim.state.distance
    const event = type =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error(type)), 8000)
        gl.canvas.addEventListener(
          type,
          () => {
            clearTimeout(timer)
            resolve()
          },
          { once: true },
        )
      })
    const lost = event('webglcontextlost')
    extension.loseContext()
    await lost
    demo.advance(0.1)
    if (sim.state.distance !== distance || !view.renderer.lost)
      throw Error('Flight advanced with no display')
    await new Promise(resolve => setTimeout(resolve, 130))
    const restored = event('webglcontextrestored')
    extension.restoreContext()
    await restored
    const after = picture()
    let different = 0
    for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) different++
    return { testedBytes: before.length, different, error: gl.getError() }
  })
}
async function exercise(game) {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 640 },
    deviceScaleFactor: 2,
  })
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('request', req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(base)) errors.push('Unexpected request')
  })
  page.setDefaultTimeout(13000)
  try {
    await page.goto(base + game + '/index.html?capture&lang=zz')
    await page.waitForFunction(() => window.demo || window.sample)
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    const first = await page.evaluate(sampleDisplay, null)
    assert.equal(first.error, 0)
    assert.deepEqual([first.width, first.height], [2048, 1280])
    assert.ok(first.triangles > 1000 && first.workspace > 0)
    const name = game.split('/').at(-1)
    await page.screenshot({ path: out + '/' + name + '-native.png' })
    const constrained = await page.evaluate(sampleDisplay, 4)
    assert.equal(constrained.pressure, 4)
    assert.ok(constrained.width < first.width)
    assert.equal(constrained.error, 0)
    const restored = await page.evaluate(sampleDisplay, 0)
    assert.equal(restored.pressure, 0)
    assert.deepEqual([restored.width, restored.height], [first.width, first.height])
    assert.equal(restored.error, 0)
    let recovery, presets
    if (game === 'play') {
      recovery = await recover(page)
      if (recovery) assert.deepEqual([recovery.different, recovery.error], [0, 0])
      presets = await race(page)
    } else {
      await page.locator('#shatter').click()
      const blast = await page.evaluate(() => {
        for (let i = 0; i < 128; i++) sample.scene.update(1 / 30)
        sample.draw(0)
        const { device, level } = sample.scene.blast
        return [device.backend, device.canvas.width, device.canvas.height, level]
      })
      // A stable 30 Hz display with no measured GPU load keeps its detail.
      if (blast[0] === 'webgl') assert.deepEqual(blast.slice(1), [2048, 1280, 3])
      await page.locator('#blast-out').click()
    }
    const released = await page.evaluate(() => {
      const view = window.demo?.view ?? window.sample.scene.view
      window.sample?.scene.blast.dispose()
      view.dispose()
      return view.renderer.info.memory
    })
    for (const key of ['buffers', 'programs', 'textures', 'targets']) assert.equal(released[key], 0)
    assert.deepEqual(errors, [])
    writeFileSync(
      out + '/' + name + '.json',
      JSON.stringify({ first, constrained, restored, recovery, presets, released }, null, 2) + '\n',
    )
    console.log(name, first.width, constrained.width, restored.width, recovery ?? 'scene ready')
  } catch (error) {
    await page.screenshot({ path: out + '/error.png' }).catch(() => {})
    console.error(errors)
    throw error
  } finally {
    await page.close()
  }
}
try {
  await exercise('d/islands')
  await exercise('play')
} finally {
  await browser.close()
}
