// node tools/rover-chat-test.mjs --from=site [--webkit] [--shots=directory]
// Every message is synthetic. The browser sockets are restricted to this lab.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { preview } from './rover-preview.mjs'

const flag = name => process.argv.find(s => s.startsWith('--' + name + '='))?.slice(name.length + 3)
const shots = flag('shots')
if (shots) await mkdir(shots, { recursive: true })
const apple = process.argv.includes('--webkit')
const server = await preview({ site: flag('from'), lab: true })
let browser
const errors = []
const act = (p, key) =>
  p
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .tap()
const screen = (p, what) => p.waitForFunction(x => window.rally?.screen === x, what)
const shot = async (p, name) =>
  shots && p.screenshot({ path: shots + '/' + name + '.jpg', quality: 92 })
const badge = (p, count) =>
  p.waitForFunction(
    n => document.querySelector('.chat-key small')?.textContent === (n ? String(n) : ''),
    count,
  )
const quiet = async p => assert.equal(await p.locator('.chat-preview:visible').count(), 0)
const close = async p => {
  await p.locator('[data-close-chat]').tap()
  await p.locator('.room-chat').waitFor({ state: 'detached' })
}
const hide = (p, on) =>
  p.evaluate(on => {
    if (on) Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    else delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  }, on)
const size = async (p, width, height) => {
  await p.setViewportSize({ width, height })
  await p.evaluate(
    () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))),
  )
}
async function driver(name) {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  p.setDefaultTimeout(20000)
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(() => {
    const Base = window.WebSocket
    window.WebSocket = class extends Base {
      constructor(url, ...args) {
        if (new URL(url).hostname !== '127.0.0.1') throw Error('Nonlocal chat is disabled')
        super(url, ...args)
        window.testSocket = this
      }
    }
  })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => rally.screen === 'home' && rally.pack.net.state.features.chat)
  await p.evaluate(async name => {
    const q = rally.pack
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
    rally.profile.name = name
    window.arrivals = 0
    window.histories = 0
    q.net.on(e => {
      if (e.type === 'chat') {
        if (e.history) histories++
        else arrivals++
      }
    })
    await q.net.rename(name)
    await q.net.setAvatar(name === 'Iris' ? 43 : 46)
  }, name)
  await act(p, 'online')
  return p
}
let last = 0
async function send(p, text, sticker) {
  // The same rate limiter as the live game.
  const delay = last + 1660 - Date.now()
  if (delay > 0) await p.waitForTimeout(delay)
  const before = await p.evaluate(() => arrivals)
  assert.ok(
    await p.evaluate(({ text, sticker }) => rally.pack.net.chat(text, sticker), { text, sticker }),
  )
  last = Date.now()
  await p.waitForFunction(before => arrivals > before, before)
}
async function join(p) {
  await p.locator('.listed-room').first().tap()
  await screen(p, 'lobby')
  await p.locator('.chat-key').waitFor()
}
async function check(p, name) {
  const preview = p.locator('.chat-preview')
  await preview.waitFor()
  await p.waitForFunction(() => document.querySelector('.chat-preview .avatar img')?.complete)
  await p.waitForFunction(
    () => getComputedStyle(document.querySelector('.chat-preview')).opacity === '1',
  )
  const ok = await preview.evaluate(n => {
    const r = n.getBoundingClientRect()
    const key = document.querySelector('.chat-key').getBoundingClientRect()
    const b = document.querySelector('.chat-key small').getBoundingClientRect()
    const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    const covers = [...document.querySelectorAll('.nav-stack button,.pit-footer button')].some(
      item => {
        const b = item.getBoundingClientRect()
        return (
          b.width > 0 &&
          b.height > 0 &&
          b.left < r.right &&
          b.right > r.left &&
          b.top < r.bottom &&
          b.bottom > r.top
        )
      },
    )
    return (
      !covers &&
      r.left >= 0 &&
      r.right <= innerWidth + 1 &&
      r.top >= 0 &&
      r.bottom <= innerHeight &&
      key.height >= 43.9 &&
      b.top >= 0 &&
      b.right <= innerWidth &&
      n.contains(t) &&
      (r.top >= key.bottom || r.bottom <= key.top)
    )
  })
  await shot(p, name)
  assert.ok(ok, name + ' preview and counter')
}

try {
  assert.equal(new URL(server.url).hostname, '127.0.0.1')
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const a = await driver('Iris')
  await act(a, 'create:public')
  await screen(a, 'lobby')
  await send(a, 'First lap?')
  await badge(a, 0)
  await quiet(a)
  const b = await driver('Nero')
  await join(b)
  await b.waitForFunction(() => histories > 0)
  await badge(b, 0)
  await quiet(b)
  await send(a, 'Ready for the next race? 🏁')
  await badge(b, 1)
  await check(b, 'lobby')
  await send(a, '<img> & next lap!')
  await badge(b, 2)
  await size(b, 1366, 768)
  await check(b, 'desktop')
  await size(b, 390, 844)
  assert.equal(await b.locator('.chat-preview span img').count(), 0)
  await b.locator('.chat-preview').tap()
  await badge(b, 0)
  await b.locator('.room-chat ol li').nth(2).waitFor()
  assert.ok((await b.locator('.room-chat ol').innerText()).includes('<img> & next lap!'))
  await b.locator('[data-drawer]').tap()
  await send(a, '', 'bonk')
  await badge(b, 1)
  await quiet(b)
  await b.locator('[data-new-lines]').tap()
  await badge(b, 0)
  await b.locator('.room-chat .pit-emote[aria-label="BONK!"]').first().waitFor()
  await hide(b, true)
  await send(a, 'Still here')
  await badge(b, 1)
  await quiet(b)
  await hide(b, false)
  await badge(b, 0)
  await size(b, 568, 320)
  await b.locator('.room-chat ol').evaluate(n => {
    n.scrollTop = 0
  })
  await send(a, 'Ready!')
  await badge(b, 1)
  await shot(b, 'reading')
  await b.locator('[data-new-lines]').tap()
  await badge(b, 0)
  await b.locator('[data-mute]').tap()
  await close(b)
  const prev = await b.evaluate(() => arrivals)
  await send(a, 'Muted line')
  await b.waitForFunction(prev => arrivals > prev, prev)
  await badge(b, 0)
  await quiet(b)
  await act(b, 'room-chat')
  await b.locator('[data-mute]').tap()
  await close(b)
  await size(b, 320, 568)
  await act(b, 'room-qr')
  await b.locator('.invite-sheet').waitFor()
  await send(a, 'Scan to join')
  await badge(b, 1)
  await quiet(b)
  await b.locator('.invite-sheet .action').tap()
  await check(b, 'compact')
  await b.locator('.chat-preview').tap()
  await badge(b, 0)
  await close(b)
  await size(b, 768, 1024)
  await act(b, 'room-garage')
  await screen(b, 'garage')
  await b.locator('.chat-dock').waitFor()
  await send(a, '', 'fire')
  await badge(b, 1)
  await check(b, 'garage')
  await b.locator('.chat-preview .pit-emote').waitFor()
  await size(b, 390, 844)
  await check(b, 'garage-phone')
  await size(b, 844, 390)
  await check(b, 'garage-wide')
  await size(b, 568, 320)
  await check(b, 'garage-short')
  await size(b, 390, 844)
  await b.locator('.chat-preview').tap()
  await badge(b, 0)
  await close(b)
  await act(b, 'room-back')
  await screen(b, 'lobby')
  await hide(b, true)
  await send(a, 'After the corner')
  await badge(b, 1)
  await quiet(b)
  await hide(b, false)
  await check(b, 'returned')
  const h = await b.evaluate(() => {
    testSocket.close()
    return histories
  })
  await b.waitForFunction(h => histories > h && rally.pack.net.room?.status === 'waiting', h)
  await badge(b, 1)
  await b.locator('.chat-preview').waitFor({ state: 'detached' })
  await badge(b, 1)
  console.log('History, mute, scroll, hidden tab, garage and reconnect passed')
  await act(b, 'leave-net')
  await screen(b, 'online')
  await act(b, 'create')
  await screen(b, 'lobby')
  await badge(b, 0)
  await act(b, 'room-chat')
  await b.locator('.chat-empty').waitFor()
  await close(b)
  await act(b, 'leave-net')
  await screen(b, 'online')
  await join(b)
  await b.waitForFunction(h => histories > h + 1, h)
  await badge(b, 0)
  await act(b, 'ready')
  await a.locator('.seat .ready').waitFor()
  await send(a, 'Go!')
  await badge(b, 1)
  await act(a, 'launch')
  await b.waitForFunction(() => rally.screen !== 'lobby' || rally.pack.net.room?.starting !== null)
  await quiet(b)
  await screen(b, 'race')
  await quiet(b)
  assert.deepEqual(errors, [])
  console.log('Separate rooms, fresh history and no pop-up over the race passed')
} finally {
  await browser?.close()
  await server.close()
}
