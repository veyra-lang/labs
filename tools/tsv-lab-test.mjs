// Exercise a tab as a user would. A hash, history or compiler change must
// never silently replace the source that is about to be run or downloaded.
import { chromium, webkit } from 'playwright-core'
import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { listings } from '../web/lab/build.mjs'
import { typescriptExamples } from '../web/lab/typescript.mjs'

const args = process.argv.slice(2)
const base = new URL(args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/')
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const lab = new URL('lab/index.html', base).href
const sample = id => listings.find(entry => entry.id === id)
const marker = 'sessionMarker75'
const longSource = Array.from(
  { length: 88 },
  (_, i) => '// ' + i + ' · ' + marker + ' · '.repeat(60),
).join('\n')
const edit = longSource + '\nexport const result: number = 6 * 7'
const original = sample('ts-simple').source

async function inspect(browser, width, height) {
  const mobile = width === 320
  const p = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    acceptDownloads: true,
    serviceWorkers: 'block',
    permissions: [],
  })
  const errors = []
  p.setDefaultTimeout(10000)
  await p.route(/^https?:/, route => {
    const url = new URL(route.request().url())
    if (url.origin === base.origin && !url.href.includes(marker)) return route.continue()
    errors.push('Unexpected request outside the fixture')
    return route.abort()
  })
  p.on('pageerror', e => errors.push(e.message))
  const at = id => p.locator('#' + id)
  const click = async id => (mobile ? at(id).tap() : at(id).click())
  const run = async id => {
    await click(id)
    await p.waitForFunction(() => !document.getElementById('execute').disabled)
    return at('status').textContent()
  }
  const value = () => at('editor').inputValue()
  const chosen = id =>
    p.waitForFunction(
      index => document.querySelector('#example').value === String(index),
      listings.indexOf(sample(id)),
    )
  const open = async id => {
    await p.goto(lab + '#' + id)
    await chosen(id.split('/')[0])
  }
  const select = id => at('example').selectOption(String(listings.indexOf(sample(id))))
  const layout = () =>
    at('editor').evaluate(el => [
      el.selectionStart,
      el.selectionEnd,
      el.selectionDirection,
      el.scrollTop,
      el.scrollLeft,
    ])
  const position = async () => {
    await at('editor').evaluate(el => {
      el.focus({ preventScroll: true })
      const start = el.value.indexOf('// 29 ·') + 8
      el.setSelectionRange(start, start + 9, 'backward')
      el.scrollTop = 481
      el.scrollLeft = 83
    })
    await p.evaluate(
      () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))),
    )
    const state = await layout()
    assert.ok(state[3] > 0 && state[4] > 0)
    return state
  }
  const verify = async (label, state) => {
    await p.evaluate(
      () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))),
    )
    assert.equal(await value(), edit, label)
    assert.equal(await at('ts-engine').inputValue(), 'official', label)
    if (state) assert.deepEqual(await layout(), state, label)
    assert.equal(await at('ts-expect').textContent(), '', label)
    assert.ok(await at('draft-note').isVisible())
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  try {
    for (const ex of typescriptExamples) {
      await open(ex.id)
      assert.equal(await value(), ex.source, ex.id)
      assert.equal(
        await at('ts-expect').textContent(),
        'Expected after Run · ' + ex.expected,
        ex.id,
      )
    }
    await open('ts-simple')
    await p.evaluate(() => document.fonts.ready)
    await at('editor').fill(edit)
    assert.match(await run('ts-run'), /^Run complete/)
    assert.equal(await at('ts-result').textContent(), 'result = 42')
    await at('ts-engine').selectOption('official')
    assert.match(await run('ts-run'), /^Run complete/)
    assert.equal(await at('ts-result').textContent(), 'result = 42')
    const state = await position()
    await click('show-vey')
    await click('show-ts')
    await verify('switch languages', state)
    await select('ts-scan')
    await at('editor').fill('')
    await p.goBack()
    await chosen('ts-simple')
    await verify('Back', state)
    await p.goForward()
    await chosen('ts-scan')
    assert.equal(await value(), '')
    await select('ts-simple')
    await verify('select example', state)
    await open('ts-language')
    await open('ts-simple')
    await verify('follow link', state)
    const saved = p.waitForEvent('download')
    await click('source')
    const file = await saved
    assert.equal(file.suggestedFilename(), 'main.ts')
    assert.equal(read(await file.path(), 'utf8'), edit)
    await click('restore')
    assert.equal(await value(), original)
    assert.equal(await at('ts-engine').inputValue(), 'auto')
    await click('undo-reset')
    await verify('undo reset', state)
    assert.equal(await at('ts-save').isDisabled(), true)
    await open('hello')
    const veyra = longSource + '\npub fn scale(n: int) -> int = n*3'
    await at('editor').fill(veyra)
    await at('entry').fill('scale')
    await at('args').fill('14')
    assert.match(await run('execute'), /42/)
    const veyraState = await position()
    await open('ts-simple')
    await verify('alternate drafts', state)
    await open('hello/trace')
    assert.equal(await value(), veyra)
    assert.deepEqual(await layout(), veyraState)
    assert.equal(await at('entry').inputValue(), 'scale')
    assert.equal(await at('args').inputValue(), '14')
    assert.match(await at('status').textContent(), /Kept your edits/)
    assert.equal(await at('recording').isVisible(), false)
    await click('restore')
    assert.equal(await value(), sample('hello').source)
    await open('ts-simple')
    await verify('independent reset', state)
    assert.ok(!p.url().includes(marker))
    assert.equal(await p.evaluate(() => history.state), null)
    await p.reload()
    await chosen('ts-simple')
    assert.equal(await value(), original, 'refresh releases tab drafts')
    await open('ts-scan')
    assert.equal(await value(), sample('ts-scan').source)
    assert.deepEqual(errors, [])
    console.log(
      browser.browserType().name(),
      width,
      typescriptExamples.length,
      'deep links, history, downloads, selections and per-example edits verified',
    )
  } finally {
    await p.close()
  }
}
for (const engine of [chromium, webkit]) {
  if (args.includes('--chromium') && engine !== chromium) continue
  if (args.includes('--webkit') && engine !== webkit) continue
  const browser = await engine.launch({ headless: true })
  try {
    await inspect(browser, 1440, 900)
    await inspect(browser, 320, 568)
  } finally {
    await browser.close()
  }
}
