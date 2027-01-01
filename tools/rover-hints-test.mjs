// Test real playback and menu gestures against a private, disposable server.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { lap } from '../tests/rover-online-kit.mjs'
import { putDrive } from '../web/rover-pack/wire.mjs'
import { daily, dayKit, today } from '../web/rover-pack/calendar.mjs'
import { game } from '../tests/rover-online-kit.mjs'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'

const option = k => process.argv.find(s => s.startsWith('--' + k + '='))?.slice(k.length + 3)
const shots = option('shots')
const apple = process.argv.includes('--webkit')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: option('from') || process.env.VEYRA_SITE, lab: true })
assert.ok(server.socket.startsWith('ws://127.0.0.1:'))
const errors = []
let browser, p, stage
const note = s => {
  stage = s
  console.log(s)
}
async function photo(name) {
  if (shots) await p.screenshot({ path: path.join(shots, name + '.jpg'), quality: 94 })
}
const hint = () => p.locator('.rr-control-tip:visible')
const wait = async wanted => hint().waitFor({ state: wanted ? 'visible' : 'hidden', timeout: 1800 })
const act = what => p.locator('[data-act="' + what + '"]:visible').first()
const one = css => p.locator(css).first()
const screen = name => p.waitForFunction(s => rally.screen === s, name)
const holder = '.rk-record .rk-holder'
const watch = '.rk-record .rv-watch'
async function open(w, h, mobile) {
  const page = await browser.newPage({
    viewport: { width: w, height: h },
    hasTouch: mobile,
    isMobile: mobile,
  })
  page.setDefaultTimeout(13000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  await page.goto(server.url)
  await firstDrive(page)
  await page.waitForFunction(() => rally.pack?.net.state.features.boards)
  await page.evaluate(async () => {
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
    rally.profile.settings.reduced = true
    await rally.pack.net.rename('Atlas')
  })
  return page
}
async function clocks() {
  const errors = await p.evaluate(() => {
    const checks = []
    for (const [where, label] of [
      ['.rk-record', '.rk-holder'],
      ['.rv-pilot-record', '.pilot-result'],
      ['.board li', '.row-line'],
      ['.posted-row', '.posted-driver'],
    ])
      for (const entry of document.querySelectorAll(where)) {
        const holder = entry.querySelector(label)
        const play = entry.querySelector('.rv-watch')
        if (!holder || !play) continue
        const a = holder.getBoundingClientRect(),
          b = play.getBoundingClientRect()
        if (!b.width || !b.height) continue
        const offset = Math.abs(a.y + a.height / 2 - b.y - b.height / 2)
        const overlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
        if (
          offset > 1 ||
          overlap > 1 ||
          b.width < 43.99 ||
          b.height < 43.99 ||
          b.left < 0 ||
          b.right > innerWidth + 1
        )
          checks.push([where, offset, overlap, b.width, b.height, b.x, b.y])
      }
    return checks
  })
  assert.deepEqual(errors, [])
}
async function within(button) {
  await wait(true)
  const b = await button.boundingBox(),
    r = await hint().boundingBox()
  const view = p.viewportSize()
  assert.ok(
    r.x >= 0 && r.x + r.width <= view.width + 1 && r.y >= 0 && r.y + r.height <= view.height + 1,
    JSON.stringify(r),
  )
  assert.ok(
    r.y + r.height <= b.y + 1 || r.y >= b.y + b.height - 1,
    'hint overlaps button: ' + JSON.stringify([r, b]),
  )
  assert.equal(await button.getAttribute('title'), null)
}
async function desktop() {
  p = await open(1440, 900, false)
  note('Home and rankings')
  await act('tables').hover()
  await p.waitForTimeout(430)
  assert.equal(await hint().count(), 0)
  await act('tables').click()
  await act('table-refresh').hover()
  await within(act('table-refresh'))
  await photo('refresh')
  await act('table:today').click()
  for (const selector of ['.rk-caption .rv-watch', '.rk-list .rv-watch']) {
    const replay = one(selector)
    await replay.waitFor()
    await replay.hover()
    await within(replay)
  }
  await photo('daily')
  await act('table:circuits').click()
  await one(watch).waitFor()
  await clocks()
  note('Independent hover and keyboard')
  await one(holder).hover()
  await p.waitForTimeout(340)
  assert.equal(await hint().count(), 0)
  const color = locator => locator.evaluate(el => getComputedStyle(el).backgroundColor)
  const hover = await color(one(holder))
  await photo('driver')
  await one(watch).hover()
  await within(one(watch))
  assert.notEqual(await color(one(holder)), hover)
  assert.match(await hint().innerText(), /Nova/)
  await photo('watch')
  await p.mouse.move(0, 0)
  await wait(false)
  await one(holder).focus()
  // On macOS, WebKit can reserve Tab for text fields. Use the game's directional navigation.
  await p.keyboard.press(apple ? 'ArrowRight' : 'Tab')
  assert.equal(await one(watch).evaluate(el => el === document.activeElement), true)
  await within(one(watch))
  await photo('keyboard')
  await p.keyboard.press('Escape')
  await wait(false)
  await screen('tables')
  await one(holder).click()
  note('Profile playback and return')
  await act('pilot-tab:times').click()
  const film = one('.card-box .rv-pilot-record .rv-watch')
  await film.waitFor()
  await clocks()
  await film.hover()
  await within(film)
  await photo('profile')
  await p.evaluate(() => {
    const net = rally.pack.net
    const ghost = net.ghost.bind(net)
    net.ghost = async id => {
      await new Promise(resolve => setTimeout(resolve, 260))
      return ghost(id)
    }
  })
  await film.click()
  await p.locator('.card-box .rv-watch[aria-busy=true]').first().waitFor()
  assert.equal(await p.locator('.rk-holder + .rv-watch[aria-busy=true]').count(), 0)
  await screen('replay')
  await wait(false)
  const forward = act('review-jump:1')
  await forward.hover()
  await within(forward)
  await photo('playback')
  await act('standings').click()
  await screen('tables')
  await film.waitFor()
  await act('card-close').click()
  await one(watch).hover()
  await wait(true)
  await p.evaluate(() => document.querySelector('.rk-scroll').scrollBy(0, 150))
  await wait(false)
  await p.close()
}

async function touch(button) {
  const r = await button.boundingBox()
  const pt = { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  if (!apple) {
    const protocol = await p.context().newCDPSession(p)
    const down = () =>
      protocol.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] })
    const up = () =>
      protocol.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await down()
    await within(button)
    await up()
    await protocol.detach()
  } else {
    // Playwright WebKit exposes a short tap only. Exercise the browser's
    // PointerEvent flow for hold, then use a genuine tap for the action.
    const event = type =>
      button.evaluate((el, type) => {
        el.dispatchEvent(
          type === 'click'
            ? new MouseEvent('click', { detail: 1, bubbles: true, cancelable: true })
            : new PointerEvent(type, {
                pointerId: 4,
                pointerType: 'touch',
                isPrimary: true,
                bubbles: true,
                button: 0,
              }),
        )
      }, type)
    await event('pointerdown')
    await within(button)
    await event('pointerup')
    await event('click')
  }
}
async function mobile() {
  p = await open(390, 844, true)
  await act('tables').tap()
  await act('table:circuits').tap()
  await one(watch).waitFor()
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
  ]) {
    note('Touch ' + width + ' × ' + height)
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(200)
    await clocks()
    if (width === 320) {
      // Scrolling cancels a pending hold rather than showing stale help.
      await one(watch).evaluate(el => {
        const params = {
          pointerId: 82,
          pointerType: 'touch',
          isPrimary: true,
          bubbles: true,
          button: 0,
        }
        el.dispatchEvent(new PointerEvent('pointerdown', params))
        el.dispatchEvent(new PointerEvent('pointermove', { ...params, clientY: 44 }))
        el.dispatchEvent(new PointerEvent('pointercancel', params))
      })
      await p.waitForTimeout(560)
      await wait(false)
    }
    const button = one(watch)
    await button.scrollIntoViewIfNeeded()
    await touch(button)
    await p.waitForTimeout(115)
    await screen('tables')
    await within(button)
    await photo('touch-' + width)
    await button.tap()
    await screen('replay')
    await wait(false)
    await act('standings').tap()
    await screen('tables')
    await one(watch).waitFor()
  }
  note('Circuit and personal rows')
  await act('table-track:0').tap()
  await screen('circuit')
  const row = one('.board .rv-watch')
  await row.waitFor()
  await clocks()
  await row.scrollIntoViewIfNeeded()
  await touch(row)
  await photo('board')
  await row.tap()
  await screen('replay')
  await act('standings').tap()
  await screen('circuit')
}
try {
  const nova = server.records.create(Buffer.alloc(32, 28), 'Nova', 2)
  const day = daily(today(), game.list.length)
  const kit = dayKit(day, { kind: 'courier', skin: 2 }, game.track(day))
  for (const [driver, hold] of [
    [nova, 1],
    [server.records.create(Buffer.alloc(32, 29), 'Sora', 3), 0.72],
  ]) {
    const race = lap({ ...day, mode: 'daily', loadout: kit, hold, seconds: 340 })
    server.records.record({
      ...race,
      player: driver.id,
      kind: 'daily',
      mode: 'daily',
      track: day.day,
      real: day.track,
      sky: day.sky,
      rule: day.rule,
      inputs: putDrive(race.inputs),
    })
  }
  const path = lap({ track: 0, loadout: { kind: 'courier', skin: 2 } })
  server.records.record({ ...path, player: nova.id, kind: 'lap', inputs: putDrive(path.inputs) })
  for (let n = 1; n < 6; n++) {
    const sample = lap({ track: n, loadout: { kind: 'courier', skin: 2 } })
    server.records.record({
      ...sample,
      player: nova.id,
      kind: 'lap',
      inputs: putDrive(sample.inputs),
    })
  }
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple ? {} : { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }),
  })
  await desktop()
  await mobile()
  assert.deepEqual(errors, [])
  console.log('Passed', apple ? 'WebKit' : 'Chromium')
} catch (e) {
  console.log('Failed at', stage, errors)
  await photo('failed').catch(() => {})
  throw e
} finally {
  await browser?.close()
  await server.close()
}
