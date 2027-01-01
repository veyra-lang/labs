// User journeys through a real local page. The lab clock changes only on
// the guest client. A linked career must always use server UTC.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { DAY, today } from '../web/rover-pack/calendar.mjs'
const arg = k => process.argv.find(a => a.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from') || process.env.VEYRA_SITE, lab: true })
assert.ok(server.socket.startsWith('ws://127.0.0.1:'))
const now = today()
const errors = []
let browser, p
const click = action =>
  p
    .locator('[data-act="' + action + '"]:visible')
    .first()
    .tap()
async function photo(tag) {
  if (shots) await p.screenshot({ path: path.join(shots, tag + '.jpg'), quality: 94 })
}
const read = () =>
  p.evaluate(() => {
    const q = rally.pack
    return {
      credits: rally.profile.credits,
      xp: q.profile.xp,
      visit: q.profile.visits,
      history: q.profile.history,
      daily: q.profile.days,
      screen: rally.screen,
      linked: q.sync?.linked,
      modal: !!document.querySelector('dialog[open]'),
    }
  })
async function open(day) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  p = page
  page.setDefaultTimeout(10000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 170))
  })
  await page.addInitScript(
    stamp => {
      window.roverNow = +(sessionStorage.getItem('testDay') || stamp)
    },
    day * DAY + DAY / 2,
  )
  await page.goto(server.url)
  await firstDrive(page)
  await page.waitForFunction(() => rally.pack.net.state.features.progress)
  await page.waitForFunction(() => rally.pack.profile.visits?.streak === 1)
  const first = await read()
  assert.equal(first.credits, 60)
  assert.equal(first.xp, 0)
  assert.equal(first.modal, false)
  assert.equal(first.screen, 'home')
  await page.evaluate(() => {
    rally.profile.settings.quality = 0
    rally.profile.settings.muted = true
  })
}
async function wake(day) {
  await p.evaluate(
    stamp => {
      sessionStorage.setItem('testDay', stamp)
      window.roverNow = stamp
      document.dispatchEvent(new Event('visibilitychange'))
    },
    day * DAY + DAY / 2,
  )
}
async function arrive(day) {
  await wake(day)
  await p.waitForFunction(day => rally.pack.profile.visits.last === day, day)
  const result = await read()
  assert.equal(result.modal, false)
  assert.equal(result.screen, 'home')
  assert.equal(result.daily.last, 0)
  return result
}
async function profile(open = true) {
  await click('player')
  const details = p.locator('.daily-visit')
  await details.waitFor()
  if (open) await details.locator('summary').tap()
  return details
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple ? {} : { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }),
  })
  const first = now - 29
  await open(first)
  console.log('Day one, no payout')
  await profile(false)
  await photo('day-1')
  await click('home')
  const previous = await arrive(first + 1)
  assert.equal(previous.credits, 63)
  assert.equal(previous.xp, 10)
  assert.equal(previous.history.length, 1)
  await p.reload()
  await p.locator('.race-now').waitFor()
  assert.deepEqual((await read()).history, previous.history)
  await arrive(first + 2)
  const milestone = await profile()
  await milestone.scrollIntoViewIfNeeded()
  await photo('day-3')
  await click('home')
  for (let i = 3; i < 30; i++) await arrive(first + i)
  const full = await read()
  assert.equal(full.visit.streak, 30)
  assert.equal(full.credits, 147)
  assert.equal(full.xp, 290)
  assert.equal(full.history.length, 12)
  assert.equal(full.history[0].visitDay, now)
  assert.deepEqual(full.history[0].items, ['Solar crown trail & underglow'])
  console.log('Day 30 paid once')
  const details = await profile()
  assert.equal(await details.locator('.won').count(), 3)
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [1024, 768],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(150)
    if (!(await details.evaluate(d => d.open))) await details.locator('summary').tap()
    await details.evaluate(d => d.scrollIntoView({ block: 'start' }))
    const over = await details.evaluate(d =>
      [d, d.querySelector('summary'), ...d.querySelectorAll('li')].some(
        n => n.scrollWidth > n.clientWidth + 2,
      ),
    )
    assert.equal(over, false, 'Visit row overflows at ' + width)
    await photo('visit-' + width)
  }
  await click('home')
  await p.setViewportSize({ width: 390, height: 844 })
  await click('wallet')
  await p.locator('.pay-history summary').tap()
  await p.locator('.pay-history [data-past="0"]').tap()
  await photo('receipt')
  assert.match(await p.locator('.wallet-sheet').innerText(), /Solar crown trail & underglow/)
  await p.locator('.wallet-sheet footer button').first().tap()
  await p.evaluate(() => rally.go('style'))
  await click('look:glow')
  await click('look-pick:glow:corona')
  await click('look-wear')
  await click('look:trail')
  await click('look-pick:trail:comet')
  await click('look-wear')
  await photo('comet')
  assert.deepEqual(
    await p.evaluate(() => [rally.pack.profile.looks.glow, rally.pack.profile.looks.trail]),
    ['corona', 'comet'],
  )
  await p.close()
  await open(now - 1)
  await p.evaluate(async () => {
    await rally.pack.net.rename('Pilot')
    await rally.pack.sync.flush(true)
  })
  await p.evaluate(() => rally.pack.sync.flush())
  await p.waitForFunction(day => rally.pack.profile.visits.last === day, now)
  const linked = await read()
  assert.equal(linked.linked, true)
  assert.equal(linked.credits, 63)
  assert.equal(linked.xp, 10)
  await wake(now + 120)
  await p.reload()
  await p.locator('.race-now').waitFor()
  await p.waitForFunction(() => rally.pack.net.state.features.progress)
  await p.evaluate(() => rally.pack.sync.flush())
  assert.deepEqual((await read()).history, linked.history)
  assert.equal((await read()).credits, 63)
  assert.deepEqual(errors, [])
  console.log(
    'Guest, permanent cosmetics and server-controlled visits passed',
    apple ? 'WebKit' : 'Chromium',
  )
} catch (e) {
  console.log('Errors', errors)
  console.log(
    'State',
    await p
      ?.evaluate(() => [
        window.rally?.screen,
        window.rally?.pack?.profile.visits,
        document.body.innerText.slice(0, 100),
      ])
      .catch(() => null),
  )
  await photo('failed').catch(() => {})
  throw e
} finally {
  await browser?.close()
  await server.close()
}
