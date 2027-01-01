// node tools/rover-social-test.mjs --from=site [--webkit] [--shots=directory]
// Separate new drivers, real WebGL and loopback sockets. Only synthetic input.
import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
const arg = n => process.argv.find(a => a.startsWith('--' + n + '='))?.slice(n.length + 3)
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from') || process.env.VEYRA_SITE, lab: true })
const errors = []
let browser
const wait = (p, id) => p.waitForFunction(id => window.rally?.screen === id, id)
const until = (p, fn) => p.waitForFunction(fn)
const act = (p, id) =>
  p
    .locator('[data-act="' + id + '"]:visible')
    .first()
    .tap()
async function open(width, height) {
  const p = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true })
  p.setDefaultTimeout(35000)
  p.on('pageerror', error => errors.push(error.message))
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  await p.goto(server.url)
  await firstDrive(p)
  await p.evaluate(() => {
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
  })
  return p
}
const shot = async (p, id) => {
  if (!shots) return
  await p.screenshot({ path: path.join(shots, id + '.jpg'), quality: 91 })
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple ? {} : { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }),
  })
  const a = await open(390, 844)
  const b = await open(768, 1024)
  for (const [p, name] of [
    [a, 'Sandra'],
    [b, 'Raider'],
  ]) {
    await until(p, () => rally.pack.net.state.link === 'on')
    await p.evaluate(async name => {
      rally.pack.profile.seen.name = true
      rally.profile.settings.quality = 0
      rally.profile.name = name
      await rally.pack.net.rename(name)
      await rally.pack.net.setAvatar(name === 'Sandra' ? 43 : 46)
    }, name)
  }
  await a.evaluate(async () => {
    const p = rally.pack
    rally.profile.credits += p.garage.price
    if (!(await p.garage.buy('pebble')).ok) throw Error('purchase')
    Object.assign(p.garage.own.build, { engine: 'diesel', tire: 'mud', turbine: 2, lights: 1 })
    rally.profile.kit.skin = 4
    const items = ['cat', 'bolt', 'flame', 'sun'].map((id, k) => ({
      id,
      side: k === 3 ? 'front' : 'left',
      size: 0.57,
      x: [0.28, 0.5, 0.73, 0.53][k],
      y: 0.5,
    }))
    const art = await p.paint3d.store.keep(null, { v: 1, items }, {}, '')
    await p.paint3d.wear(art.id)
    p.garage.keep()
  })
  await act(a, 'player')
  await wait(a, 'player')
  await a.locator('.driver-file .stand img').waitFor()
  await shot(a, 'driver')
  for (const origin of ['player', 'online']) {
    if (origin === 'online') {
      await act(a, 'home')
      await act(a, 'online')
      await a.locator('.rating-link').waitFor()
    }
    await act(a, 'tables')
    await wait(a, 'tables')
    await a.locator('.rk-tabs [data-act="table:drivers"][aria-selected=true]').waitFor()
    await a.locator('.rk-back').tap()
    await wait(a, origin)
  }
  await act(a, 'home')
  await act(a, 'player')
  await wait(a, 'player')
  await act(a, 'avatar')
  await shot(a, 'avatar')
  await a.locator('[data-icon="45"]').tap()
  await a.locator('[data-save]').tap()
  await a.locator('.avatar-sheet').waitFor({ state: 'detached' })
  await act(a, 'home')
  await shot(a, 'home')
  for (const p of [a, b]) await act(p, 'online')
  await shot(a, 'online')
  await act(a, 'create:public')
  await a.locator('.room-code').waitFor()
  await act(a, 'room-tab:setup')
  await act(a, 'room-size:30')
  const id = await a.evaluate(() => rally.pack.net.room.track)
  await act(a, 'room-random')
  await a.waitForFunction(id => rally.pack.net.room.track !== id, id)
  await shot(a, 'random')
  await act(a, 'room-tab:crew')
  await b.locator('.listed-room').waitFor()
  await shot(b, 'browser')
  await b.locator('.listed-room').first().tap()
  await b.locator('.room-code').waitFor()
  await b.locator('.seat:not(.mine) .stand[data-decorated=true] img').waitFor()
  await act(b, 'ready')
  await a.locator('.seat .ready').waitFor()
  await shot(a, 'ready')
  await shot(b, 'guest')
  await b.evaluate(() => {
    const fn = rally.pack.net.player
    rally.pack.net.player = async t => {
      await new Promise(r => setTimeout(r, 1200))
      return fn(t)
    }
  })
  await b.locator('.seat:not(.mine) button').first().tap()
  const before = await b.locator('.driver-file').elementHandle()
  await b.locator('.driver-file .pilot-data .stat-line').waitFor()
  assert.ok(await before.evaluate(node => node === document.querySelector('.driver-file')))
  await shot(b, 'visiting')
  await act(b, 'pilot-tab:rover')
  await shot(b, 'kit')
  await act(b, 'card-close')
  await act(a, 'room-chat')
  await a.locator('.room-chat input').fill('Привет! Готовы?')
  await a.locator('.room-chat input').press('Enter')
  await b.locator('[data-act=room-chat] small:not(:empty)').waitFor()
  await act(b, 'room-chat')
  await b.locator('.room-chat input').fill('Да! <img> & текст')
  await b.locator('.room-chat input').press('Enter')
  await until(a, () => document.querySelectorAll('.room-chat ol li').length === 2)
  await a.locator('[data-drawer]').tap()
  await shot(a, 'stickers')
  await a.locator('[data-emote=fire]').tap()
  await b.locator('li .pit-emote[aria-label="THIS IS FINE"]').waitFor()
  await b.locator('[data-drawer]').tap()
  await b.locator('[data-emote=bonk]').tap()
  await a.locator('li .pit-emote[aria-label="BONK!"]').waitFor()
  assert.ok(!(await a.locator('.room-chat p img').count()))
  await shot(a, 'chat')
  // Simulate a short phone after the keyboard covers most of its screen.
  await a.setViewportSize({ width: 568, height: 320 })
  await a.locator('.room-chat input').focus()
  for (const [height, offsetTop] of [
    [218, 12],
    [138, 46],
  ]) {
    const layout = await a.evaluate(
      async ({ height, offsetTop }) => {
        const v = visualViewport
        Object.defineProperties(v, {
          height: { configurable: true, value: height },
          offsetTop: { configurable: true, value: offsetTop },
        })
        v.dispatchEvent(new Event('resize'))
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
        const dialog = document.querySelector('.room-chat')
        const rect = selector => dialog.querySelector(selector).getBoundingClientRect()
        const form = rect('form')
        return {
          top: form.top,
          bottom: form.bottom,
          close: rect('[data-close-chat]').bottom,
          view: rect('ol').height,
          translate: document.querySelector('#ui').style.translate,
        }
      },
      { height, offsetTop },
    )
    assert.ok(
      layout.top >= offsetTop &&
        layout.bottom <= height + offsetTop &&
        layout.close <= height + offsetTop &&
        layout.view > 24,
      JSON.stringify(layout),
    )
    assert.equal(layout.translate, '')
    await shot(a, 'keyboard-' + height)
  }
  await a.evaluate(() => {
    delete visualViewport.height
    delete visualViewport.offsetTop
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await a.setViewportSize({ width: 390, height: 844 })
  for (const p of [a, b]) await p.locator('[data-close-chat]').tap()
  await act(a, 'room-qr')
  await shot(a, 'ticket')
  const invitation = await a.locator('.invite-link').inputValue()
  assert.equal(new URL(invitation).origin, new URL(server.url).origin)
  await a.locator('.invite-sheet .action').tap()
  // A first-time visitor should keep the invitation through both the name
  // prompt and their first purchase, even before the socket is ready.
  const visitor = await browser.newPage({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  })
  visitor.on('pageerror', error => errors.push(error.message))
  await visitor.goto(invitation)
  await visitor.locator('#new-name').fill('Rally Fox')
  await visitor.locator('#new-name').press('Enter')
  await wait(visitor, 'rover')
  await act(visitor, 'kind-pick:goose')
  await act(visitor, 'kind-buy')
  await visitor.locator('#ticket').waitFor()
  assert.equal(
    await visitor.locator('#ticket').inputValue(),
    new URL(invitation).searchParams.get('room'),
  )
  await shot(visitor, 'incoming')
  await act(visitor, 'join')
  await visitor.locator('.room-code').waitFor()
  await until(a, () =>
    rally.pack.net.room.players.some(s => s?.name === 'Rally Fox' && s?.loadout.kind === 'goose'),
  )
  await act(visitor, 'leave-net')
  await wait(visitor, 'online')
  await act(visitor, 'home')
  await wait(visitor, 'home')
  await visitor.reload()
  await visitor.waitForFunction(() => window.rally?.pack.net?.state.features.transfers)
  assert.deepEqual(
    await visitor.evaluate(() => [
      rally.profile.name,
      rally.profile.credits,
      rally.pack.garage.current,
    ]),
    ['Rally Fox', 60, 'goose'],
  )
  await visitor.close()
  await until(a, () => rally.pack.net.room.players.filter(Boolean).length === 2)
  await act(b, 'room-garage')
  await wait(b, 'garage')
  await shot(b, 'garage')
  await shot(a, 'in-shop')
  await b.evaluate(() => {
    rally.profile.credits += rally.pack.garage.price
  })
  await act(b, 'rover')
  await act(b, 'rover-tab:showroom')
  await act(b, 'kind-pick:barrow')
  await act(b, 'kind-buy')
  await b.locator('.rover-prompt button[type=submit]:not(:disabled)').click()
  await b.waitForFunction(() => rally.pack.garage.kind === 'barrow')
  if (!(await b.locator('[data-act=room-back]').count())) await act(b, 'garage')
  await act(b, 'room-back')
  await until(a, () => rally.pack.net.room.players[1].loadout.kind === 'barrow')
  await shot(a, 'reloaded')
  await act(b, 'ready')
  await act(a, 'room-tab:setup')
  await act(a, 'room-size:2')
  await act(a, 'launch')
  for (const p of [a, b]) await wait(p, 'race')
  const actual = await b.evaluate(() =>
    rally.race.players.map(r => [r.loadout.kind, r.art?.design?.items?.map(x => x.id) ?? []]),
  )
  assert.deepEqual(actual, [
    ['pebble', ['cat', 'bolt', 'flame', 'sun']],
    ['barrow', []],
  ])
  for (const p of [a, b]) {
    await act(p, 'pause')
    await act(p, 'leave')
    await wait(p, 'online')
  }
  await act(a, 'find')
  await until(a, () => rally.pack.net.room?.ranked && rally.pack.net.room?.searching)
  await shot(a, 'ranked')
  await act(a, 'warm-up')
  await a.locator('.queue-pill').waitFor()
  await shot(a, 'warmup')
  await act(b, 'find')
  for (const p of [a, b]) await p.locator('[data-act="accept-race"]').waitFor()
  await shot(a, 'matched')
  await act(a, 'accept-race')
  await act(b, 'accept-race')
  for (const p of [a, b]) await wait(p, 'race')
  assert.deepEqual(await a.evaluate(() => rally.race.players.map(p => p.loadout.kind)), [
    'courier',
    'courier',
  ])
  await shot(a, 'ranked-race')
  console.log('Passed room, profiles, chat, garage, ranked')

  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
