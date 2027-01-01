// Only the isolated browser's laboratory clock changes. The local server
// retains its own UTC date, so a mismatched system clock can be verified.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
const arg = k => process.argv.find(x => x.startsWith('--' + k + '='))?.slice(k.length + 3)
const dir = arg('shots'),
  apple = process.argv.includes('--webkit')
if (dir) await mkdir(dir, { recursive: true })
const server = await preview({ site: arg('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    hasTouch: true,
  })
  p.setDefaultTimeout(18000)
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(() => {
    const real = Date.now
    Date.now = () => real() + 86400000
  })
  await p.goto(server.url)
  await firstDrive(p)
  const card = p.locator('.home-day')
  await card.waitFor()
  const end = (Math.floor(Date.now() / 86400000) + 1) * 86400000
  await p.waitForFunction(
    day => Number(document.querySelector('.home-day')?.dataset.raceDay) === day,
    end / 86400000 - 1,
  )
  const clock = card.locator('[data-day-clock]')
  const old = await clock.textContent()
  await p.waitForFunction(
    old => document.querySelector('[data-day-clock]')?.textContent !== old,
    old,
  )
  await p.evaluate(end => {
    window.roverNow = end - 12781000
    rally.pack.menus.tell()
  }, end)
  assert.equal(await clock.textContent(), '03:33:01')
  await p.evaluate(() => document.fonts.ready)
  // The same two lines as in a populated leaderboard, including a long name.
  await p.evaluate(() => {
    const target = document.querySelector('[data-day-leader]')
    target.innerHTML =
      '<i class="avatar"></i><span class="record-driver">LongRacerName999</span><span class="record-time">1:12.899</span>'
  })
  const sizes = [
    [1440, 900],
    [1280, 800],
    [1024, 700],
    [844, 390],
    [768, 1024],
    [568, 320],
    [390, 844],
    [320, 568],
  ]
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(180)
    const result = await card.evaluate(el => {
      const rect = n => n.getBoundingClientRect(),
        timer = el.querySelector('time'),
        b = rect(timer)
      const other = [
        ...el.querySelectorAll(':scope>b,:scope>strong,.record-time,.record-driver'),
      ].map(n => [n, rect(n)])
      const photo = rect(el.querySelector(':scope>img'))
      if (photo.left > rect(el).left + 2) throw Error('preview left its column')
      const title = rect(el.querySelector(':scope>b')),
        driver = rect(el.querySelector('[data-day-leader]'))
      if (driver.width && title.right > driver.left + 1)
        throw Error('daily caption overlaps the driver')
      const clash = other
        .filter(
          ([n, r]) =>
            r.height > 0 &&
            r.left < b.right - 0.5 &&
            r.right > b.left + 0.5 &&
            r.bottom > b.top + 0.5 &&
            r.top < b.bottom - 0.5,
        )
        .map(([n]) => n.className || n.nodeName)
      const c = rect(el)
      return {
        clash,
        day: timer.textContent,
        scope: timer.closest('button').getAttribute('aria-describedby'),
        inside:
          b.width > 5 &&
          b.height > 5 &&
          b.right <= c.right + 0.5 &&
          b.bottom <= c.bottom + 0.5 &&
          b.left >= c.left - 0.5,
        overflow: timer.scrollWidth > timer.clientWidth + 1,
      }
    })
    if (dir) await card.screenshot({ path: dir + '/' + width + '.jpg', quality: 94 })
    assert.ok(
      result.inside && !result.overflow && !result.clash.length,
      JSON.stringify({ width, ...result }),
    )
    assert.equal(result.scope, 'home-until')
  }
  await p.evaluate(t => {
    window.roverNow = t - 500
    rally.pack.menus.tell()
  }, end)
  assert.equal(await clock.textContent(), '00:00:01')
  await p.evaluate(t => {
    window.roverNow = t + 4000
    document.dispatchEvent(new Event('visibilitychange'))
  }, end)
  await p.waitForFunction(
    day => Number(document.querySelector('.home-day')?.dataset.raceDay) === day,
    end / 86400000,
  )
  assert.equal(await clock.textContent(), '23:59:56')
  assert.deepEqual(errors, [])
  console.log('Held focus and track, clock drift, visibility, UTC rollover and 8 sizes passed')
} finally {
  await browser?.close()
  await server.close()
}
