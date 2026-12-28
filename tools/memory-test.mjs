import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { load } from '../src/index.mjs'
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const trials = JSON.parse(read('results/memory.json')).tests
const out = '.tmp/pages-memory'
mkdirSync(out, { recursive: true })
const problems = []
const counts = n => n.toLocaleString('en-US')
for (const engine of [chromium, webkit]) {
  const b = await engine.launch({ headless: true })
  try {
    for (const width of [1440, 390, 320]) {
      const mobile = width < 500,
        label = engine.name() + width
      const p = await b.newPage({
        viewport: { width, height: mobile ? 836 : 900 },
        isMobile: mobile,
        hasTouch: mobile,
        acceptDownloads: true,
      })
      p.on('pageerror', err => problems.push([label, err.message]))
      p.setDefaultTimeout(5000)
      const hit = s => (mobile ? p.locator(s).tap() : p.locator(s).click())
      const value = id => p.locator('#' + id).textContent()
      const check = async n => {
        assert.equal(await value('allocated'), counts(n) + ' B')
        const sum = (await Promise.all(['payload', 'spare', 'slack'].map(value)))
          .map(t => Number(t.replaceAll(/\D/g, '')))
          .reduce((a, b) => a + b, 0)
        assert.equal(sum, n)
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      }
      try {
        await p.goto(base + 'benchmarks/memory.html')
        await check(0)
        await hit('[data-rows="1"]')
        await check(65536)
        assert.equal(await value('payload'), '13 B')
        await hit('[data-rows="20000"]')
        await check(196608)
        assert.equal(await value('payload'), '80,013 B')
        await p.screenshot({ path: out + '/' + label + '.png' })
        await hit('[data-rows="100001"]')
        await check(458752)
        assert.equal(await value('payload'), '400,014 B')
        await hit('#empty')
        await check(458752)
        assert.equal(await value('payload'), '0 B')
        await hit('#renew')
        await check(0)
        for (const [key, trial] of trials.entries()) {
          await p.selectOption('#workload', String(key))
          for (const metric of ['rss', 'heapUsed', 'external', 'arrayBuffers']) {
            await p.selectOption('#counter', metric)
            const table = await p.locator('#samples tr td:nth-child(2)').allTextContents()
            assert.deepEqual(
              table,
              [trial.before, ...trial.measurements].map(t => counts(t[metric])),
            )
            assert.equal(await p.locator('#trend circle').count(), table.length)
          }
        }
        await p.locator('details summary').first().click()
        const [d] = await Promise.all([
          p.waitForEvent('download'),
          hit('a[download][href="readings.vey"]'),
        ])
        const vm = load(read(await d.path(), 'utf8'))
        assert.equal(vm.call('main', 100001), 99999)
        await p.evaluate(read('node_modules/axe-core/axe.min.js', 'utf8'))
        const bad = await p.evaluate(async () =>
          (
            await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
          ).violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)]),
        )
        if (bad.length) problems.push([label, 'axe', bad])
        console.log(
          label,
          'checked 6 live allocations, source, and ' + 4 * trials.length + ' recorded series',
        )
      } catch (error) {
        problems.push([label, error.message.slice(0, 300)])
      }
      await p.close()
    }
  } finally {
    await b.close()
  }
}
console.log(JSON.stringify(problems))
if (problems.length) process.exitCode = 1
