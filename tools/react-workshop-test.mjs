// Serve only this checkout's static files through intercepted local requests.
// Hold app.js until the user has typed into the actual HTML sent by the server.
import { readFileSync as read, existsSync, mkdirSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { chromium, firefox, webkit } from 'playwright-core'
import assert from 'node:assert/strict'

const cli = process.argv.slice(2)
const docs = resolve(cli.find(s => s.startsWith('--docs='))?.slice(7) ?? 'docs')
const source = 'http://127.0.0.1:49194'
const shots = resolve('.tmp/react-ssr/shots')
if (cli.includes('--shots')) mkdirSync(shots, { recursive: true })
const types = {
  '.html': 'text/html;charset=UTF-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}

async function exercise(browser, width, height) {
  const mobile = width <= 390
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    permissions: [],
    serviceWorkers: 'block',
    isMobile: mobile && browser.browserType() !== firefox,
    reducedMotion: 'reduce',
  })
  let ready
  const pending = new Promise(done => {
    ready = done
  })
  const errors = []
  p.on('pageerror', err => errors.push(err.message))
  p.on('console', message => {
    if (message.type() === 'error') errors.push(message.text().slice(-180))
  })
  p.setDefaultTimeout(7500)
  await p.route('**/*', async request => {
    const url = new URL(request.request().url())
    const file = resolve(docs, '.' + url.pathname)
    if (url.pathname === '/favicon.ico') return request.fulfill({ status: 204 })
    if (
      url.origin !== source ||
      !/^\/(workshop|assets)\/[a-zA-Z0-9._-]+$/.test(url.pathname) ||
      !existsSync(file)
    ) {
      errors.push('Unexpected request ' + url.pathname)
      return request.abort()
    }
    if (url.pathname === '/workshop/app.js') await pending
    return request.fulfill({ status: 200, body: read(file), contentType: types[extname(file)] })
  })
  const at = s => p.locator(s)
  const click = el => (mobile ? el.tap() : el.click())
  const capture = async (label, area) => {
    if (!cli.includes('--shots')) return
    if (area) await area.scrollIntoViewIfNeeded()
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({
      path: resolve(shots, browser.browserType().name() + '-' + width + '-' + label + '.png'),
    })
  }
  try {
    await p.goto(source + '/workshop/renderer.html', { waitUntil: 'commit' })
    const field = p.getByLabel('Route name', { exact: true })
    const activate = at('#connect-ticket')
    const pass = at('#ticket output')
    await field.waitFor()
    assert.equal(await at('#rack .tag').count(), 5)
    assert.ok(await at('#shift').isDisabled())
    assert.ok(await activate.isDisabled())
    assert.equal(await pass.textContent(), 'North loop')
    assert.ok((await at('#chart-root table').count()) > 0, 'data table in server HTML')
    await field.fill('South & <Cliff>')
    const state = await field.evaluate(input => {
      input.setSelectionRange(2, 7, 'backward')
      window.earlyField = input
      window.firstButton = document.querySelector('#rack .tag')
      return [input.selectionStart, input.selectionEnd, input.selectionDirection]
    })
    ready()
    await p.waitForFunction(() => !document.querySelector('#shift').disabled)
    assert.ok(await p.evaluate(() => window.firstButton === document.querySelector('#rack .tag')))
    assert.equal(await field.inputValue(), 'South & <Cliff>')
    assert.equal(await pass.textContent(), 'North loop')
    await field.press('Enter')
    await p.waitForFunction(
      () => document.querySelector('#ticket output').textContent === 'South & <Cliff>',
    )
    assert.equal(await pass.locator('*').count(), 0)
    assert.deepEqual(
      await field.evaluate(e => [e.selectionStart, e.selectionEnd, e.selectionDirection]),
      state,
    )
    assert.ok(await field.evaluate(e => e === window.earlyField && document.activeElement === e))
    assert.match(await at('#ticket-note').textContent(), /same field kept your edit/)
    await p.keyboard.insertText('X')
    assert.equal(await pass.textContent(), await field.inputValue())
    await field.fill('Harbour express')
    await click(p.getByRole('button', { name: 'A · 0', exact: true }))
    await click(at('#shift'))
    assert.equal(await at('#rack .tag').nth(1).textContent(), 'A · 1')
    assert.equal(await at('#rack [data-moved] button').getAttribute('data-station'), 'E')
    assert.match(await at('#key-result').textContent(), /1 DOM move \(E\).*0 new elements/)
    assert.equal(await pass.textContent(), 'Harbour express')
    await p.evaluate(() => window.scrollTo(0, 0))
    await capture('rotated')
    await capture('ticket', at('.ticket-demo'))
    await click(activate)
    assert.equal(await field.inputValue(), 'North loop')
    await field.fill('山の北口')
    assert.equal(await pass.textContent(), 'North loop')
    await click(activate)
    assert.equal(await pass.textContent(), '山の北口')
    await field.fill('A'.repeat(42))
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(overflow <= 1, 'long names fit ' + width + 'px')
    assert.equal(await at('#rack .tag').nth(1).textContent(), 'A · 1')
    assert.deepEqual(errors, [])
    console.log(
      browser.browserType().name(),
      width,
      'static HTML, early input, Enter, reset, tap, move and repeated typing verified',
    )
  } finally {
    ready()
    await p.close()
  }
}
for (const engine of [chromium, webkit, firefox]) {
  if (
    cli.some(x => ['--chromium', '--webkit', '--firefox'].includes(x)) &&
    !cli.includes('--' + engine.name())
  )
    continue
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
    ])
      await exercise(browser, w, h)
  } finally {
    await browser.close()
  }
}
