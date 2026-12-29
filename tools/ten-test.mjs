import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { topics } from '../web/ten/catalog.mjs'
const engine = process.argv.includes('--webkit') ? webkit : chromium
const base = process.argv.find(a => a.startsWith('http')) || 'http://127.0.0.1:42173/'
const b = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const errors = []
mkdirSync('.tmp/ten', { recursive: true })
try {
  for (const [width, height, file] of [
    [1440, 940, 'index.html?lang=zz'],
    [320, 655, 'index.html?lang=zz'],
    [390, 844, 'index.html'],
    [960, 730, 'index.html'],
  ]) {
    const touch = width < 600
    const p = await b.newPage({
      viewport: { width, height },
      isMobile: touch,
      hasTouch: touch,
      acceptDownloads: true,
    })
    p.setDefaultTimeout(7500)
    p.on('pageerror', err => errors.push(err.message))
    const press = async l => (touch ? l.tap() : l.click())
    const shot = async label =>
      p.screenshot({ path: '.tmp/ten/' + engine.name() + '-' + width + '-' + label + '.png' })
    await p.goto(base + 'ten/' + file)
    await p.evaluate(() => document.fonts.ready)
    assert.equal(await p.locator('html').getAttribute('lang'), 'en')
    for (const entry of topics) {
      const id = entry.key
      if (touch) await p.selectOption('#ten-select', id)
      else await press(p.locator('[data-link="' + id + '"]'))
      const card = p.locator('article#' + id)
      await card.waitFor()
      const out = card.locator('.ten-results')
      await card.locator('[data-state=ready]').waitFor()
      const choices = card.locator('button[data-option]')
      const raw = read('examples/ten/' + id + '.vey', 'utf8')
      assert.equal(
        (await card.locator('.snippet pre code').first().textContent()).trim(),
        raw.trim(),
      )
      if (width === 1440) {
        const download = p.waitForEvent('download')
        await card.locator('.snippet a[download]').first().click()
        assert.equal(read(await (await download).path(), 'utf8'), raw)
      }
      const initial = await out.textContent()
      await press(choices.nth(1))
      await p.waitForFunction(
        () =>
          document.querySelector('.ten-program:not([hidden]) .ten-results').dataset.state !==
          'running',
      )
      assert.equal(
        await out.getAttribute('data-state'),
        'ready',
        id + ' ' + (await out.textContent()),
      )
      const changed = await out.textContent()
      if (id !== 'lamps') assert.notEqual(changed, initial, id)
      if (id === 'lamps') {
        assert.match(changed, /0[.,]12544/)
        await press(choices.nth(2))
        await p.waitForFunction(
          () => document.querySelector('#lamps .ten-results').dataset.state !== 'running',
        )
        const gpu = await out.textContent()
        console.log('GPU', width, gpu)
        if ((await out.getAttribute('data-state')) === 'error')
          assert.match(gpu, /GPU|adapter|device/i)
        await press(choices.nth(0))
      }
      if (id === 'jump') {
        const previous = await card.locator('.ten-selected').textContent()
        await press(card.locator('.jump-table button').last())
        assert.notEqual(await card.locator('.ten-selected').textContent(), previous)
      }
      await p.evaluate(
        () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
      )
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
        id + ' overflow',
      )
      await shot(id)
      console.log(width, id, initial.slice(0, 55), changed.slice(0, 55))
    }
    if (width === 1440 || width === 320) {
      for (const entry of topics) {
        const url = base + 'lab/index.html#ten-' + entry.key
        await p.goto(url)
        await p.waitForFunction(
          id => document.getElementById('example-name')?.textContent.includes(id),
          entry.en[0],
        )
        await press(p.locator('#execute'))
        await p.waitForFunction(
          () =>
            document.getElementById('status').textContent.startsWith('main()') ||
            document.getElementById('status').classList.contains('error'),
        )
        const result = await p.locator('#status').textContent()
        assert.match(result, /main\(\)/)
        assert.ok(Math.abs(+result.replace(/^.*→ /, '') - entry.test) < 0.00001, result)
        await press(p.locator('#test'))
        await p.waitForFunction(() =>
          document.getElementById('status').textContent.includes('tests passed'),
        )
        console.log('playground', width, entry.key, result)
      }
    }
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
