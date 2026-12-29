// Public behaviour, including file:// use and model switches. No test hooks
// in the app, no injected predictions, no external requests.
import { chromium, webkit, firefox } from 'playwright-core'
import { readFileSync as read, mkdirSync, writeFileSync as write } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { csv, sample } from '../web/ledger/orders.mjs'

const args = process.argv.slice(2)
const driver = args.includes('--webkit') ? webkit : args.includes('--firefox') ? firefox : chromium
const local = pathToFileURL(resolve('docs/ledger/index.html')).href
const base = args.find(s => s.startsWith('http')) || local
const pack = args.find(s => s.startsWith('--model='))?.slice(8)
const out = '.tmp/ledger/' + driver.name()
mkdirSync(out, { recursive: true })
const issues = []
const summary = []
const engine = await driver.launch({ headless: true })
const widths = [1440, 390, 320, 900]
try {
  for (const width of widths) {
    const p = await engine.newPage({
      viewport: { width, height: width > 900 ? 960 : 864 },
      hasTouch: width < 600,
      acceptDownloads: true,
    })
    p.setDefaultTimeout(16000)
    p.on('pageerror', e => issues.push(e.message))
    p.on('response', resp => {
      if (resp.status() >= 400) issues.push([resp.status(), resp.url()])
    })
    p.on('request', req => {
      if (
        !['blob:', 'data:'].some(protocol => req.url().startsWith(protocol)) &&
        req.url() !== base &&
        req.url() !== local
      )
        issues.push('Unexpected request ' + req.url())
    })
    await p.goto(width === 900 ? local : base)
    const $ = selector => p.locator(selector)
    const wait = async () => {
      await p.waitForFunction(
        () =>
          document.getElementById('dashboard').getAttribute('aria-busy') === 'false' &&
          document.getElementById('send').disabled === false,
      )
      await p.evaluate(() => document.fonts.ready)
    }
    const screenshot = async suffix => {
      await p.waitForTimeout(460)
      const dim = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth])
      assert.deepEqual(dim, [width, width])
      await p.screenshot({ path: out + '/' + width + '-' + suffix + '.png' })
    }
    await wait()
    await screenshot('opening')
    const result = async () => ({
      title: await $('#outcome').textContent(),
      picks: await $('#fields select').evaluateAll(nodes => nodes.map(el => Number(el.value))),
      values: await $('#chart strong').allTextContents(),
      notice: await $('#status').textContent(),
    })
    const original = await result()
    console.log(width, original)
    summary.push({ width, original })
    // The code panel presents the actual compiled source and responses.
    await $('#jump-code').click()
    await $('#inference').waitFor({ state: 'visible' })
    assert.match(await $('#trace-live').textContent(), /Ledger · 7.2M/)
    for (const id of ['decode', 'advance', 'attend', 'block', 'decide', 'query']) {
      await $('[data-step="' + id + '"]').click()
      const code = await $('#trace-code').textContent()
      assert.ok(code.includes('fn ' + id + '('))
      const file = id === 'query' ? 'query.vey' : 'transformer.vey'
      assert.ok(read('examples/ledger/' + file, 'utf8').includes(code))
      const value = await $('#trace-live').textContent()
      if (id === 'advance') assert.match(value, /\b\d+\s+\d+/)
      if (id === 'attend') assert.ok((await $('.trace-bars i').count()) > 5)
      if (id === 'block') assert.equal(await $('#trace-live .live-row').count(), 10)
      if (id === 'decide') assert.equal(await $('#trace-live .live-row').count(), 6)
      if (id === 'query') assert.ok(value.includes('384'))
      assert.doesNotMatch(value, /NaN|undefined|Infinity/)
    }
    await $('[data-step="decode"]').click()
    await $('#inference').evaluate(node => node.scrollIntoView())
    await screenshot('code')
    await $('#rerun').click()
    await wait()
    assert.deepEqual(await result(), original)
    await $('#question').fill('Which customer spent the most last month?')
    await $('#question').press('Enter')
    await wait()
    assert.equal(await $('#outcome').textContent(), 'Outside this table')
    assert.match(await $('#chart').innerText(), /Customer names and dates/)
    await $('.try-related').click()
    await wait()
    assert.deepEqual(await result(), original)
    if (width === 1440) {
      const picks = []
      for (let index = 0; index < 5; index++) {
        await $('[data-ask]').nth(index).click()
        await wait()
        picks.push(await result())
      }
      console.log(picks)
      summary.at(-1).picks = picks
      await $('[data-ask]').nth(0).click()
      await wait()
    }
    await $('#fields select').nth(0).selectOption('1')
    await $('#fields select').nth(1).selectOption('0')
    assert.deepEqual((await result()).values, ['384'])
    await $('#reset-plan').click()
    assert.deepEqual(await result(), original)
    await $('.layers summary').click()
    assert.equal(await $('#inspect .activity div').count(), 10)
    await $('.layers summary').click()
    await $('#about').click()
    assert.equal(await $('#guide').isVisible(), true)
    await p.keyboard.press('Escape')
    await $('#schema').click()
    assert.equal(await $('#format').isVisible(), true)
    await p.keyboard.press('Escape')
    await $('#question').fill('How many paid orders in Bristol?')
    await $('#question').press('Enter')
    await wait()
    assert.deepEqual((await result()).picks, [1, 0, 2, 0, 1, 0])
    await $('#question').fill('test '.repeat(35))
    await $('#send').click()
    await wait()
    assert.match(await $('#status').textContent(), /Shorten/)
    await $('[data-ask]').first().click()
    await wait()
    const custom = [
      [1, 1, 1, 154, 18, 3],
      [3, 2, 3, 200, 30, 1],
      [1, 1, 1, 120, 23, 2],
    ]
    const load = buffer =>
      $('#file').setInputFiles({
        name: 'orders.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(buffer),
      })
    await load(csv(custom))
    await p.waitForFunction(() => document.querySelectorAll('#rows tr').length === 3)
    const set = async values => {
      for (const [index, n] of values.entries())
        await $('#fields select').nth(index).selectOption(String(n))
    }
    await set([2, 1, 0, 0, 0, 1])
    assert.deepEqual((await result()).values, ['274', '200'])
    await load('city,amount\ninvalid,17')
    await $('#file-status')
      .getByText(/unchanged/)
      .or(p.getByText(/Your current table/))
      .first()
      .waitFor()
    assert.equal(await $('#rows tr').count(), 3)
    await $('[aria-label="Order 1 amount"]').fill('11')
    await $('[aria-label="Order 1 amount"]').press('Tab')
    assert.deepEqual((await result()).values, ['200', '131'])
    const download = async (button, name) => {
      const [asset] = await Promise.all([p.waitForEvent('download'), $(button).click()])
      assert.equal(asset.suggestedFilename(), name)
      const saved = read(await asset.path(), 'utf8')
      await asset.delete()
      return saved
    }
    if (width >= 900) {
      assert.ok((await download('#export-answer', 'answer.csv')).includes('Kyoto,1,200'))
      custom[0][3] = 11
      assert.equal(await download('#save-csv', 'orders.csv'), csv(custom))
    }
    await $('#sample').click()
    assert.equal(await $('#rows tr').count(), 8)
    await $('#next').click()
    assert.ok(await $('[aria-label="Order 9 amount"]').isVisible())
    await $('#prev').click()
    await $('#model').click()
    await $('#weights').setInputFiles({
      name: 'wrong.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('abc'),
    })
    assert.match(await $('#status').textContent(), /unchanged/)
    if (pack && width === 1440) {
      await $('#model').click()
      await $('#weights').setInputFiles(pack)
      await p.waitForFunction(
        () => document.getElementById('model').dataset.which === 'large',
        null,
        { timeout: 120000 },
      )
      await wait()
      await p.evaluate(() => scrollTo(0, 0))
      await screenshot('large')
      summary.at(-1).large = await result()
      await $('.layers summary').click()
      assert.equal(await $('#inspect .activity div').count(), 28)
      await $('#model').click()
      await $('#small').click()
      await wait()
      assert.equal(await $('#model').getAttribute('data-which'), 'small')
    }
    if (width === 390 || width === 1440) {
      await p.evaluate(read('node_modules/axe-core/axe.min.js', 'utf8'))
      const errors = await p.evaluate(async () => {
        const results = await axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })
        return results.violations.map(rule => [rule.id, rule.nodes.slice(0, 4).map(n => n.target)])
      })
      if (errors.length) issues.push({ width, errors })
    }
    await p.close()
  }
} finally {
  write(out + '/report.json', JSON.stringify({ summary, issues }, null, 2) + '\n')
  await engine.close()
}
assert.deepEqual(issues, [])
console.log(
  driver.name(),
  widths.length,
  'views, local inference, CSV replacement, edits, mobile and offline checks passed',
)
