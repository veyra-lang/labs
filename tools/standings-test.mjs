// Compare the visible winner and every ranked duration with atlas.json.
import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/visual-review/atlas'
mkdirSync(out, { recursive: true })
const { rows } = JSON.parse(read('results/atlas.json'))
const counts = JSON.parse(read('results/atlas-counts.json'))
const original = JSON.parse(read('bench/atlas/history/measurements.json'))
const losses = original.rows
  .toSorted((a, b) => a.web.ratio - b.web.ratio)
  .slice(0, 12)
  .map(row => row.id)
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
    ]) {
      const tag = engine.name() + '-' + w
      const p = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: w < 600,
        hasTouch: w < 600,
      })
      p.setDefaultTimeout(7500)
      const errors = []
      p.on('pageerror', err => errors.push(err.message))
      const id = k => p.locator('#' + k)
      const click = el => (w < 600 ? el.tap() : el.click())
      const photo = key => p.screenshot({ path: out + '/' + tag + '-' + key + '.png' })
      await p.goto(base + 'benchmarks/index.html#web-total')
      await id('detail').waitFor()
      await p.evaluate(() => document.fonts.ready)
      await photo('total')
      async function check(r, target, other) {
        const rec = r[target],
          results = rec.results
        const data = await id('timings')
          .locator('tr')
          .evaluateAll(rows =>
            rows.map(row => ({
              name: row.dataset.language,
              median: row.cells[1].innerText,
              best: row.cells[3].innerText,
              flag: row.querySelector('small')?.textContent,
            })),
          )
        const list = Object.keys(results).sort((a, b) => results[a].median - results[b].median)
        assert.deepEqual(
          data.map(x => x.name),
          list,
        )
        const top = results[list[0]].median
        const unit = top >= 1e6 ? 1e6 : top >= 1000 ? 1000 : 1
        for (const row of data) {
          const val = Number(row.median.replaceAll(',', ''))
          assert(Math.abs(val - results[row.name].median / unit) < 0.00501)
        }
        const title = await id('fastest').innerText()
        if (title.includes('fastest')) {
          assert.equal(title, list[0] + ' was fastest')
          assert.equal(data[0].flag, 'Fastest')
        } else assert.match(title, /No clear winner|Tied for first/)
        if (other === 'Rust') {
          const pair = await id('task-ratio').textContent()
          assert(
            rec.ci[0] > 1
              ? pair.startsWith('Rust took ')
              : rec.ci[1] < 1
                ? pair.startsWith('Veyra took ')
                : pair.includes('too close'),
          )
        }
        const size = await id('detail').evaluate(el => [el.clientWidth, el.scrollWidth])
        assert(size[0] >= size[1] - 1, tag + ' overflows ' + size)
      }
      await check(rows[0], 'web', 'Rust')
      await click(id('spread').locator('summary'))
      assert.equal(await id('ranges').locator('tr').count(), 6)
      await click(id('close'))
      await click(id('review'))
      assert.deepEqual(
        await p
          .locator('.task')
          .evaluateAll(nodes => nodes.map(n => Number(n.dataset.id)))
          .then(list => list.map(i => rows[i].id)),
        losses,
      )
      await photo('review')
      await click(p.locator('.task').first())
      const n = rows.findIndex(t => t.id === losses[0])
      assert((await id('question').innerText()).endsWith('?'))
      assert((await id('explain-note').innerText()).length > 40)
      await click(id('passes').locator('summary'))
      assert.match(await id('explain-then').innerText(), /4\.66 µs/)
      await click(id('passes').locator('summary'))
      await id('explain-work').evaluate(el =>
        el.parentElement.parentElement.scrollIntoView({ block: 'start' }),
      )
      await photo('work')
      await click(id('counter-panel').locator('summary'))
      for (let j = 3; j >= 0; j--) {
        await id('count-seed').selectOption(String(j))
        const values = await id('count-rows')
          .locator('tr')
          .evaluateAll(trs =>
            trs.map(tr =>
              Array.from(tr.querySelectorAll('td'), el => +el.innerText.replaceAll(',', '')),
            ),
          )
        const input = counts.rows[n].fixtures[j]
        assert.deepEqual(
          values,
          counts.fields.map(k => [input.before[k], input.after[k], input.rust[k], input.cpp[k]]),
        )
        if (j === 3) {
          await id('counter-panel').evaluate(el => el.scrollIntoView({ block: 'start' }))
          await photo('counters')
        }
      }
      await click(id('close'))
      await click(id('review'))
      await id('language').selectOption('Earlier Veyra')
      await click(p.locator('[data-id="' + n + '"]'))
      assert((await id('task-ratio').textContent()).includes('Earlier Veyra'))
      assert.equal(await id('timings').locator('tr').count(), 6)
      await click(id('close'))
      await id('language').selectOption('Rust')
      for (const target of ['web', 'native']) {
        await click(p.locator('[data-mode=' + target + ']'))
        for (const group of [-1, 0, 1]) {
          const sample = rows.find(
            r => (r[target].ci[0] > 1 ? 1 : r[target].ci[1] < 1 ? -1 : 0) === group,
          )
          await id('filter').selectOption(String(group))
          await click(p.locator('[data-id="' + rows.indexOf(sample) + '"]'))
          await check(sample, target, 'Rust')
          if (group <= 0) await photo(target + '-' + group)
          await click(id('close'))
        }
        await id('filter').selectOption('all')
      }
      await id('language').selectOption('C++')
      await click(p.locator('[data-id="0"]'))
      await check(rows[0], 'native', 'C++')
      assert((await id('task-ratio').textContent()).includes('C++'))
      assert.deepEqual(errors, [])
      console.log(
        tag,
        'rankings, wins, losses, unclear intervals, median values and detailed samples',
      )
      await p.close()
    }
  } finally {
    await browser.close()
  }
}
