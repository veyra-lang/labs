// Check the public chart links against the complete benchmark results.
// The browser follows the link itself, with no synthetic controller data.
import { strict as assert } from 'node:assert'
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { inputs } from '../bench/atlas/inputs.mjs'
import { interval } from '../web/benchmarks/standings.mjs'

const root = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
assert.match(root, /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/$/)
const data = inputs.map(item => JSON.parse(read('results/' + item.file)))
const expected = new Map()
for (const target of ['web', 'native']) {
  for (const name of Object.keys(data[0].rows[0][target].results)) {
    if (name === 'Veyra') continue
    const independent = name === 'Python' || (name === 'Go' && target === 'native')
    const tasks = data[0].rows.filter((row, i) =>
      data.every(record => {
        const r = record.rows[i][target]
        const lower =
          name === 'Rust'
            ? r.ci[0]
            : interval(r.results.Veyra.raw, r.results[name].raw, !independent)[0]
        return lower > 1
      }),
    )
    expected.set(target + '/' + name, tasks.length)
  }
}
assert.equal(expected.size, 8)
const out = '.tmp/chart/'
mkdirSync(out, { recursive: true })
for (const driver of [chromium, webkit]) {
  const browser = await driver.launch({ headless: true })
  const errors = []
  try {
    for (const width of [1440, 390, 320]) {
      const p = await browser.newPage({
        viewport: { width, height: width < 360 ? 680 : 910 },
        reducedMotion: 'reduce',
      })
      p.on('pageerror', err => errors.push(err.message))
      p.setDefaultTimeout(18000)
      await p.goto(root + '#benchmarks')
      await p.evaluate(() => document.fonts.ready)
      await p.locator('#benchmarks').evaluate(el => el.scrollIntoView())
      const chart = p.locator('.score-grid')
      assert.equal(await chart.locator('.na').count(), 2)
      const list = await chart.locator('a[data-total]').evaluateAll(links =>
        links.map(a => ({
          ...a.dataset,
          href: a.href,
          value: a.querySelector('b').textContent,
        })),
      )
      assert.equal(list.length, 8)
      const bounds = await chart.boundingBox()
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1)
      await p.screenshot({ path: out + driver.name() + '-' + width + '.png' })
      for (const row of list) {
        const n = expected.get(row.target + '/' + row.rival)
        assert.equal(row.value, String(n))
        assert.equal(row.total, String(n))
        if (width !== 390) continue
        await p.goto(row.href)
        const mode = p.locator('[data-mode][aria-pressed=true]')
        assert.equal(await mode.getAttribute('data-mode'), row.target)
        assert.equal(await p.locator('#language').inputValue(), row.rival)
        assert.equal(await p.locator('[data-stability=wins]').getAttribute('aria-pressed'), 'true')
        assert.equal(await p.locator('#graph .task').count(), n)
        assert.equal(await p.locator('#count-wins').textContent(), row.total)
        assert.equal(await p.locator('#count-losses').textContent(), '0')
        await p.locator('#reset').click()
        assert.equal(await p.locator('#graph .task').count(), 120)
        assert.equal(new URL(p.url()).searchParams.has('across'), false)
        await p.reload()
        assert.equal(await p.locator('#graph .task').count(), 120)
      }
      console.log(driver.name(), width, 'checked', list.length, 'totals')
      const rawTools = JSON.parse(read('results/workshop.json'))
      await p.goto(root + 'benchmarks/workshop.html')
      await p.evaluate(() => document.fonts.ready)
      assert.equal(await p.locator('.task-cost').count(), 10)
      assert.equal(await p.locator('.tree-study tbody tr').count(), 17)
      const bars = await p.locator('.readings td i').evaluateAll(elements =>
        elements.map(node => ({
          color: getComputedStyle(node).backgroundColor,
          width: node.getBoundingClientRect().width,
          height: node.getBoundingClientRect().height,
        })),
      )
      assert.equal(bars.length, 30)
      assert.ok(
        bars.every(
          b =>
            b.height >= 4 &&
            b.width >= 0.99 &&
            !['transparent', 'rgba(0, 0, 0, 0)'].includes(b.color),
        ),
      )
      assert.equal(new Set(bars.map(b => b.color)).size, 2)
      const fmt = n => String(+n.toPrecision(4))
      for (const [id, rec] of Object.entries(rawTools.cases)) {
        const block = p.locator('#' + id)
        const rows = await block
          .locator('tbody tr')
          .evaluateAll(lines =>
            lines.map(tr => [
              tr.dataset.phase,
              ...Array.from(tr.querySelectorAll('td'), cell => cell.textContent.trim()),
            ]),
          )
        assert.equal(rows.length, rec.build ? 2 : 1)
        const times = await block.locator('samp').allTextContents()
        for (const [i, mode] of (rec.build ? ['time', 'build'] : ['time']).entries()) {
          const sample = rec[mode],
            [v, t] = [sample.veyra, sample.typescript]
          const ratio = t.median / v.median
          assert.deepEqual(rows[i], [
            i ? 'setup' : 'operation',
            fmt(v.median),
            fmt(t.median),
            fmt(ratio) + '×',
          ])
          assert.equal(times[i * 2], v.raw.map(fmt).join(' · '))
          assert.equal(times[i * 2 + 1], t.raw.map(fmt).join(' · '))
        }
      }
      const sizing = async () => {
        const bounds = await p.evaluate(() => ({
          inside: document.documentElement.scrollWidth <= innerWidth + 1,
          bad: Array.from(document.querySelectorAll('.task-cost td,.task-cost th,.task-cost samp'))
            .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
            .map(el => el.textContent.slice(0, 27)),
        }))
        assert.deepEqual(bounds, { inside: true, bad: [] }, driver.name() + ' ' + width)
      }
      await sizing()
      await p.screenshot({ path: out + 'tools-' + driver.name() + '-' + width + '.png' })
      await p.locator('#sheet .readings summary').click()
      await p.locator('#sheet details summary').first().click()
      await sizing()
      await p.locator('#trees').evaluate(e => e.scrollIntoView())
      await p.screenshot({ path: out + 'trees-' + driver.name() + '-' + width + '.png' })
      console.log(
        driver.name(),
        width,
        'ten workshop results, all phases and 17 tree cases checked',
      )
      await p.close()
    }
  } finally {
    await browser.close()
  }
  assert.deepEqual(errors, [])
}
