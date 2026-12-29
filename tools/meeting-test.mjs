import assert from 'node:assert/strict'
import { fixture, cover, audit, layout } from './relay-test.mjs'

const phase = async (page, step) => page.waitForSelector('body[data-step="' + step + '"]')
const press = async (page, id) => page.locator('#' + id).click()
const tick = ms => new Promise(resolve => setTimeout(resolve, ms))

async function open(ctx, url) {
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  await page.goto(url)
  await phase(page, 'entry')
  await page.evaluate(() => document.fonts.ready)
  await fakeCapture(page)
  return page
}

async function fakeCapture(page) {
  await page.evaluate(() => {
    let count = 0
    const tracks = []
    const canvasStream = kind => {
      const canvas = document.createElement('canvas')
      canvas.width = 480
      canvas.height = 300
      const context = canvas.getContext('2d')
      function draw() {
        context.fillStyle = kind === 'screen' ? '#23b9af' : '#e78047'
        context.fillRect(0, 0, 480, 300)
        context.fillStyle = 'white'
        context.fillRect(10 + ((performance.now() / 12) % 250), 20, 85, 58)
      }
      draw()
      const stream = canvas.captureStream(12)
      const id = setInterval(() => {
        if (!stream.active) clearInterval(id)
        else draw()
      }, 80)
      return stream
    }
    const audioStream = () => {
      const context = new AudioContext()
      const output = context.createMediaStreamDestination()
      const silence = context.createConstantSource()
      silence.offset.value = 0
      silence.connect(output)
      silence.start()
      const timer = setInterval(() => {
        if (output.stream.active) return
        clearInterval(timer)
        silence.stop()
        context.close()
      }, 250)
      return output.stream
    }
    function capture(kind) {
      count++
      const stream = kind === 'audio' ? audioStream() : canvasStream(kind)
      tracks.push(...stream.getTracks())
      return stream
    }
    const fake = {
      async getUserMedia({ video }) {
        return capture(video ? 'camera' : 'audio')
      },
      async getDisplayMedia() {
        return capture('screen')
      },
    }
    Object.defineProperty(navigator, 'mediaDevices', { value: fake, configurable: true })
    window.captureState = () => ({
      count,
      active: tracks.filter(track => track.readyState === 'live').length,
    })
  })
}
async function captureState(page) {
  return page.evaluate(() => window.captureState())
}
async function join(page, name) {
  await page.fill('#alias', name)
  await press(page, 'join')
}
async function invite(page) {
  await press(page, 'invite')
  const url = await page.inputValue('#room-link')
  assert.match(new URL(url).hash, /^#room=(tab|server)-[a-f0-9]{32}$/)
  await page.keyboard.press('Escape')
  return url
}
async function admit(host, guest) {
  await phase(guest, 'waiting')
  await host.locator('#requests button[data-op=admit]').first().click()
  await phase(guest, 'room')
  await guest.waitForSelector('.tile:not(.self)')
}
async function video(page, selector = '.tile:not(.self) video') {
  return page.waitForFunction(
    selector => {
      const v = document.querySelector(selector)
      return !!(
        v?.srcObject &&
        v.readyState >= 2 &&
        v.videoWidth > 0 &&
        v.currentTime > 0 &&
        v.srcObject.getVideoTracks().some(track => track.readyState === 'live' && !track.muted)
      )
    },
    selector,
    { timeout: 15000 },
  )
}
async function active(page, id, value = true) {
  await page.waitForSelector('#' + id + '[aria-pressed="' + value + '"]')
}
async function chat(from, to, text) {
  await press(from, 'tab-chat')
  await from.fill('#text', text)
  await press(from, 'send')
  await to.waitForFunction(
    expected => [...document.querySelectorAll('#chat-log p')].some(p => p.textContent === expected),
    text,
  )
}
async function leave(host) {
  await press(host, 'leave')
  await press(host, 'confirm-action')
  await phase(host, 'entry')
}

async function tabs({ origin, context, rtc }) {
  const ctx = await context()
  const host = await open(ctx, origin + '/meet/')
  await host.screenshot({ path: '.tmp/relay-meet-entry.png', fullPage: true })
  await layout(host)
  await audit(host)
  assert.deepEqual(await captureState(host), { count: 0, active: 0 })
  await join(host, 'Mika')
  await phase(host, 'room')
  const url = await invite(host)
  const guest = await open(ctx, url)
  await guest.setViewportSize({ width: 375, height: 812 })
  await guest.screenshot({ path: '.tmp/relay-meet-entry-mobile.png', fullPage: true })
  await layout(guest)
  await guest.setViewportSize({ width: 1120, height: 710 })
  await press(guest, 'next')
  await join(guest, 'Rin')
  await guest.waitForSelector('body[data-step=waiting]')
  await host.waitForSelector('#requests button[data-op=admit]')
  await audit(host)
  await audit(guest)
  assert.equal(await guest.locator('#actions').isVisible(), false)
  assert.deepEqual(await captureState(guest), { count: 0, active: 0 })
  await admit(host, guest)
  await press(guest, 'hand')
  await host.waitForSelector('.tile:not(.self) .raised:visible')
  await audit(host)
  if (rtc) {
    await press(host, 'virtual')
    await active(host, 'virtual')
    await press(guest, 'virtual')
    await active(guest, 'virtual')
    await Promise.all([video(host), video(guest)])
    assert.deepEqual(await captureState(host), { count: 0, active: 0 })
    assert.deepEqual(await captureState(guest), { count: 0, active: 0 })
  }
  await chat(guest, host, 'Hello from the lake!')
  await chat(host, guest, 'I can see the snow on the ridge.')
  await host.locator('#room-title').click()
  await host.mouse.move(0, 0)
  await tick(cover ? 1400 : 250)
  await host.screenshot({ path: '.tmp/relay-meet-call.png' })
  if (cover && rtc) await host.screenshot({ path: '.tmp/relay-meet.jpg', quality: 94 })
  await audit(host)
  await press(host, 'tab-people')
  if (rtc) {
    await press(guest, 'mic')
    await active(guest, 'mic')
    await host.waitForFunction(
      () => !!document.querySelector('.tile:not(.self) audio')?.srcObject?.getAudioTracks().length,
    )
    await host.click('#members [data-op=mute]')
    await guest.waitForSelector('#mic:disabled')
    assert.deepEqual(await captureState(guest), { count: 1, active: 0 })
    await host.click('#members [data-op=mute]')
    await guest.waitForSelector('#mic:enabled')
    await active(guest, 'mic', false)
    await press(guest, 'share')
    await active(guest, 'share')
    await video(host, '.tile[data-kind=screen] video')
    assert.ok(await host.locator('#share').isDisabled())
    await press(guest, 'share')
    await host.waitForSelector('.tile[data-kind=screen]', { state: 'detached' })
    await press(guest, 'camera')
    await active(guest, 'camera', false)
    await press(guest, 'camera')
    await active(guest, 'camera')
    await video(host)
  }
  await press(host, 'lock')
  await active(host, 'lock')
  const locked = await open(ctx, url)
  await join(locked, 'Noa')
  await locked.waitForSelector('#entry-error:visible')
  assert.match(await locked.textContent('#entry-error'), /locked/)
  await locked.close()
  await press(host, 'lock')
  await active(host, 'lock', false)
  await phase(guest, 'room')
  for (const width of [320, 375, 430, 768, 1024, 1440]) {
    await guest.setViewportSize({ width, height: 820 })
    await layout(guest)
    if (width === 375) {
      await press(guest, 'close-side')
      await guest.screenshot({ path: '.tmp/relay-meet-phone.png', fullPage: true })
      await layout(guest)
      await audit(guest)
    }
  }
  await press(guest, 'leave')
  await phase(guest, 'entry')
  await host.waitForSelector('.tile:not(.self)', { state: 'detached' })
  assert.equal((await captureState(guest)).active, 0)
  await leave(host)
  assert.equal((await captureState(host)).active, 0)
  await ctx.close()
  console.log('Room in worker, admission, chat, capture lifecycle and lock passed')
}

async function direct({ origin, context, rtc }) {
  if (!rtc) return
  const hostContext = await context()
  const guestContext = await context({ locale: 'ja-JP' })
  const host = await open(hostContext, origin + '/meet/')
  await join(host, 'Lake')
  await phase(host, 'room')
  await press(host, 'invite')
  await press(host, 'make-invite')
  await host.waitForSelector('#offer:visible')
  const url = await host.inputValue('#offer')
  assert.ok(url.includes('#pair=vr1.'))
  // A separate browser context cannot see the host's BroadcastChannel.
  const guest = await open(guestContext, url)
  await join(guest, 'Forest')
  await guest.waitForSelector('#reply-code:visible')
  const reply = await guest.inputValue('#reply-code')
  assert.ok(reply.startsWith('va1.'))
  await host.fill('#answer', 'invalid')
  await press(host, 'pair')
  await host.waitForSelector('#pair:enabled')
  await host.fill('#answer', reply)
  await press(host, 'pair')
  await admit(host, guest)
  await chat(guest, host, 'Direct connection · \u4eac\u90fd')
  await press(host, 'virtual')
  await video(guest)
  assert.deepEqual(await captureState(guest), { count: 0, active: 0 })
  assert.deepEqual(await captureState(host), { count: 0, active: 0 })
  await press(guest, 'leave')
  await host.waitForSelector('.tile:not(.self)', { state: 'detached' })
  await leave(host)
  await Promise.all([hostContext.close(), guestContext.close()])
  console.log('Private invitation and answer between isolated browser contexts passed')
}

async function fromServer({ server, context, local, rtc }) {
  if (!server) return
  const hc = await context(),
    gc = await context(),
    tc = await context()
  const host = await open(hc, server + '/meet/')
  await layout(host)
  await audit(host)
  await join(host, 'Ada')
  await phase(host, 'room')
  const url = await invite(host)
  assert.match(new URL(url).hash, /^#room=server-/)
  const guest = await open(gc, url)
  await press(guest, 'next')
  await join(guest, 'Bo')
  await admit(host, guest)
  const third = await open(tc, server + '/meet/')
  await press(third, 'use-link')
  await third.fill('#invitation', url)
  await press(third, 'accept-link')
  await join(third, 'Sky')
  await admit(host, third)
  await host.waitForSelector('#tiles[data-count="3"]')
  assert.equal(local.rooms, 1)
  await press(guest, 'hand')
  await third.waitForSelector('.tile:not(.self) .raised:visible')
  await chat(third, guest, 'Meeting of three')
  await host.waitForFunction(() =>
    document.querySelector('#chat-log').textContent.includes('Meeting of three'),
  )
  if (rtc) {
    await press(guest, 'virtual')
    await Promise.all([
      video(host, '.tile[data-id="2"] video'),
      video(third, '.tile[data-id="2"] video'),
    ])
    await press(third, 'virtual')
    await Promise.all([
      video(host, '.tile[data-id="3"] video'),
      video(guest, '.tile[data-id="3"] video'),
    ])
  }
  await host.screenshot({ path: '.tmp/relay-meet-three.png' })
  await audit(host)
  await host.reload()
  await phase(host, 'entry')
  await fakeCapture(host)
  await guest.waitForSelector('#reconnecting:visible')
  if (rtc) await active(guest, 'virtual', false)
  await join(host, 'Ada')
  await phase(host, 'room')
  await host.waitForSelector('#tiles[data-count="3"]')
  await guest.waitForSelector('#reconnecting', { state: 'hidden' })
  await active(guest, 'mic', false)
  await active(guest, 'camera', false)
  await chat(guest, host, 'Host rejoined')
  await press(host, 'tab-people')
  await host.locator('#members [data-member="3"] button[data-op=remove]').click()
  await press(host, 'confirm-action')
  await phase(third, 'entry')
  assert.match(await third.textContent('#entry-error'), /removed/)
  await press(guest, 'leave')
  await leave(host)
  await Promise.all([hc.close(), gc.close(), tc.close()])
  await tick(1200)
  assert.equal(local.rooms, 0)
  assert.equal(local.clients, 0)
  console.log('Three participants, device links, host reload, removal and server cleanup passed')
}

async function restore({ origin, context }) {
  const ctx = await context()
  const host = await open(ctx, origin + '/meet/')
  await join(host, 'First host')
  await phase(host, 'room')
  const url = await invite(host)
  const guest = await open(ctx, url)
  await join(guest, 'Waiting guest')
  await admit(host, guest)
  await host.reload()
  await phase(host, 'entry')
  await join(host, 'Restored host')
  await phase(host, 'room')
  await host.waitForSelector('#requests button[data-op=admit]', { timeout: 32000 })
  await admit(host, guest)
  await chat(guest, host, 'New approval succeeded')
  await leave(host)
  await phase(guest, 'entry')
  await ctx.close()
  console.log('Host tab restart requires fresh admission and restores the control channel')
}

await fixture(async options => {
  const only = process.argv.find(a => a.startsWith('--only='))?.slice(7)
  const tests = { tabs, direct, server: fromServer, restore }
  if (only && !tests[only]) throw Error('Unknown test')
  for (const [name, fn] of Object.entries(tests))
    if ((!only && name !== 'restore') || name === only) await fn(options)
})
