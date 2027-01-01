// Two independent test drivers, one real local queue, no external server.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
const arg = k => process.argv.find(x => x.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from') || process.env.VEYRA_SITE, lab: true })
const errors = []
let browser, a, b
const click = (p, act) =>
  p
    .locator('[data-act="' + act + '"]:visible')
    .first()
    .tap()
async function snapshot(p, name) {
  if (shots) await p.screenshot({ path: path.join(shots, name + '.jpg'), quality: 92 })
}
async function open(name) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const p = await context.newPage()
  p.setDefaultTimeout(20000)
  p.on('pageerror', e => {
    errors.push(e.message)
    console.log('error', e.stack?.slice(0, 450))
  })
  p.on('console', m => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.log('console', m.text().slice(0, 480))
    }
  })
  await p.goto(server.url)
  await firstDrive(p, name === 'Orion' ? 'pebble' : 'goose')
  await p.waitForFunction(() => rally.pack.net.state.link === 'on')
  await p.evaluate(async name => {
    rally.profile.settings.quality = 0
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
    rally.pack.profile.seen.name = true
    rally.profile.name = name
    await rally.pack.net.rename(name)
  }, name)
  return p
}

const together = fn => Promise.all([a, b].map(fn))
const size = async (p, width, height, name) => {
  await p.setViewportSize({ width, height })
  await p.waitForTimeout(200)
  const over = await p.evaluate(() => {
    const root =
      document.querySelector('dialog.match-options[open]') ||
      document.querySelector('.mp-stage') ||
      document.querySelector('.match-hub')
    const visible = e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0
    return [...root.querySelectorAll('button,input')]
      .filter(visible)
      .filter(el => {
        const { left, right } = el.getBoundingClientRect()
        return left < -1 || right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2
      })
      .map(el => [el.dataset.act || el.innerText, el.scrollWidth, el.clientWidth])
  })
  assert.deepEqual(over, [], name + ' ' + width + ' overflows ' + JSON.stringify(over))
  await snapshot(p, name + '-' + width)
}
const waitScreen = (p, name) => p.waitForFunction(name => rally.screen === name, name)
const race = p =>
  p.waitForFunction(
    () =>
      window.rally?.screen === 'race' &&
      rally.race.net &&
      rally.race.plan.ranked &&
      rally.race.race.tick > 90,
  )
const seat = p =>
  p.evaluate(() => [
    rally.pack.net.room.code,
    rally.race.plan.track,
    rally.race.me,
    rally.race.players.map(v => v.name),
  ])
const resumed = async (p, before) => {
  await race(p)
  assert.deepEqual(await seat(p), before)
  assert.ok(
    await p.evaluate(
      () => rally.race.net.metrics.checks >= 0 && rally.pack.net.room.players.length === 2,
    ),
  )
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple ? {} : { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }),
  })
  a = await open('Orion')
  b = await open('Juniper')
  await b.setViewportSize({ width: 844, height: 390 })
  await together(p => click(p, 'online'))
  await click(a, 'find')
  await a.locator('.mp-search').waitFor()
  await click(b, 'find')
  await together(p => p.locator('.mp-setup').waitFor())
  await together(p => click(p, 'accept-race'))
  await together(race)
  const before = await seat(a)
  console.log('Started')
  await a.reload()
  await resumed(a, before)
  await snapshot(a, 'resumed')
  console.log('Reload restored the same grid')
  const context = a.context()
  const fresh = await context.newPage()
  fresh.on('pageerror', x => errors.push(x.message))
  await a.close()
  a = fresh
  a.setDefaultTimeout(22000)
  await a.goto(server.url)
  await resumed(a, before)
  console.log('Reopened in a fresh tab with the same profile')
  await a.evaluate(() => {
    rally.pack.profile.touch.latch = true
  })
  await a.locator('.gas').tap()
  await a.waitForFunction(() => rally.race.race.cars[rally.race.me].speed > 1)
  await snapshot(a, 'driving')
  await click(a, 'pause')
  await click(a, 'leave')
  await a.locator('.rank-leave[open]').waitFor()
  await size(a, 320, 568, 'confirm')
  await size(a, 844, 390, 'confirm')
  await size(a, 390, 844, 'confirm')
  await a.locator('.rank-leave [data-stay]').tap()
  assert.equal(await a.evaluate(() => rally.screen), 'pause')
  await click(a, 'resume')
  await race(a)
  await click(a, 'pause')
  await click(a, 'leave')
  await a.locator('.rank-leave [data-exit]').tap()
  await waitScreen(a, 'online')
  await a.locator('[data-act=find][data-held=wait]:disabled').waitFor()
  await snapshot(a, 'server-lock')
  await a.reload()
  await a.waitForFunction(
    () => window.rally?.screen === 'home' && rally.pack.net.state.link === 'on',
  )
  await click(a, 'online')
  await a.locator('[data-act=find][data-held=wait]:disabled').waitFor()
  const label = await a.locator('[data-act=find] b').innerText()
  assert.match(label, /2:[0-5][0-9]|3:00/)
  await size(a, 320, 568, 'cooldown')
  await size(a, 390, 844, 'cooldown')
  await click(a, 'quick-play')
  await a.locator('.mp-search').waitFor()
  assert.ok(!(await a.evaluate(() => rally.pack.net.room.ranked)))
  await click(a, 'leave-net')
  await waitScreen(a, 'online')
  await click(a, 'create')
  await a.locator('.room-code').waitFor()
  await click(a, 'leave-net')
  await waitScreen(a, 'online')
  await click(a, 'home')
  await waitScreen(a, 'home')
  await click(a, 'player')
  await waitScreen(a, 'player')
  assert.deepEqual(errors, [])
  console.log('Cancel and confirm, live timer, blocked Ranked, Quick Play, room and profile passed')
} catch (e) {
  for (const [p, n] of [
    [a, 'a'],
    [b, 'b'],
  ])
    if (p && !p.isClosed()) {
      await snapshot(p, 'failed-' + n).catch(() => {})
      console.log(
        n,
        await p
          .evaluate(() => [
            rally.screen,
            rally.pack.net.room?.status,
            document.body.innerText.trim().slice(0, 220),
          ])
          .catch(() => null),
      )
    }
  throw e
} finally {
  await browser?.close()
  await server.close()
}
