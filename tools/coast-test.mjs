import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import validator from 'gltf-validator'
import { load, densityVolume } from '../src/index.mjs'

const args = process.argv.slice(2)
const root = args.find(x => x.startsWith('http')) || 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const errors = []
const source = read('gallery/islet/sim.vey', 'utf8')
mkdirSync('.tmp/coast', { recursive: true })
async function run(width, height) {
  const touch = width < 700,
    ru = width === 320,
    tag = engine.name() + '-' + width
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(15500)
  page.on('pageerror', err => {
    errors.push(err.message)
    console.error(err.message)
  })
  page.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(m.text().slice(-1100))
  })
  const snap = id => page.screenshot({ path: '.tmp/coast/' + tag + '-' + id + '.png' })
  const click = async selector => {
    const el = page.locator(selector)
    if (touch) await el.tap()
    else await el.click()
  }
  const text = id => page.locator('#' + id).textContent()
  const count = async () => Number((await text('coast-tris')).replace(/[^0-9]/g, ''))
  const wait = async (n = 3) =>
    page.evaluate(
      n =>
        new Promise(resolve => {
          function tick() {
            if (--n <= 0) resolve()
            else requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        }),
      n,
    )
  const capture = async (mode, take) => {
    const pending = page.waitForEvent('download')
    const n = await count()
    await click('#coast-glb')
    const file = await pending
    assert.equal(file.suggestedFilename(), 'north-head-' + mode + '-' + take + '.glb')
    const raw = read(await file.path())
    const gltf = JSON.parse(raw.toString('utf8', 20, 20 + raw.readUInt32LE(12)))
    const check = await validator.validateBytes(raw, { maxIssues: 20 })
    if (check.issues.numErrors) console.log(check.issues.messages.slice(0, 4))
    assert.equal(check.issues.numErrors, 0)
    assert.equal(check.issues.numWarnings, 0)
    const sum = gltf.meshes
      .flatMap(m => m.primitives)
      .reduce((sum, p) => sum + gltf.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0)
    assert.equal(n, sum)
    assert.equal(check.info.totalTriangleCount, n)
    const offset = 28 + raw.readUInt32LE(12)
    const digest = createHash('sha256')
    for (const mesh of gltf.meshes)
      for (const p of mesh.primitives) {
        const attr = gltf.accessors[p.attributes.POSITION],
          v = gltf.bufferViews[attr.bufferView]
        const from = offset + (v.byteOffset ?? 0) + (attr.byteOffset ?? 0)
        digest.update(raw.subarray(from, from + attr.count * 12))
      }
    console.log(tag, mode, n, raw.length, 'bytes, verified geometry and glTF')
    return digest.digest('hex')
  }
  try {
    await page.goto(root + 'd/islet/index.html?lang=' + (ru ? 'ru' : 'en'))
    await page.waitForSelector('body[data-ready]')
    await wait()
    await snap('smooth')
    if (!(await page.locator('#coast-orbit').isVisible())) throw Error(await text('message'))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    if (args.includes('--first')) return
    const vm = load(source)
    vm.call('init')
    const coast = densityVolume(vm, 'Coast')
    const modes = ['block', 'faceted', 'smooth']
    let original
    for (let mode = 0; mode < 3; mode++) {
      await click('[data-coast-mode="' + mode + '"]')
      await wait()
      coast.detail(mode === 1 ? 2 : 1)
      coast.markAll()
      const n = vm.call('survey', mode)
      assert.equal(await count(), n)
      await snap(modes[mode])
      if (!args.includes('--short')) original = await capture(modes[mode], 0)
    }
    await click('#coast-light')
    await page.waitForFunction(
      () => document.querySelector('#coast-light').textContent.match(/Day|День/) !== null,
    )
    await page.waitForFunction(() => document.querySelector('[data-light="evening"]') !== null)
    await wait()
    await snap('dusk')
    const before = await count()
    await click('#coast-cut')
    const b = await page.locator('canvas').boundingBox()
    let edited = false
    for (const [x, y] of [
      [0.67, 0.475],
      [0.33, 0.53],
      [0.5, 0.45],
      [0.59, 0.48],
    ]) {
      const point = [b.x + b.width * x, b.y + b.height * y]
      if (touch) await page.touchscreen.tap(...point)
      else await page.mouse.click(...point)
      await wait()
      if (await page.locator('#coast-undo').isEnabled()) {
        edited = true
        break
      }
    }
    assert.ok(edited)
    const after = await count()
    let changed
    if (!args.includes('--short')) {
      changed = await capture('smooth', 1)
      assert.notEqual(changed, original, 'brush must change vertex positions')
    }
    await snap('cut')
    await click('#coast-orbit')
    const dirty = await text('coast-scan')
    assert.ok(Number(dirty.split(' / ')[0]) < 108)
    await click('#coast-undo')
    await wait()
    assert.equal(await count(), before)
    if (original)
      assert.equal(await capture('smooth', 0), original, 'undo restored the original mesh')
    await click('#coast-redo')
    await wait()
    assert.equal(await count(), after)
    if (changed) assert.equal(await capture('smooth', 1), changed, 'redo restored the edited mesh')
    await click('#coast-home')
    await wait()
    await snap('view')
    await click('#coast-reset')
    assert.equal(await count(), before)
    console.log(tag, 'one edit:', dirty, before, after, 'undo, redo, reset')
  } catch (error) {
    await snap('error')
    throw error
  } finally {
    await page.close()
  }
}
try {
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    if (args.some(a => /^\d+$/.test(a)) && !args.includes('' + w)) continue
    await run(w, h)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
