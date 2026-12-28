import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { N, W, H } from '../gallery/parallax/geometry.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
mkdirSync('.tmp', { recursive: true })
const has = name => process.argv.includes('--' + name)
const cpu = has('cpu'),
  engine = has('webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin' && !cpu
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const page = await browser.newPage({ viewport: { width: 1120, height: 710 }, permissions: [] })
page.setDefaultTimeout(18000)
const troubles = []
page.on('pageerror', error => troubles.push(error.message))
page.on('console', message => {
  if (message.type() === 'error') troubles.push(message.text().slice(0, 120))
})
await page.addInitScript({ content: read('node_modules/axe-core/axe.min.js', 'utf8') })
await page.route('**/*', route => {
  const url = new URL(route.request().url())
  if (['data:', 'blob:', 'file:'].includes(url.protocol)) return route.continue()
  troubles.push('Unexpected request outside the local page')
  return route.abort()
})
const click = name => page.locator('#dp-' + name).click()
const snapshot = () => page.evaluate(() => window.sample.scene.snapshot())
const center = () => page.evaluate(() => window.sample.app.a['cell.depth'][72 * 256 + 128])
async function wait() {
  await page.waitForFunction(() => document.querySelector('#dp-frame')?.dataset.ready === 'true')
  await page.evaluate(
    () =>
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
}
async function set(name, value) {
  await page.locator('#dp-' + name).evaluate((el, n) => {
    el.value = String(n)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
  await wait()
}
async function audit() {
  const issues = await page.evaluate(async () => {
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return result.violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)])
  })
  if (issues.length) troubles.push(issues)
}
async function save(name) {
  const [file] = await Promise.all([page.waitForEvent('download'), click(name)])
  const buffer = read(await file.path())
  assert.ok(buffer.length > 500)
  return buffer
}
async function raster() {
  return page.evaluate(() => {
    const canvas = document.querySelector('#dp-frame canvas:not([hidden])')
    const scratch = document.createElement('canvas')
    scratch.width = canvas.width
    scratch.height = canvas.height
    const ctx = scratch.getContext('2d')
    ctx.drawImage(canvas, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let score = 0,
      holes = 0
    for (let i = 0; i < data.length; i += 4) {
      score = (Math.imul(score, 31) + data[i] + data[i + 1] * 7 + data[i + 2] * 257) >>> 0
      if (data[i] === 255 && data[i + 1] === 59 && data[i + 2] === 107) holes++
    }
    return { score, holes, w: canvas.width, h: canvas.height }
  })
}
async function visit(locale = 'en') {
  await page.goto(
    pathToFileURL(resolve('docs/d/parallax/index.html')).href +
      '?test=1&lang=' +
      locale +
      (cpu ? '&cpu=1' : ''),
  )
  await page.waitForFunction(() => window.sample)
  await page.evaluate(() => document.fonts.ready)
  await wait()
}
async function fit(w, h) {
  await page.setViewportSize({ width: w, height: h })
  await page.waitForTimeout(140)
  await wait()
  const errors = await page.evaluate(() =>
    ['header', '#tools', '#dp-shell', '#dp-panel', '#dp-stage', '.dp-tools'].filter(id => {
      const el = document.querySelector(id)
      return el.scrollWidth > el.clientWidth + 1
    }),
  )
  if (errors.length) troubles.push([w, h, errors])
}
try {
  await visit()
  assert.equal((await snapshot()).source, 'summit')
  if (cpu) assert.equal((await snapshot()).backend, 'Wasm')
  else if (engine === chromium) assert.equal((await snapshot()).backend, 'WebGL 2')
  await audit()
  if (has('cover')) await page.screenshot({ path: '.tmp/parallax.jpg', quality: 94 })
  const start = await raster()
  await click('original')
  await wait()
  assert.notEqual((await raster()).score, start.score)
  await click('original')
  await wait()
  await click('play')
  await page.waitForTimeout(400)
  const moving = await snapshot()
  assert.equal(moving.playing, true)
  await click('play')
  await set('x', 0.26)
  await click('mode2')
  await wait()
  const uncertainty = await raster()
  assert.ok(uncertainty.holes > 100)
  await page.screenshot({ path: '.tmp/parallax-uncertain.png' })
  await click('mode3')
  await wait()
  await page.screenshot({ path: '.tmp/parallax-mesh.png' })
  await page.selectOption('#dp-source', 'study')
  await page.waitForFunction(() => window.sample.scene.snapshot().source === 'study')
  await wait()
  await page.screenshot({ path: '.tmp/parallax-study.png' })
  const before = await center()
  await click('paint')
  const box = await page.locator('#dp-frame').boundingBox()
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await wait()
  const after = await center()
  assert.ok(after > before)
  await click('undo')
  await wait()
  assert.equal(await center(), before)
  await click('redo')
  await wait()
  assert.equal(await center(), after)
  await click('brush1')
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await wait()
  assert.ok((await center()) < after)
  await click('undo')
  await wait()
  await audit()
  const map = await save('depth')
  assert.equal(map.readUInt32BE(16), W)
  assert.equal(map.readUInt32BE(20), H)
  await click('done')
  const mesh = await save('ply')
  const header = mesh.subarray(0, 480).toString('ascii')
  assert.ok(header.includes('element vertex ' + 4 * N))
  assert.ok(header.includes('element face ' + 2 * N))
  const frame = await save('png')
  const info = await raster()
  assert.equal(frame.readUInt32BE(16), info.w)
  assert.equal(frame.readUInt32BE(20), info.h)
  await page.setInputFiles('#dp-image-file', {
    name: 'still.png',
    mimeType: 'image/png',
    buffer: frame,
  })
  await page.waitForFunction(() => window.sample.scene.snapshot().source === 'local')
  await wait()
  await page.selectOption('#dp-method', '2')
  await wait()
  assert.equal((await snapshot()).method, 2)
  await page.setInputFiles('#tools input[type=file]', {
    name: 'map.png',
    mimeType: 'image/png',
    buffer: map,
  })
  await page.waitForFunction(() => window.sample.scene.snapshot().method === 5)
  await wait()
  assert.ok(Math.abs((await center()) - after) <= 1 / 255)
  await click('help')
  await audit()
  await click('close')
  await visit('ru')
  for (const [w, h] of [
    [320, 680],
    [390, 844],
    [560, 770],
    [768, 980],
    [890, 485],
    [1440, 900],
  ]) {
    await fit(w, h)
    if (w === 390) {
      await audit()
      await page.screenshot({ path: '.tmp/parallax-phone.png' })
    }
  }
  assert.deepEqual(troubles, [])
  console.log(
    engine.name(),
    (await snapshot()).backend,
    'parallax passed',
    info,
    'flagged background pixels',
    uncertainty.holes,
  )
} catch (error) {
  console.log(JSON.stringify(troubles))
  await page.screenshot({ path: '.tmp/parallax-failure.png' })
  throw error
} finally {
  await browser.close()
}
