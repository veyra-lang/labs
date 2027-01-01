// node tools/rover-invite-test.mjs --from=site [--webkit] [--shots=directory]
// Two local profiles, a private room and a real authenticated response.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { preview } from './rover-preview.mjs'

const arg = name => process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3)
const apple = process.argv.includes('--webkit'),
  shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from'), lab: true })
const errors = []
const shot = async (p, key) =>
  shots && p.screenshot({ path: shots + '/' + key + '.jpg', quality: 92 })
const act = (p, key) =>
  p
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .click()
const fit = async (p, width, height) => {
  await p.setViewportSize({ width, height })
  await p.evaluate(() => new Promise(d => requestAnimationFrame(() => requestAnimationFrame(d))))
}
let browser
async function player(name, mobile) {
  const p = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  p.setDefaultTimeout(20000)
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(() => {
    const Base = WebSocket
    window.WebSocket = class extends Base {
      constructor(url, ...args) {
        if (new URL(url).hostname !== '127.0.0.1') throw Error('Only local games are allowed.')
        super(url, ...args)
      }
    }
  })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(
    () => window.rally?.screen === 'home' && rally.pack.net.state.features.invites,
  )
  const tag = await p.evaluate(async name => {
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
    rally.profile.name = name
    await rally.pack.net.rename(name)
    return rally.pack.net.me.tag
  }, name)
  return { p, tag }
}
async function contained(p, selector) {
  assert.ok(
    await p.locator(selector).evaluate(element => {
      const r = element.getBoundingClientRect()
      return (
        r.top >= -0.5 &&
        r.left >= -0.5 &&
        r.right <= innerWidth + 0.5 &&
        r.bottom <= innerHeight + 0.5 &&
        element.scrollWidth <= element.clientWidth + 1
      )
    }),
    selector + ' should fit viewport',
  )
}
try {
  assert.equal(new URL(server.url).hostname, '127.0.0.1')
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const { p: a, tag: ta } = await player('Aster', false)
  const { p: b, tag: tb } = await player('Mica', true)
  await a.evaluate(tag => rally.pack.acts.card(tag), tb)
  const req = a.locator('.card-box [data-act=friendship]')
  await req.waitFor()
  assert.equal(await req.textContent(), 'Add friend')
  await req.click()
  await b.waitForFunction(
    () => document.querySelector('.driver-badge [data-inbox]')?.textContent === '1',
  )
  await a.waitForFunction(
    () => document.querySelector('[data-act=friendship]')?.textContent === 'Cancel request',
  )
  assert.deepEqual(await a.evaluate(() => rally.pack.net.friends()), [])
  await shot(a, 'request-sent')
  await act(a, 'card-close')
  await act(b, 'player')
  await act(b, 'inbox')
  const accept = b.locator('[data-act="friend-back:' + ta + '"]')
  await accept.waitFor()
  await shot(b, 'request-received')
  await accept.tap()
  await b.waitForFunction(() => !rally.pack.net.me.requests)
  await b.evaluate(() => rally.go('home'))
  await a.waitForFunction(async () => (await rally.pack.net.friends()).length === 1)
  await act(a, 'online')
  await act(a, 'create')
  await a.locator('[data-act=room-invite]').first().waitFor()
  assert.equal(await a.locator('[data-act=room-invite]').count(), 5)
  await shot(a, 'free')
  await act(a, 'room-invite')
  await a.locator('[data-invite-driver]').first().waitFor()
  for (const [w, h] of [
    [1366, 768],
    [320, 568],
    [568, 320],
    [390, 844],
    [844, 390],
  ]) {
    await fit(a, w, h)
    await contained(a, '.friend-picker')
    await shot(a, 'send-' + w)
  }
  await fit(a, 1366, 768)
  await a.locator('[data-invite-driver]').first().click()
  await b.locator('[data-rsvp=accept]').waitFor()
  await b
    .locator('.friend-invite')
    .evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  await a.waitForFunction(() => document.querySelector('[data-invite-driver]')?.disabled)
  for (const [w, h] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
  ]) {
    await fit(b, w, h)
    await contained(b, '.friend-invite')
    await shot(b, 'invited-' + w)
  }
  await fit(b, 390, 844)
  await b.locator('[data-invite-toggle]').tap()
  assert.ok(!(await b.locator('[data-rsvp=accept]').isVisible()))
  await b.locator('[data-invite-toggle]').tap()
  await b.locator('[data-rsvp=accept]').tap()
  await Promise.all(
    [a, b].map(p =>
      p.waitForFunction(
        () => rally.screen === 'lobby' && rally.pack.net.room?.players.length === 2,
      ),
    ),
  )
  await a.locator('[data-close-invite]').click()
  assert.equal(await b.locator('.friend-invite').count(), 0)
  await shot(a, 'joined')
  assert.equal(await a.locator('[data-act=room-invite]').count(), 4)
  await act(b, 'leave-net')
  await b.waitForFunction(() => !rally.pack.net.room)
  await a.waitForFunction(() => rally.pack.net.room.players.length === 1)
  // The other friend is now the host. The old room has no bearing on the new one.
  await act(a, 'leave-net')
  await a.waitForFunction(() => !rally.pack.net.room)
  if (await b.evaluate(() => rally.screen !== 'online')) await act(b, 'online')
  await act(b, 'create')
  if (await b.locator('[data-act="room-tab:crew"]:visible').count()) await act(b, 'room-tab:crew')
  await act(b, 'room-invite')
  await b.locator('[data-invite-driver]').first().click()
  await a.locator('[data-rsvp=decline]').click()
  await b.waitForFunction(
    () => document.querySelector('[data-invite-driver]').textContent === 'Declined',
  )
  assert.equal(await a.evaluate(() => !!rally.pack.net.room), false)
  assert.deepEqual(errors, [])
  console.log('Invitation controls, acceptance and decline passed in both directions.')
} finally {
  await browser?.close()
  await server.close()
}
