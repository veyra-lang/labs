// Check the visible winner for all 120 tasks in each of four timed runs.
// Only the short-lived test site uses the --quick files.
import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { inputs } from '../bench/atlas/inputs.mjs'
const quick = process.argv.includes('--quick')
const dest = '.tmp/visual-review/' + (quick ? 'atlas-probe' : 'atlas-series')
const data = inputs.map(entry =>
  JSON.parse(
    read(quick ? '.tmp/atlas/' + entry.file.replace('atlas', 'quick') : 'results/' + entry.file),
  ),
)
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
mkdirSync(dest, { recursive: true })
const win = r => (r.ci[0] > 1 ? 'Veyra' : r.ci[1] < 1 ? 'Rust' : 'Too close')
const states = ['wins', 'losses', 'flips', 'uncertain']
function consistency(i, target) {
  const results = new Set(data.map(d => win(d.rows[i][target])))
  if (results.size === 1 && !results.has('Too close'))
    return results.has('Veyra') ? 'wins' : 'losses'
  return results.has('Veyra') && results.has('Rust') ? 'flips' : 'uncertain'
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [320, 568],
      [390, 844],
    ]) {
      const touch = w < 500
      const tag = engine.name() + '-' + w
      const page = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: touch,
        hasTouch: touch,
        reducedMotion: 'reduce',
      })
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      page.setDefaultTimeout(7500)
      const by = id => page.locator('#' + id)
      const click = el => (touch ? el.tap() : el.click())
      const capture = key => page.screenshot({ path: dest + '/' + tag + '-' + key + '.png' })
      const tab = (attribute, value) => page.locator('[data-' + attribute + '="' + value + '"]')
      const n = data[0].rows.findIndex(v => v.id === 'autocorr')
      const assertWidth = async () => {
        assert(+(await page.evaluate(() => document.body.scrollWidth)) <= w)
        const bad = await page
          .locator('#detail[open],.input-pick,.robust,#input-rows button,.input-columns')
          .evaluateAll(elements =>
            elements
              .filter(e => e.scrollWidth > e.clientWidth + 1)
              .map(e => [e.id, e.tagName, e.scrollWidth, e.clientWidth]),
          )
        assert.deepEqual(bad, [], tag)
      }
      await page.goto(base + 'benchmarks/index.html')
      await page.evaluate(() => document.fonts.ready)
      assert.deepEqual(errors, [])
      let verified = 0
      for (const target of ['web', 'native']) {
        await click(tab('mode', target))
        if (target === 'web') {
          await capture('home')
          await page.locator('.input-pick').evaluate(el => el.scrollIntoView({ block: 'start' }))
          await capture('inputs')
        }
        for (const [j, entry] of inputs.entries()) {
          await click(tab('input', entry.id))
          const report = data[j]
          assert.equal(
            await page
              .locator('[data-input][aria-pressed=true]')
              .textContent()
              .then(s => s.trim()),
            entry.title,
          )
          const status = await page
            .locator('#graph .task .ratio')
            .evaluateAll(els => els.map(e => e.firstChild.data))
          assert.deepEqual(
            status,
            report.rows.map(r => win(r[target])),
          )
          const counts = await page
            .locator('[data-stability]')
            .evaluateAll(els => els.map(e => +e.textContent.split('·').pop()))
          assert.deepEqual(
            counts,
            states.map(key => report.rows.filter((_, i) => consistency(i, target) === key).length),
          )
          verified += status.length
          await assertWidth()
        }
        const ids = data[0].rows.flatMap((_, i) =>
          consistency(i, target) === 'flips' ? [String(i)] : [],
        )
        if (ids.length) {
          await click(tab('stability', 'flips'))
          assert.deepEqual(
            await page.locator('.task').evaluateAll(els => els.map(e => e.dataset.id)),
            ids,
          )
          await click(tab('stability', 'flips'))
        }
        await click(tab('id', n))
        await by('detail').waitFor()
        await assertWidth()
        await by('series-verdict').evaluate(e => e.scrollIntoView({ block: 'start' }))
        await capture(target + '-inputs')
        for (const [j, entry] of inputs.entries()) {
          await click(tab('profile', entry.id))
          assert.equal(await by('timed-input').textContent(), entry.title)
          const row = data[j].rows[n][target]
          assert.equal(
            await page.locator('#timings tr:first-child').getAttribute('data-language'),
            Object.keys(row.results).sort(
              (a, b) => row.results[a].median - row.results[b].median,
            )[0],
          )
          assert.equal(await page.locator('#timings tr').count(), Object.keys(row.results).length)
          assert.equal(
            await by('passes').locator('[data-measurements]').getAttribute('href'),
            entry.file,
          )
          await click(by('trials').locator('..').locator('summary'))
          await page.waitForFunction(() =>
            document.querySelector('#trials').textContent.startsWith('Veyra'),
          )
          assert((await by('trials').textContent()).includes(row.results.Rust.raw.join(', ')))
          await click(by('passes').locator('summary'))
          assert.equal(await by('before-samples').textContent(), row.previous.raw.join(', '))
          if (target === 'web')
            assert.equal(+(await by('count-seed').inputValue()), data[j].seeds.indexOf(entry.seed))
        }
        await click(by('permalink'))
        assert(page.url().includes('input=flat#' + target + '-autocorr'))
        await page.reload()
        await by('detail').waitFor()
        assert.equal(await by('timed-input').textContent(), inputs.at(-1).title)
        await click(by('close'))
        await click(tab('input', 'sample'))
      }
      assert.deepEqual(errors, [])
      console.log(tag, verified, 'classifications, ranking and downloads checked')
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
