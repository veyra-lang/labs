import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
import { load, version } from '../src/index.mjs'
import { experiments } from '../web/ideas/experiments.mjs'
import { scenes } from '../web/ideas/scenes.mjs'
const args = process.argv.slice(2)
const root = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const origin = new URL(root).origin
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(root).hostname),
  'Run this check against a local site.',
)
const download = 'downloads/veyra-experiments-' + version + '.zip'
assert.ok(read('docs/ideas/index.html', 'utf8').includes('href="../' + download + '"'))
const archive = unzipSync(read('docs/' + download))
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const errors = []
const elements = experiments.map(item => {
  const src = read('examples/seeds/' + item.id + '.vey', 'utf8')
  assert.equal(strFromU8(archive[item.id + '.vey']), src)
  assert.ok(strFromU8(archive['briefs/' + item.id + '.md']).includes(item.verify))
  const answer = n => load(src, { simd: false }).call('main', n)
  return { item, src, answer }
})
// Compare the actual painted pixels, not just the value printed underneath.
function pixels(canvas, record = false) {
  // Compare the backing store. Scaling through a second canvas can
  // introduce one-level rounding noise and miss narrow marks entirely.
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
  const colors = new Set()
  for (let i = 0; i < data.length; i += 4)
    colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
  if (record) canvas.startPixels = data
  let changed = 0,
    peak = 0,
    total = 0
  for (let i = 0; i < data.length; i++) {
    const diff = Math.abs(canvas.startPixels[i] - data[i])
    if (diff) changed++
    peak = Math.max(peak, diff)
    total += diff
  }
  return {
    colors: colors.size,
    changed,
    peak,
    total,
    width: canvas.width,
    height: canvas.height,
    label: canvas.getAttribute('aria-label'),
  }
}
mkdirSync('.tmp/ideas', { recursive: true })
for (const engine of [chromium, webkit]) {
  if (args.includes('--chromium') && engine !== chromium) continue
  if (args.includes('--webkit') && engine !== webkit) continue
  const b = await engine.launch({ headless: true })
  try {
    for (const width of [1440, 390, 320]) {
      const mobile = width < 840
      if (args.includes('--small') && width !== 320) continue
      const page = await b.newPage({
        viewport: { width, height: width === 320 ? 568 : mobile ? 844 : 900 },
        hasTouch: mobile,
        isMobile: mobile,
        permissions: [],
        serviceWorkers: 'block',
      })
      await page.route(/^https?:/, request => {
        if (new URL(request.request().url()).origin === origin) return request.continue()
        errors.push('Unexpected request outside the local site')
        return request.abort()
      })
      page.on('pageerror', err => errors.push(err.message))
      page.setDefaultTimeout(7500)
      await page.goto(root + 'ideas/index.html')
      const click = async selector => {
        const el = page.locator(selector)
        if (mobile) await el.tap()
        else await el.click()
      }
      const openList = async () => {
        if (mobile && !(await page.locator('#picker[open]').count())) await click('#open-index')
      }
      const picture = page.locator('#model')
      const control = page.locator('#control')
      async function pickPoint(element, px, py) {
        const bounds = await element.boundingBox()
        const options = {
          position: { x: Math.floor(bounds.width * px), y: Math.floor(bounds.height * py) },
        }
        if (mobile) await element.tap(options)
        else await element.click(options)
      }
      await page.locator('#point').waitFor({ state: 'attached' })
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: '.tmp/ideas/' + engine.name() + width + '.png' })
      await openList()
      assert.ok(
        await page
          .locator('#idea-index')
          .evaluate(list => list.scrollWidth <= list.clientWidth + 1),
      )
      if (mobile) {
        assert(await page.locator('#idea-index').isVisible())
        await click('#close-index')
      }
      await page.evaluate(axe)
      const issues = await page.evaluate(async () =>
        (
          await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
        ).violations.map(v => [v.id, v.nodes.slice(0, 2).map(n => n.target)]),
      )
      if (issues.length) {
        errors.push([width, issues])
        console.log(width, issues)
      }
      for (const { item: spec, src, answer: expected } of elements) {
        await openList()
        await click('[data-key="' + spec.id + '"]')
        assert.equal((await page.locator('#program pre').textContent()).trim(), src.trim())
        assert.ok((await page.locator('#brief').getAttribute('data-copy')).includes(spec.verify))
        assert.equal(await page.locator('#idea-name').textContent(), spec.name)
        assert.equal(await page.locator('#download').getAttribute('href'), spec.id + '.vey')
        const scene = scenes[spec.id]
        const initial = Number(await control.inputValue())
        const first = await picture.evaluate(pixels, true)
        assert(first.colors > 20 && first.label.includes(scene.tag), spec.id)
        const checkResult = async n => {
          assert.equal(
            Number(await page.locator('#answer').getAttribute('title')),
            expected(n),
            spec.id + ' at ' + n,
          )
          assert.equal(Number(await page.locator('#value').textContent()), n)
          const suffix = '#seed-' + spec.id
          assert(
            (await page.locator('#record').getAttribute('href')).endsWith(suffix + '/trace/' + n),
          )
          assert(
            (await page.locator('#open-program').getAttribute('href')).endsWith(
              suffix + '/input/' + n,
            ),
          )
          assert.ok(await page.locator('#reading').textContent())
        }
        await click('#probe')
        assert.equal(Number(await control.inputValue()), scene.probe[0])
        await checkResult(scene.probe[0])
        await click('#inspect')
        assert(await page.locator('#exact').isVisible())
        assert(
          (await page.locator('#exact').textContent()).startsWith(
            'main(' + scene.probe[0] + ') = ' + expected(scene.probe[0]),
          ),
        )
        await click('#inspect')
        assert(!(await page.locator('#exact').isVisible()))
        const second = await picture.evaluate(pixels)
        assert(second.changed > 10 && second.peak > 12, spec.id + ' picture stayed unchanged')
        await click('#reset-input')
        assert.equal(Number(await control.inputValue()), initial)
        await checkResult(initial)
        const restored = await picture.evaluate(pixels)
        assert.deepEqual(restored, first, spec.id + ' did not reset the drawing')
        for (const [key, value] of [
          ['Home', spec.min],
          ['End', spec.max],
        ]) {
          await page.locator('#control').press(key)
          await checkResult(value)
        }
        await pickPoint(picture, 0.35, 0.37)
        const drawn = Number(await control.inputValue())
        assert.notEqual(drawn, spec.max, spec.id + ' did not react to a picture gesture')
        await checkResult(drawn)
        await pickPoint(control, 0.17, 0.5)
        const low = Number(await control.inputValue())
        await checkResult(low)
        await pickPoint(control, 0.82, 0.5)
        const high = Number(await control.inputValue())
        assert(low < high, spec.id + ' slider was not reachable')
        await checkResult(high)
        const clipped = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              'body,#idea-main,.actions,#model,.observation,#reading,#value,#answer,#premise',
            ),
          ]
            .filter(n => n.scrollWidth > n.clientWidth + 1)
            .map(n => n.id || n.tagName),
        )
        assert.deepEqual(clipped, [], spec.id + ' has clipped content ' + clipped.join(','))
        assert.ok(
          await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1),
          spec.id + ' exceeds viewport ' + width,
        )
      }
      await click('#sweep')
      await page.waitForFunction(() => Number(document.querySelector('#control').value) > 0)
      await click('#sweep')
      assert.equal(await page.locator('#sweep').textContent(), 'Sweep range')
      await click('#curve summary')
      await pickPoint(page.locator('#response'), 0.62, 0.45)
      assert(Number(await control.inputValue()) > 30)
      await click('#next')
      assert.equal(await page.locator('#idea-name').textContent(), experiments[0].name)
      await click('#prev')
      assert.equal(await page.locator('#idea-name').textContent(), experiments.at(-1).name)
      await openList()
      await page.fill('#query', 'no result for this phrase')
      assert.equal(await page.locator('[data-key]:visible').count(), 0)
      await click('#clear')
      assert.equal(await page.locator('[data-key]:visible').count(), 30)
      await page.selectOption('#theme', 'Systems')
      await page.fill('#query', 'warehouse')
      assert.equal(await page.locator('[data-key]:visible').count(), 1)
      await click('[data-key="night-shift"]')
      await page.locator('#control').press('End')
      assert.equal(await page.locator('#answer').textContent(), '0')
      await click('#record')
      await page.locator('#timeline #chart').waitFor()
      assert.equal(await page.inputValue('#args'), '20')
      assert.equal(await page.locator('#timeline #outcome').textContent(), 'Returned 0')
      console.log(
        engine.name(),
        width,
        '30 drawings, 60 endpoint values, 90 gestures, archive and editor handoff checked',
      )
      await page.close()
    }
  } finally {
    await b.close()
  }
}
assert.deepEqual(errors, [])
