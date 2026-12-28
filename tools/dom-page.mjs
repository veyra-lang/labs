import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read } from 'node:fs'

import { spawn } from 'node:child_process'
import { once } from 'node:events'
const server = process.argv[2]
  ? null
  : spawn(process.execPath, ['tools/serve.mjs', '0'], { stdio: ['ignore', 'pipe', 'inherit'] })
const origin = server ? (await once(server.stdout, 'data'))[0].toString().trim() : process.argv[2]
const url = new URL('benchmarks/dom.html', origin)
try {
  mkdirSync('.tmp/dom', { recursive: true })
  for (const type of [chromium, webkit]) {
    const browser = await type.launch({ headless: true })
    const errors = []
    try {
      for (const width of [1440, 390, 320]) {
        const page = await browser.newPage({
          viewport: { width, height: width > 500 ? 970 : 870 },
          isMobile: width < 500,
        })
        page.setDefaultTimeout(45000)
        page.on('pageerror', e => errors.push(e.message))
        page.on('console', e => {
          if (e.type() === 'error') errors.push(e.text().slice(0, 200))
        })
        const requests = []
        page.on('request', r => requests.push(r.url()))
        await page.addInitScript({ content: read('node_modules/axe-core/axe.min.js', 'utf8') })
        await page.goto(url.href)
        const audit = async () => {
          const result = await page.evaluate(async () => {
            const report = await axe.run(document, {
              runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
            })
            return report.violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => n.target)])
          })
          assert.deepEqual(result, [])
        }
        const name = type.name() + '-' + width
        const shot = id => page.screenshot({ path: '.tmp/dom/' + name + '-' + id + '.png' })
        const panel = page.locator('.domtable:visible')
        const options = page.locator('#dom-controls select')
        assert.equal(await panel.locator('.domrow').count(), 10)
        await shot('initial')
        await audit()
        assert.equal(await page.locator('#editor tbody tr').count(), 4)
        assert.equal(await page.locator('a[href="dom-0.1.2.json"]').count(), 1)
        assert.equal(await page.locator('a[href="dom-0.2.0.json"]').count(), 1)
        assert.equal(await page.locator('a[href="dom-editor-0.2.0.json"]').count(), 1)
        for (const [key, cols] of [
          ['current', 4],
          ['release', 2],
          ['host', 3],
        ]) {
          await options.nth(3).selectOption(key)
          assert.equal(await panel.locator('.domstat:visible').count(), cols * 9)
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          if (key === 'release') await shot('release')
        }
        assert.equal(
          requests.some(r => r.endsWith('dom-runner.js')),
          false,
        )
        await options.nth(3).selectOption('current')
        await options.nth(2).selectOption('moves')
        await panel.locator('[data-try="3"]').click()
        await page.locator('#local-save').waitFor()
        assert.equal(await page.locator('#local-output tr').count(), 7)
        assert.equal(
          await page.locator('#local-output tr').nth(1).locator('td').last().textContent(),
          '1',
        )
        assert.equal(
          await page.locator('#local-output tr').nth(3).locator('td').last().textContent(),
          '1,199',
        )
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        await shot('local')
        assert.equal(requests.filter(r => r.endsWith('dom-runner.js')).length, 1)
        if (width === 1440) {
          const [file] = await Promise.all([
            page.waitForEvent('download'),
            page.click('#local-save'),
          ])
          const json = JSON.parse(read(await file.path()))
          assert.equal(json.n, 1200)
          assert.equal(json.results[0].versions.Rows.ms.length, 6)
          assert.equal(json.results[0].versions.Previous.moves, 1)
          await page.selectOption('#live-task', '6')
          await page.click('#local-run')
          await page.click('#local-stop')
          await page.waitForFunction(() =>
            document.getElementById('local-status').textContent.includes('cancelled'),
          )
          await page.selectOption('#live-size', '120')
          await page.selectOption('#live-task', '8')
          await page.click('#local-run')
          await page.locator('#local-save').waitFor()
          assert.match(
            await page.locator('#local-output caption').textContent(),
            /Replace 10%.*120 rows/,
          )
          assert.equal(requests.filter(r => r.endsWith('dom-runner.js')).length, 1)
        }
        assert.equal(requests.filter(r => r.endsWith('dom-editor.js')).length, 0)
        await page.locator('#editor-open').click()
        await page.locator('#editor-preview input').fill('12')
        await page.waitForFunction(
          () => document.querySelector('#editor-preview output')?.textContent === 'Total $192',
        )
        await page.locator('#editor-preview section button').click()
        await page.waitForFunction(
          () => document.querySelector('#editor-preview output')?.textContent === 'Total $240',
        )
        await page.locator('#editor-preview figure button').click()
        await page.waitForFunction(() =>
          document.querySelector('#editor-preview figcaption')?.textContent.endsWith('week 2'),
        )
        assert.equal(await page.locator('#editor-preview output').textContent(), 'Total $240')
        await page.locator('#editor-open').evaluate(el => el.scrollIntoView({ block: 'start' }))
        await shot('editor')
        await audit()
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        await page.locator('#editor-open').click()
        assert.equal(await page.locator('#editor-preview article').count(), 0)
        await page.locator('#editor-open').click()
        await page.locator('#editor-preview article').waitFor()
        assert.equal(await page.locator('#editor-preview output').textContent(), 'Total $72')
        assert.equal(requests.filter(r => r.endsWith('dom-editor.js')).length, 1)
        assert.ok(requests.every(address => new URL(address).origin === url.origin))
        await page.close()
        console.log(name, 'attached DOM, chart and in-browser samples verified')
      }
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  }
} finally {
  server?.kill()
}
