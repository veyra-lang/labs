// Genuine loopback WebSocket. Delay only the second driver's loaded ack,
// then verify that every diagnostic mode fits over a live race.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { preview } from './rover-preview.mjs'
const option = k => process.argv.find(s => s.startsWith('--' + k + '='))?.split('=')[1]
const apple = process.argv.includes('--webkit')
const dir = option('shots')
if (dir) await mkdir(dir, { recursive: true })
const server = await preview({ site: option('from'), lab: true })
let browser
const errors = []
const act = (p, k) =>
  p
    .locator('[data-act="' + k + '"]:visible')
    .first()
    .click()
const shot = (p, name) => dir && p.screenshot({ path: dir + '/' + name + '.jpg', quality: 92 })
const frame = async p =>
  p.evaluate(
    () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))),
  )
async function driver(name, w, h, touch) {
  const p = await browser.newPage({
    viewport: { width: w, height: h },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: 1,
  })
  p.on('pageerror', e => errors.push(e.message))
  p.setDefaultTimeout(35000)
  if (touch)
    await p.addInitScript(() => {
      const send = WebSocket.prototype.send
      WebSocket.prototype.send = function (data) {
        if (typeof data === 'string' && JSON.parse(data).op === 'loaded' && !window.letGo) {
          window.letGo = () => send.call(this, data)
          return
        }
        return send.call(this, data)
      }
    })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => rally.pack.net.state.link === 'on')
  await p.evaluate(async name => {
    await rally.pack.net.rename(name)
    rally.pack.profile.seen.name = true
    rally.profile.name = name
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
    rally.pack.profile.intro = false
    rally.pack.save()
  }, name)
  await act(p, 'settings')
  await act(p, 'settings:graphics')
  const sel = p.locator('#select-pack-diagnostics')
  assert.equal(await sel.inputValue(), '1')
  await sel.selectOption('3')
  assert.equal(await p.evaluate(() => rally.pack.profile.diagnostics), 3)
  await frame(p)
  await shot(p, 'settings-' + w)
  await act(p, 'home')
  await act(p, 'online')
  return p
}
async function inspect(p, mode, key) {
  await p.evaluate(k => (rally.pack.profile.diagnostics = k), mode)
  await frame(p)
  await p.waitForTimeout(510)
  const read = await p.evaluate(() => {
    const el = s => document.querySelector(s)
    const from = s => el(s)?.getBoundingClientRect()
    const size = s => el(s)?.textContent
    const a = from('.ping-meter'),
      b = from('.purse')
    const bad = []
    if (a?.width) {
      if (a.left < 0 || a.right > innerWidth + 1 || a.top < 0) bad.push('viewport')
      if (b?.width && a.right > b.left + 1 && a.top < b.bottom && b.top < a.bottom)
        bad.push('purse')
      if (el('.ping-meter').scrollWidth > el('.ping-meter').clientWidth + 1) bad.push('content')
      for (const s of [
        '.timer',
        '.pedals .gas',
        '.pedals .left',
        '.chase-map',
        '.weather-sign:not([hidden])',
      ]) {
        const b = from(s)
        if (
          b?.width &&
          a.left < b.right &&
          a.right > b.left &&
          a.top < b.bottom &&
          b.top < a.bottom
        )
          bad.push(s)
      }
    }
    return {
      bad,
      visible: a.width > 0,
      lossVisible: !!from('.packet-loss')?.width,
      ping: size('#connection'),
      cpu: size('.read-cpu b'),
      gpu: size('.read-gpu b'),
      fps: size('.read-fps b'),
      loss: size('.packet-loss b'),
      path: el('.trace-cpu')?.getAttribute('d')?.length || 0,
    }
  })
  console.log(key, read)
  assert.deepEqual(read.bad, [])
  assert.equal(read.visible, mode > 0)
  assert.equal(read.lossVisible, mode >= 2)
  if (mode >= 2) {
    assert.match(read.cpu, /\d/)
    assert.match(read.fps, /\d/)
    assert.match(read.loss, /\d+%/)
  }
  if (mode) assert.match(read.ping, /\d+ ms/)
  await shot(p, key)
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const a = await driver('Orbit', 1200, 760, false)
  const b = await driver('Finch', 390, 844, true)
  await act(a, 'find')
  const queue = a.locator('.mp-search')
  await queue.waitFor()
  assert.match(await queue.locator('.mp-intro-text p').innerText(), /2–6 drivers.*No bots/i)
  assert.match(await queue.locator('[data-queue-elo]').innerText(), /1,000 Elo · Placement 0\/5/i)
  await a.waitForFunction(() => typeof rally.pack.net.room?.match?.ping === 'number')
  await shot(a, 'queue')
  await act(a, 'leave-net')
  await act(a, 'create:public')
  await b.locator('.listed-room').first().click()
  await b.locator('.room-code').waitFor()
  await act(b, 'ready')
  await a.locator('.seat .ready').waitFor()
  await act(a, 'launch')
  await b.waitForFunction(() => !!window.letGo)
  await a.waitForFunction(() => document.querySelector('.net-wait strong')?.textContent === '1 / 2')
  await shot(a, 'waiting')
  await b.evaluate(() => window.letGo())
  await a.waitForFunction(() => rally.race?.race.tick > 180)
  await a.locator('.net-wait').waitFor({ state: 'hidden' })
  await inspect(a, 3, 'desk-graph')
  await inspect(b, 3, 'phone-graph')
  await inspect(a, 2, 'desk-compact')
  await inspect(b, 2, 'phone-compact')
  await inspect(b, 1, 'phone-ping')
  await inspect(b, 0, 'phone-off')
  for (const [width, height] of [
    [844, 390],
    [320, 568],
    [568, 320],
  ]) {
    await b.setViewportSize({ width, height })
    await inspect(b, 3, 'graph-' + width)
  }
  assert.deepEqual(errors, [])
  console.log('Waiting, queue capacity and telemetry passed')
} finally {
  await browser?.close()
  await server.close()
}
