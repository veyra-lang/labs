import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { buildFractalShaders } from './fractal-compiler.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
mkdirSync('.tmp', { recursive: true })
const has = name => process.argv.includes('--' + name)
const cpu = has('cpu'),
  single = has('single')
const engine = has('webkit') ? webkit : chromium
const problems = []
buildFractalShaders({ check: true })
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin' && !cpu
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const ctx = await browser.newContext({ viewport: { width: 1120, height: 710 }, permissions: [] })
await ctx.addInitScript({ content: read('node_modules/axe-core/axe.min.js', 'utf8') })
await ctx.addInitScript(
  ({ cpu, single }) => {
    if (cpu) {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        return name === 'webgl2' ? null : original.call(this, name, ...args)
      }
    }
    if (single) Object.defineProperty(window, 'Worker', { value: undefined })
    window.addEventListener('securitypolicyviolation', () => (window.fractalCSP = true))
  },
  { cpu, single },
)
const label = (cpu ? 'cpu-' : '') + engine.name()
const pages = process.argv.filter(arg => ['coral', 'bulb'].includes(arg))
try {
  for (const id of pages.length ? pages : ['coral', 'bulb']) await run(id)
  assert.deepEqual(problems, [])
  console.log('Fractal checks passed', label)
} finally {
  await browser.close()
}

async function run(id) {
  const page = await ctx.newPage()
  const check = async name => page.locator('#' + name).click()
  page.setDefaultTimeout(25000)
  page.on('pageerror', err => problems.push([id, err.message]))
  page.on('console', message => {
    if (message.type() === 'error') problems.push([id, message.text().slice(0, 200)])
  })
  async function visit(locale = 'en') {
    await page.goto(
      pathToFileURL(resolve('docs/d/' + id + '/index.html')).href + '?test=1&lang=' + locale,
    )
    await page.waitForFunction(() => window.sample)
    await page.evaluate(() => document.fonts.ready)
    await ready()
  }
  async function ready() {
    await page.waitForFunction(() => document.querySelector('#fr-view').dataset.state === 'ready')
    return page.evaluate(() => window.sample.scene.metrics)
  }
  const parameters = () => page.evaluate(() => window.sample.scene.snapshot().parameters)
  async function audit() {
    const issues = await page.evaluate(async () => {
      const results = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
      return results.violations.map(v => [v.id, v.nodes.slice(0, 6).map(n => n.target)])
    })
    if (issues.length) problems.push([id, issues])
  }
  async function fit(width, height) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(100)
    await ready()
    const issues = await page.evaluate(() => {
      const keys = ['header', '#tools', '#extra', '#fr-view', '#fb-model']
      return keys
        .map(k => [k, document.querySelector(k)])
        .filter(([, el]) => el && el.scrollWidth > el.clientWidth + 1)
        .map(([k, el]) => [k, el.scrollWidth, el.clientWidth])
    })
    if (issues.length) problems.push([id, width, height, issues])
  }
  async function file(key) {
    const [download] = await Promise.all([page.waitForEvent('download'), check(key)])
    return read(await download.path())
  }
  async function png() {
    const bytes = await file('fr-png')
    assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    const image = await page.evaluate(async body => {
      const display = document.querySelector('#fr-view canvas:not([hidden])')
      const img = new Image()
      img.src = 'data:image/png;base64,' + body
      await img.decode()
      const canvas = document.createElement('canvas')
      const w = (canvas.width = display.width),
        h = (canvas.height = display.height)
      const g = canvas.getContext('2d', { willReadFrequently: true })
      g.drawImage(display, 0, 0)
      const actual = g.getImageData(0, 0, w, h).data
      g.clearRect(0, 0, w, h)
      g.drawImage(img, 0, 0)
      const saved = g.getImageData(0, 0, w, h).data
      let errors = 0,
        min = 255,
        max = 0
      for (let i = 0; i < saved.length; i++) {
        if (saved[i] !== actual[i]) errors++
        if (i % 4 === 0) {
          min = Math.min(min, saved[i])
          max = Math.max(max, saved[i])
        }
      }
      return {
        errors,
        width: w,
        height: h,
        sameSize: w === img.naturalWidth && h === img.naturalHeight,
        contrast: max - min,
      }
    }, bytes.toString('base64'))
    assert.equal(image.errors, 0)
    assert.ok(image.sameSize && image.contrast > 55)
    return image
  }
  async function saved() {
    const buffer = await file('fr-save')
    const data = JSON.parse(buffer)
    assert.equal(data.scene, id)
    assert.deepEqual(data.parameters, await parameters())
    const upload = page.locator('#tools input[type=file]')
    const load = data =>
      upload.setInputFiles({
        name: 'frame.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data)),
      })
    await check('restart')
    await ready()
    const changed = await parameters()
    assert.notDeepEqual(data.parameters, changed)
    await load({
      ...data,
      parameters: { ...data.parameters, ...(id === 'coral' ? { map: [0, 0, 0] } : { power: 5 }) },
    })
    await page.waitForSelector('#message:visible')
    assert.deepEqual(await parameters(), changed)
    await load(data)
    await page.waitForFunction(
      snapshot => JSON.stringify(window.sample.scene.snapshot()) === JSON.stringify(snapshot),
      data,
    )
    await ready()
    assert.deepEqual(await parameters(), data.parameters)
  }
  async function compare() {
    await check('fr-compare')
    await page.waitForFunction(
      () => !/Comparing frames/.test(document.getElementById('fr-result').textContent),
    )
    const result = await page.evaluate(() => window.sample.scene.measurement)
    if (cpu) assert.equal(result, null)
    else if (result) {
      assert.ok(result.equivalent && result.gl > 0 && result.wasm > 0)
      assert.equal(result.rounds, 5)
    } else if (engine === chromium) throw Error('Missing WebGL comparison')
    console.log(id, 'comparison', result)
    await check('fr-close')
    await ready()
  }
  try {
    await visit()
    const first = await ready()
    if (cpu) assert.equal(first.path, 'wasm')
    if (single) assert.equal(first.workers, 0)
    assert.equal(await page.evaluate(() => window.fractalCSP), undefined)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(200)
    if (has('cover')) await page.screenshot({ path: '.tmp/fractal-' + id + '.jpg', quality: 94 })
    await audit()
    console.log(id, 'initial', first.path, await png())
    await compare()
    const box = await page.locator('#fr-view').boundingBox()
    const original = await parameters()
    if (id === 'coral') {
      await page.mouse.click(box.x + box.width * 0.36, box.y + box.height * 0.42)
      const changed = await parameters()
      assert.notDeepEqual(changed.point, original.point)
      await check('ca-julia')
      await ready()
      assert.equal((await parameters()).active, 1)
      assert.deepEqual((await parameters()).point, changed.point)
      const inset = await page.locator('#ca-inset').boundingBox()
      await page.mouse.click(inset.x + inset.width * 0.47, inset.y + inset.height * 0.33)
      await ready()
      assert.notDeepEqual((await parameters()).point, changed.point)
      await page.selectOption('#ca-scene', '2')
      const deep = await ready()
      assert.equal(deep.quality, 2)
      assert.equal(deep.path, 'wasm')
      assert.ok((await parameters()).map[2] < 1e-8)
      await check('ca-in')
      await ready()
      await check('ca-p2')
      await ready()
      await page.screenshot({ path: '.tmp/fractal-' + id + '-deep-' + label + '.png' })
      await check('ca-position')
      await page.fill('#ca-field0', '0.125')
      await page.fill('#ca-field1', '0.5')
      await page.fill('#ca-field2', '1.75')
      await check('ca-apply')
      await ready()
      assert.deepEqual((await parameters()).map, [0.125, 0.5, 1.75])
    } else {
      await check('fb-p6')
      await ready()
      assert.equal((await parameters()).power, 6)
      await check('fb-fly')
      await ready()
      const before = (await parameters()).eye
      await page.keyboard.down('w')
      await page.waitForTimeout(360)
      await page.keyboard.up('w')
      await ready()
      assert.notDeepEqual((await parameters()).eye, before)
      await check('fb-home')
      await ready()
      await page.selectOption('#fb-scene', '4')
      await ready()
      await page.screenshot({ path: '.tmp/fractal-' + id + '-cut-' + label + '.png' })
      await check('fb-spin')
      const moving = await page.evaluate(async () => {
        const samples = []
        const start = performance.now()
        let previous = 0
        while (performance.now() - start < 1800) {
          await new Promise(resolve => requestAnimationFrame(resolve))
          const frame = window.sample.scene.metrics
          if (frame.draft && frame.revision !== previous) {
            samples.push({ at: performance.now(), w: frame.w, h: frame.h })
            previous = frame.revision
          }
        }
        const duration = samples.at(-1)?.at - samples[0]?.at
        return {
          count: samples.length,
          fps: duration ? ((samples.length - 1) * 1000) / duration : 0,
          last: samples.at(-1),
        }
      })
      console.log(id, 'motion samples', moving)
      assert.ok(moving.count >= 2)
      await check('fb-spin')
      await ready()
      await check('fb-t0')
      await ready()
    }
    await saved()
    await check('fr-help')
    await audit()
    await check('fr-close')
    if (id === 'bulb' && !cpu) {
      const lost = await page.evaluate(() => {
        const gl = document.querySelector('#fr-view canvas:not([hidden])')?.getContext('webgl2')
        const ext = gl?.getExtension('WEBGL_lose_context')
        ext?.loseContext()
        return !!ext
      })
      if (lost) {
        await page.waitForFunction(
          () => document.querySelector('#fr-view').dataset.backend === 'wasm',
        )
        await ready()
      }
    }
    await visit('zz')
    for (const [w, h] of [
      [320, 680],
      [390, 844],
      [600, 850],
      [768, 980],
      [890, 460],
      [1400, 850],
    ]) {
      await fit(w, h)
      if (w === 390) {
        await audit()
        await page.screenshot({ path: '.tmp/fractal-' + id + '-phone-' + label + '.png' })
      }
    }
  } catch (error) {
    console.error(problems)
    await page.screenshot({ path: '.tmp/fractal-' + id + '-fail-' + label + '.png' })
    throw error
  } finally {
    await page.close()
  }
}
