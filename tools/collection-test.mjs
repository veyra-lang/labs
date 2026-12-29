import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

if (!process.argv[2]) throw Error('Pass the extracted collection directory.')
const root = resolve(process.argv[2]),
  out = resolve('.tmp/collection-check')
mkdirSync(out, { recursive: true })
const catalog = JSON.parse(read(join(root, 'collection.json')))
const pageUrl = pathToFileURL(join(root, 'index.html')).href
const records = catalog.programs
assert.equal(new Set(records.map(it => it.id)).size, records.length)
const full = process.argv.includes('--open-all')

// Playwright synchronizes WebKit animations by briefly adding "body {}"
// during screenshots. Verify both the exact addition and its CSP rejection.
// Normal loading, navigation and accessibility checks run outside this probe.
async function preview(page, name, width, errors) {
  const readProbe = await page.evaluateHandle(() => {
    const styles = [],
      blocked = []
    const observer = new MutationObserver(list => {
      for (const change of list)
        for (const node of change.addedNodes)
          if (node.nodeName === 'STYLE') styles.push([change.target.nodeName, node.textContent])
    })
    const policy = e => blocked.push([e.effectiveDirective, e.blockedURI, e.disposition])
    observer.observe(document, { childList: true, subtree: true })
    document.addEventListener('securitypolicyviolation', policy)
    return () => {
      observer.disconnect()
      document.removeEventListener('securitypolicyviolation', policy)
      return { styles, blocked }
    }
  })
  await page.screenshot({ path: join(out, name + '-' + width + '.jpg'), quality: 93 })
  const observed = await readProbe.evaluate(async read => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return read()
  })
  await readProbe.dispose()
  if (name === 'webkit' && observed.styles.length) {
    assert.deepEqual(observed.styles, [['HEAD', 'body {}']])
    assert.deepEqual(observed.blocked, [['style-src-elem', 'inline', 'enforce']])
    assert.equal(errors.length, 1)
    assert.match(errors[0], /^Refused to apply a stylesheet .*style-src directive/)
  } else {
    assert.deepEqual(observed, { styles: [], blocked: [] })
    assert.deepEqual(errors, [])
  }
}

async function exercise(game, id, name) {
  if (id === 'wheel') {
    await game.click('#go')
    await game.waitForFunction(() => Number(document.querySelector('#speed').textContent) >= 3)
    await game.keyboard.down('KeyS')
    await game.waitForFunction(() => Number(document.querySelector('#speed').textContent) < 1)
    await game.keyboard.up('KeyS')
    await game.waitForFunction(() => Number(document.querySelector('#speed').textContent) >= 3)
    await game.click('#pause')
    await game.locator('#dialog[open][data-card=pause]').waitFor()
    const stopped = await game.innerText('#time')
    await game.click('#close')
    await game.waitForFunction(t => document.querySelector('#time').innerText !== t, stopped)
    console.log(name, 'Moonwheel accelerated, braked and resumed')
  }
  if (id === 'arcade') {
    await game.locator('[data-act=play]').first().click()
    await game.waitForFunction(() => Number(document.querySelector('#ammo')?.textContent) > 0)
    const rounds = Number(await game.innerText('#ammo'))
    await game.keyboard.down('KeyZ')
    await game.waitForFunction(n => Number(document.querySelector('#ammo').textContent) < n, rounds)
    await game.keyboard.up('KeyZ')
    await game.keyboard.press('KeyP')
    await game.locator('[data-act=resume]').waitFor()
    const stopped = await game.innerText('#timer')
    await game.click('[data-act=resume]')
    await game.waitForFunction(t => document.querySelector('#timer').innerText !== t, stopped)
    console.log(name, 'Fizz Riot fired a shot, paused and resumed')
  }
  if (id === 'ledger') {
    // A visible shell alone is insufficient if the model worker failed.
    const first = game.locator('#chart .pair').first()
    await first.waitFor()
    assert.equal(await first.locator('span').innerText(), 'Austin')
    assert.equal(await first.locator('strong').innerText(), '16,959')
    await game.locator('#fields select').nth(4).selectOption('1')
    assert.equal(await first.locator('strong').innerText(), '12,749')
    await game.click('#reset-plan')
    assert.equal(await first.locator('strong').innerText(), '16,959')
    console.log(name, 'Ledger loaded the local model, filtered orders and restored the answer')
  }
}
for (const driver of [chromium, webkit]) {
  const browser = await driver.launch({
    headless: true,
    ...(driver === chromium ? { channel: 'chromium', args: ['--use-angle=metal'] } : {}),
  })
  const name = driver.name()
  try {
    const context = await browser.newContext({
      // WebKit's offline flag also blocks file: navigations. The context
      // intercepts and rejects every web request in either browser.
      offline: driver === chromium,
      serviceWorkers: 'block',
      viewport: { width: 1366, height: 840 },
      reducedMotion: 'reduce',
    })
    const issues = []
    context.on('request', req => {
      if (/^https?:/.test(req.url())) issues.push(req.url())
    })
    await context.route(/^https?:/, route => route.abort('internetdisconnected'))
    await context.routeWebSocket(/^wss?:/, socket => {
      issues.push(socket.url())
      return socket.close()
    })
    const page = await context.newPage()
    page.on('pageerror', err => issues.push(String(err)))
    let screenshotErrors
    page.on('console', m => {
      if (m.type() === 'error') (screenshotErrors ?? issues).push(m.text().slice(-270))
    })
    page.setDefaultTimeout(11000)
    await page.goto(pageUrl)
    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    const paths = await page
      .locator('a.entry')
      .evaluateAll(nodes => nodes.map(el => el.getAttribute('href')))
    assert.deepEqual(paths.sort(), records.map(r => r.path).sort())
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        [...document.images].map(img => {
          img.loading = 'eager'
          return img.decode()
        }),
      )
    })
    for (const width of [1440, 1024, 980, 768, 600, 390, 320]) {
      await page.setViewportSize({ width, height: width > 900 ? 960 : 840 })
      const metrics = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('a.entry')]
        return {
          scroll: document.documentElement.scrollWidth,
          loaded: cards.filter(el => el.querySelector('img').naturalWidth > 0).length,
          clipped: cards.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.innerText),
          min: Math.min(...cards.map(el => el.querySelector('img').getBoundingClientRect().height)),
          css: getComputedStyle(document.querySelector('body')).fontFamily,
          fonts: [...document.fonts].map(f => f.status),
        }
      })
      assert.ok(metrics.scroll <= width + 1, JSON.stringify(metrics))
      assert.equal(metrics.loaded, records.length)
      assert.deepEqual(metrics.clipped, [])
      assert.ok(metrics.min > 105, JSON.stringify(metrics))
      assert.match(metrics.css, /Manrope/)
      assert.deepEqual(metrics.fonts, ['loaded', 'loaded'])
      screenshotErrors = []
      await preview(page, name, width, screenshotErrors)
      screenshotErrors = undefined
    }
    await page.setViewportSize({ width: 1250, height: 840 })
    for (const id of ['games', 'simulations', 'tools']) {
      const category = page.locator('nav a[href="#' + id + '"]')
      await category.focus()
      await page.keyboard.press('Enter')
      await page.waitForURL(pageUrl + '#' + id)
      assert.ok(Math.abs((await page.locator('#' + id).boundingBox()).y) < 80)
    }
    await page.locator('footer a[href="#top"]').click()
    await page.waitForURL(pageUrl + '#top')
    const axe = read(new URL(import.meta.resolve('axe-core/axe.min.js')), 'utf8')
    await page.evaluate(axe)
    const failures = await page.evaluate(async () => {
      const r = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })
      return r.violations.map(v => [v.id, v.nodes[0].target])
    })
    assert.deepEqual(failures, [])
    assert.deepEqual(issues, [])
    console.log(name, records.length, 'previews, seven layouts, category links and keyboard checks')
    if (full)
      for (const record of records) {
        const game = await context.newPage()
        game.setDefaultTimeout(12000)
        game.on('pageerror', err => issues.push([record.id, err.message]))
        game.on('console', m => {
          if (m.type() === 'error') issues.push([record.id, m.text().slice(-270)])
        })
        const response = await game.goto(pathToFileURL(join(root, record.path)).href, {
          waitUntil: 'load',
        })
        if (response) assert.ok(response.ok(), record.id)
        await game.waitForTimeout(380)
        const visible = await game.evaluate(() => ({
          title: document.title,
          language: document.documentElement.lang,
          switches: document.querySelectorAll('button#lang, button[data-act="language"]').length,
          controls: document.querySelectorAll('button,a,input,select,textarea,canvas').length,
          text: document.body.innerText.trim().length,
        }))
        assert.equal(visible.language, 'en', record.id + ' should open in English')
        assert.equal(visible.switches, 0, record.id + ' should have one English interface')
        assert.ok(
          visible.title && visible.controls && visible.text,
          record.id + ' ' + JSON.stringify(visible),
        )
        await exercise(game, record.id, name)
        await game.close()
        console.log(name, record.id, visible.title)
      }
    assert.deepEqual(issues, [])
  } finally {
    await browser.close()
  }
}
