import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync as read } from 'node:fs'

const root = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const atlas = JSON.parse(read('bench/atlas/generated/fixtures.json', 'utf8')).at(-1)
const mixed = Array.from({ length: 4096 }, (_, i) => Math.imul(i + 3, -145360093))
const count = words =>
  words.reduce((n, x) => n + (x >>> 0).toString(2).replaceAll('0', '').length, 0)
const expected = [count(atlas.a), 4096, count(mixed), 4096 * 32]
const recorded = JSON.parse(read('results/idioms.json', 'utf8'))
mkdirSync('.tmp/bits', { recursive: true })
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const width of [1410, 390, 320]) {
      const mobile = width < 500
      const page = await browser.newPage({
        viewport: { width, height: mobile ? 840 : 975 },
        hasTouch: mobile,
        acceptDownloads: true,
      })
      const press = async id =>
        mobile ? page.locator('#' + id).tap() : page.locator('#' + id).click()
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      page.on('requestfailed', request => {
        if (request.url().startsWith('http')) errors.push(request.url())
      })
      await page.goto(root + 'benchmarks/bits.html')
      await page.locator('#times li').first().waitFor({ state: 'visible' })
      assert.equal(await page.locator('#times li').count(), 5)
      const initial = await page.locator('#times').textContent()
      await page.screenshot({ path: '.tmp/bits/' + engine.name() + width + '.png' })
      await press('run')
      await press('cancel')
      assert.equal(await page.locator('#times').textContent(), initial)
      for (const i of width === 1410 ? [0, 1, 2, 3] : [width === 390 ? 3 : 2]) {
        await page.locator('#input').selectOption({ index: i })
        await press('run')
        await page
          .locator('#feedback')
          .filter({ hasText: /Completed|Stopped|could not run|returned/ })
          .waitFor({ timeout: 34000 })
        assert.match(await page.locator('#feedback').textContent(), /Completed/)
        assert.ok(
          (await page.locator('#check').textContent()).includes(
            expected[i].toLocaleString('en-US') + ' set bits',
          ),
        )
        const [file] = await Promise.all([page.waitForEvent('download'), press('save')])
        const result = JSON.parse(read(await file.path(), 'utf8'))
        assert.equal(result.expected, expected[i])
        assert.equal(result.rounds, 20)
        assert.deepEqual(
          result.rows.map(r => r.name),
          recorded.rows.map(r => r.name),
        )
        for (const [j, row] of result.rows.entries()) {
          const samples = [...row.samples].sort((a, b) => a - b)
          assert.equal(samples.length, result.rounds)
          assert.equal(row.median, (samples[9] + samples[10]) / 2)
          assert.ok(samples.every(s => Number.isFinite(s) && s > 0))
          const display = await page.locator('#times strong').nth(j).textContent()
          assert.equal(
            display,
            row.median.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' ns',
          )
        }
        console.log(
          engine.name(),
          width,
          i,
          result.expected,
          result.rows.map(r => Math.round(r.median)).join(' '),
        )
      }
      await press('baseline')
      assert.equal(await page.locator('#times').textContent(), initial)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      assert.deepEqual(errors, [])
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
