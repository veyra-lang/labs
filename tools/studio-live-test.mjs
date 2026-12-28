// Exercise the editors as shipped, including their local autosave. The
// loopback server only serves the two prebuilt pages under test.
import { readFileSync as read, mkdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'

const option = key => process.argv.find(v => v.startsWith('--' + key + '='))?.split('=')[1]
const docs = resolve(option('docs') ?? 'docs', 'studio')
const pages = new Map(
  ['index.html', 'play.html'].map(name => ['/studio/' + name, read(join(docs, name))]),
)
mkdirSync('.tmp', { recursive: true })
const out = mkdtempSync(resolve('.tmp/studio-live-'))
const server = createServer((req, res) => {
  if (req.url === '/favicon.ico') return res.writeHead(204).end()
  const page = pages.get(req.url)
  if (!page || req.method !== 'GET') return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(page)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const home = 'http://127.0.0.1:' + server.address().port + '/studio/'
async function test(browser, driver, mobile, stage) {
  const tag = [driver.name(), stage ? 'stage' : 'game', mobile ? 'ru' : 'en'].join('-')
  const page = await browser.newPage({
    viewport: mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    locale: mobile ? 'ru-RU' : 'en-US',
    reducedMotion: 'reduce',
  })
  const issues = []
  page.on('pageerror', err => issues.push(err.message))
  page.setDefaultTimeout(12500)
  const hit = async selector =>
    mobile ? page.locator(selector).tap() : page.locator(selector).click()
  const pane = () => hit('button[data-pane="script"]:visible')
  const snap = id => page.screenshot({ path: join(out, tag + '-' + id + '.png') })
  const message = pattern => page.locator('#message').filter({ hasText: pattern }).waitFor()
  const loaded = () =>
    page.locator(stage ? '#canvas canvas' : '#workspace[data-ready=true]').waitFor()
  const saved = () =>
    page.locator((stage ? '#app' : '#workspace') + '[data-storage=saved]').waitFor()
  const failure = mobile ? /восстановлены на шаге/i : /returned to tick/i
  const entry = stage ? 'fn onStep() {' : 'fn advance(command: int) {'
  try {
    await page.goto(
      home + (stage ? 'index.html#orchard/' : 'play.html#sparks/') + (mobile ? 'ru' : 'en'),
    )
    await loaded()
    await pane()
    const original = await page.inputValue('#editor')
    assert(original.includes(entry), tag)
    const base = 'buffer marksForTest:int[1]\n' + original
    await page.fill('#editor', base)
    await hit('#apply')
    await saved()
    await hit('#play')
    await page.waitForFunction(() => Number(document.querySelector('#seek').max) >= 10)
    await hit('#play')
    await page.waitForFunction(
      () => document.querySelector('#play').getAttribute('aria-pressed') !== 'true',
    )
    await pane()
    const edit = base
      .replace('[1]', '[2]')
      .replace(entry, entry + ' marksForTest[1]+=1 assert marksForTest[1]<4')
    await page.fill('#editor', edit)
    await hit('#apply')
    await message(mobile ? /буфер вырос/i : /buffer grew/i)
    const tick = Number(await page.inputValue('#seek'))
    assert(tick > 0)
    const visibleNotice = async () =>
      assert(
        await page.locator('#message').evaluate(el => {
          const box = el.getBoundingClientRect()
          for (let p = el.parentElement; p; p = p.parentElement) {
            const rect = p.getBoundingClientRect()
            if (
              getComputedStyle(p).overflowY !== 'visible' &&
              (box.bottom > rect.bottom + 1 || box.top < rect.top - 1)
            )
              return false
          }
          return box.bottom <= innerHeight + 1 && box.right <= innerWidth + 1 && box.left >= -1
        }),
        tag + ' message clipped',
      )
    await visibleNotice()
    await snap('edit')
    await hit('#play')
    await message(failure)
    const notice = await page.textContent('#message')
    assert.match(notice, new RegExp('(?:tick|шаге) ' + tick + '\\.', 'i'))
    assert.match(notice, /draft|черновик/i)
    await page.waitForFunction(expected => {
      const range = document.querySelector('#seek')
      return (
        Number(range.min) === expected &&
        Number(range.max) === expected &&
        Number(range.value) === expected
      )
    }, tick)
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
      false,
    )
    assert.doesNotMatch(notice, /unreachable|\.Черновик/i)
    await visibleNotice()
    await snap('restored')
    await saved()
    assert.equal(await page.inputValue('#editor'), edit)
    await page.reload()
    await loaded()
    await page.waitForFunction(text => document.querySelector('#editor').value === text, edit)
    await page.locator('#editor').waitFor()
    await snap('draft')
    await hit(stage ? '#restore' : '#discard')
    assert.equal(await page.inputValue('#editor'), base)
    await hit('#play')
    await page.waitForFunction(() => Number(document.querySelector('#seek').max) >= 10)
    await hit('#play')
    assert.deepEqual(issues, [])
    console.log(tag, 'restored tick', tick, 'reopened draft and resumed the working game')
  } catch (error) {
    console.error(
      tag,
      issues,
      await page.locator('#message,#diagnostic,#tick,#ticks').allTextContents(),
      await page.evaluate(() =>
        Array.from(document.querySelectorAll('main,#app,#workspace'), e => ({ ...e.dataset })),
      ),
    )
    await snap('failure').catch(() => {})
    throw error
  } finally {
    await page.close()
  }
}
console.log('Screenshots', out)
try {
  const browsers = [chromium, webkit].filter(
    d => !option('engine') || d.name() === option('engine'),
  )
  assert(browsers.length, 'Use --engine=chromium or --engine=webkit')
  for (const driver of browsers) {
    const browser = await driver.launch({ headless: true })
    try {
      for (const mobile of [false, true])
        for (const stage of [true, false]) await test(browser, driver, mobile, stage)
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
