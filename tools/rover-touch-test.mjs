// node tools/rover-touch-test.mjs --from=site [--webkit] [--offline|--modes] [--shots=directory]
// Two fresh browser contexts, the real pack and a private race server on loopback.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright-core'
import { build } from 'esbuild'
import { firstDrive } from './rover-start.mjs'
import { preview, route } from './rover-preview.mjs'
import { REST, unpack } from '../web/rover-pack/wire.mjs'

const arg = name => process.argv.find(s => s.startsWith('--' + name + '='))?.slice(name.length + 3)
const site = arg('from') || process.env.VEYRA_SITE
if (!site) throw Error('Use --from=site with the unpacked game from 41ff2db')
const shots = arg('shots')
const apple = process.argv.includes('--webkit')
const here = fileURLToPath(new URL('../web/rover-pack/', import.meta.url))
let unavailable = false
const errors = []
let browser, server, origin
async function open(width, height, touch = true) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    deviceScaleFactor: 1,
  })
  page.setDefaultTimeout(45000)
  page.on('pageerror', err => {
    errors.push(err.message)
    console.error(err.message.slice(0, 200))
  })
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 250))
  })
  await page.goto(origin + route)
  await firstDrive(page)
  await page.evaluate(() => {
    rally.profile.settings.muted = true
  })
  return page
}
const shot = async (p, name) => {
  if (!shots) return
  await p.screenshot({ path: path.join(shots, name + '.jpg'), quality: 90 })
}
const act = (p, key) =>
  p
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .tap()
const wait = (p, name) => p.waitForFunction(n => globalThis.rally?.screen === n, name)
async function size(p, width, height) {
  await p.setViewportSize({ width, height })
  await p.waitForFunction(
    ([w, h]) => rally.pack.perf.view.w === w && rally.pack.perf.view.h === h,
    [width, height],
  )
  await p.evaluate(
    () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  )
}

/** Assert that a button has a usable target, not just visible text under another button. */
async function reachable(p, selector, minimum = 44) {
  const target = p.locator(selector).first()
  await target.scrollIntoViewIfNeeded()
  const problem = await target.evaluate((button, min) => {
    const b = button.getBoundingClientRect()
    const onTop = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
    if (
      b.width < min - 0.1 ||
      b.height < min - 0.1 ||
      b.left < -0.5 ||
      b.right > innerWidth + 0.5 ||
      b.top < -0.5 ||
      b.bottom > innerHeight + 0.5 ||
      !button.contains(onTop)
    )
      return [b.toJSON(), onTop?.className, innerWidth, innerHeight]
  }, minimum)
  assert.ok(!problem, selector + ' ' + JSON.stringify(problem))
}

async function start(p) {
  await p.evaluate(() => {
    rally.profile.settings.assist = 2
    rally.profile.settings.quality = 0
    rally.profile.kit.build.turbine = 1
    rally.hold = true
  })
  await act(p, 'race-now')
  await wait(p, 'race')
  await p.evaluate(() => {
    rally.race.countdown = 0
    rally.frame(0.02)
  })
}
const advance = async p =>
  unpack(
    await p.evaluate(() => {
      rally.frame(0.085)
      const { actual, inputs } = rally.race.local
      return inputs[actual.tick - 1]
    }),
  )
const centre = async (p, selector, id) => {
  const box = await p.locator(selector).first().boundingBox()
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), id }
}
async function contacts(p) {
  const session = await p.context().newCDPSession(p)
  return (type, ...points) =>
    session.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints: points })
}

async function fingers(p) {
  // Native Touch events: the browser performs hit testing and pointer capture.
  const touch = await contacts(p)
  const left = await centre(p, '.pedal.left', 1)
  const right = await centre(p, '.pedal.right', 1)
  const gas = await centre(p, '.pedal.gas', 2)
  const brake = await centre(p, '.pedal.brake', 2)
  const turbo = await centre(p, '.pedal.turbo', 2)
  await touch('Start', left)
  await touch('Start', left, gas)
  const a = await advance(p)
  assert.ok(a.steer < -0.5 && a.throttle === 1, JSON.stringify(a))
  await shot(p, 'two-fingers')
  await touch('Move', right, brake)
  await p.locator('.brake.pressed').waitFor({ timeout: 1500 })
  await p.locator('.right.pressed').waitFor({ timeout: 1500 })
  const b = await advance(p)
  assert.ok(b.steer > 0.35 && b.brake === 1 && b.throttle === 0, JSON.stringify(b))
  await touch('Move', right, gas)
  await p.locator('.gas.pressed').waitFor({ timeout: 1500 })
  assert.equal((await advance(p)).throttle, 1)
  await touch('Move', right, { ...gas, y: turbo.y })
  await p.locator('.turbo.pressed').waitFor({ timeout: 1500 })
  assert.equal((await advance(p)).turbo, true)
  await touch('Cancel')
  await p.locator('.pedals .pressed').first().waitFor({ state: 'detached', timeout: 1500 })
  const c = await advance(p)
  assert.equal(c.throttle, 0)
  assert.equal(c.turbo, false)
  assert.equal(c.steer, 0)
  await touch('Start', gas)
  await size(p, 844, 390)
  await wait(p, 'pause')
  await touch('End')
  await act(p, 'resume')
  await wait(p, 'race')
  const d = await advance(p)
  assert.equal(d.throttle, 0)
  assert.equal(d.brake, 0)
}

async function steeringSensor(p) {
  const c = await p.context().newCDPSession(p)
  const tilt = gamma =>
    c.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 20, gamma })
  const mark = () =>
    Number(
      document.querySelector('.lean-meter,.wheel-pad.tilting')?.style.getPropertyValue('--tilt') ||
        0,
    )
  await tilt(0)
  await act(p, 'settings')
  await act(p, 'settings:device')
  await act(p, 'tilt:on')
  await p.locator('.lean-meter').waitFor({ timeout: 4000 })
  await tilt(20)
  await p.waitForFunction(
    () => Number(document.querySelector('.lean-meter').style.getPropertyValue('--tilt')) > 0.5,
  )
  assert.ok((await p.evaluate(mark)) > 0.5)
  await act(p, 'tilt:center')
  await tilt(20.1)
  await p.waitForFunction(() =>
    document.querySelector('.lean-controls [role=status]').textContent.startsWith('Tilt left'),
  )
  await act(p, 'home')
  await start(p)
  assert.equal((await advance(p)).steer, 0)
  for (const [angle, direction] of [
    [-5, -1],
    [40, 1],
  ]) {
    await tilt(angle)
    await p.waitForFunction(
      sign => {
        rally.frame(0.05)
        return (
          sign * Number(document.querySelector('.wheel-pad').style.getPropertyValue('--tilt')) > 0.4
        )
      },
      direction,
      { timeout: 3500 },
    )
    assert.ok((await advance(p)).steer * direction > 0.4)
  }
  await act(p, 'pause')
  await act(p, 'settings')
  await act(p, 'settings:device')
  await act(p, 'tilt:off')
  await act(p, 'pause')
  await act(p, 'resume')
  await tilt(-10)
  assert.equal((await advance(p)).steer, 0)
  await act(p, 'pause')
  await act(p, 'leave')
  await wait(p, 'home')
  await c.detach()
  console.log('Motion calibration, both directions and opt-out passed')
}

async function menus(p) {
  await size(p, 320, 568)
  await act(p, 'circuits')
  const strip = p.locator('.circuits .tabs')
  if (!apple) {
    const touch = await contacts(p)
    const { y } = await centre(p, '.circuits .tabs', 1)
    await touch('Start', { x: 254, y, id: 1 })
    for (let x = 225; x >= 50; x -= 25) await touch('Move', { x, y, id: 1 })
    await touch('End')
    await p.waitForFunction(() => document.querySelector('.circuits .tabs')?.scrollLeft > 50)
  }
  await strip.locator('button').last().tap()
  await p.waitForFunction(() => {
    const row = document.querySelector('.circuits .tabs')
    if (!row?.lastElementChild.matches('[aria-selected=true]')) return false
    const selected = row.lastElementChild.getBoundingClientRect()
    const rect = row.getBoundingClientRect()
    return selected.left >= rect.left - 1 && selected.right <= rect.right + 1
  })
  await shot(p, 'islands')
  await act(p, 'home')
  await act(p, 'garage')
  await act(p, 'rover')
  await reachable(p, '[data-act=kind-wear]')
  await act(p, 'garage')
  await act(p, 'upgrades')
  await reachable(p, '[data-act=bench-do]')
  await act(p, 'garage')
  await act(p, 'paint')
  await wait(p, 'paint')
  await size(p, 568, 320)
  for (const side of ['left', 'back', 'right', 'front', 'lid'])
    await reachable(p, '[data-do="side:' + side + '"]')
  await p.locator('[data-do=back]').tap()
  await wait(p, 'skins')
  await p.evaluate(() => {
    rally.profile.credits = 100
  })
  await act(p, 'look:1')
  await p.locator('[data-paint="1"].on').waitFor()
  await act(p, 'paint')
  await p.waitForFunction(() => rally.profile.kit.skin === 1)
  assert.equal(await p.evaluate(() => rally.profile.credits), 35)
  await act(p, 'garage')
  await wait(p, 'garage')
  await act(p, 'home')
  await act(p, 'workshop')
  await wait(p, 'workshop')
  await act(p, 'build')
  await wait(p, 'editor')
  const toggle = p.locator('[data-desk=tray]')
  await toggle.tap()
  assert.ok(await p.locator('.desk-tray').isHidden())
  await size(p, 320, 568)
  await reachable(p, '[data-desk=drive]')
  await toggle.tap()
  assert.ok(await p.locator('.desk-tray').isVisible())
  await reachable(p, '[data-desk=drive]')
  await p.locator('[data-desk=close]').tap()
  await p.reload()
  await wait(p, 'home')
  assert.equal(await p.evaluate(() => rally.profile.kit.skin), 1)
  await size(p, 390, 844)
  await act(p, 'settings')
  await act(p, 'settings:device')
  const saver = p.locator('#toggle-touch-saver')
  await saver.check()
  assert.ok(
    await p.evaluate(() => {
      const prefs = rally.profile.settings
      const perf = rally.pack.perf
      const saved = prefs.quality
      prefs.quality = -1
      const lower = perf.level <= 0.7 && perf.sharp <= 0.8 && perf.auto(1, 'track') === 0
      prefs.quality = 1
      const manual = perf.sharp === perf.pacer.scale && perf.level === perf.pacer.level
      prefs.quality = saved
      return lower && manual
    }),
  )
  await saver.uncheck()
  await act(p, 'settings:controls')
  await act(p, 'home')
  console.log('Garage, paint and editor rotation passed')
}

/** Finish a full race using the circuit pilot in the lab. Keep the actual
 * per-tick controls for the replay and fast-forward only the drawing. */
async function finish(p) {
  const src = await build({
    entryPoints: [path.join(here, 'course/pilot.mjs')],
    bundle: true,
    format: 'iife',
    globalName: 'Driver',
    write: false,
  })
  const pilots = await p.evaluateHandle(
    '(()=>{' + src.outputFiles[0].text + ';return Driver.pilots})()',
  )
  const time = await p.evaluate(make => {
    const r = rally.race
    const drive = make(r.track, r.local.actual, { skill: 2 })
    rally.bot = (_, encode) => encode(drive(0))
    let frames = 0
    while (frames++ < 1800 && !r.local.drive(0.1, () => ({}))) {}
    rally.frame(0.02)
    rally.bot = false
    return r.race.cars[0].finished
  }, pilots)
  assert.ok(time > 0)
  // A close finish can play a short film before the result. The lab clock
  // is stopped, so exercise the actual tap-to-skip path after its grace period.
  if (await p.locator('.closing-skip').count()) {
    assert.equal(await p.locator('.closing-skip').textContent(), 'Tap to skip')
    await p.waitForTimeout(540)
    await p.touchscreen.tap(130, 170)
  }
  await wait(p, 'award')
  if (await p.locator('[data-act=grid-results]').count()) {
    await reachable(p, '.race-pay')
    assert.ok(await p.locator('.finish .mine').isVisible())
    await p.locator('.grid-results[aria-expanded=false]').waitFor()
    await act(p, 'grid-results')
    await p.locator('.grid-results[aria-expanded=true]').waitFor()
    assert.equal(
      await p.locator('.finish li:visible').count(),
      await p.evaluate(() => rally.race.players.length),
    )
    await act(p, 'grid-results')
    await p.locator('.grid-results[aria-expanded=false]').waitFor()
    await act(p, 'wallet')
    await p.locator('.wallet-sheet[open] .balance-now[data-bank-balance]').waitFor()
    await shot(p, 'earnings')
    await p.locator('.wallet-sheet .action').tap()
  }
  await shot(p, 'finish')
  await act(p, 'replay')
  await wait(p, 'replay')
  await p.evaluate(() => rally.seek(410))
  await act(p, 'photo')
  assert.equal(await p.evaluate(() => rally.race.cam === 6 && !rally.race.playing), true)
  if (!apple) {
    const touch = await contacts(p)
    const a = { x: 170, y: 184, id: 1 },
      b = { x: 280, y: 184, id: 2 }
    const distance = () =>
      p.evaluate(() => {
        const camera = rally.stage.camera.position
        const car = rally.race.replay.seek(rally.race.at).cars[0]
        return Math.hypot(camera.x - car.x, camera.z - car.z)
      })
    const before = await distance()
    await touch('Start', a)
    await touch('Start', a, b)
    await touch('Move', a, { ...b, x: 338 })
    await touch('End')
    await p.waitForTimeout(100)
    assert.ok((await distance()) < before * 0.85)
  }
  await shot(p, 'photo')
  const download = p.waitForEvent('download')
  await act(p, 'photo-save')
  const png = await readFile(await (await download).path())
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  assert.ok(png.length > 12000)
  await act(p, 'photo')
  await act(p, 'standings')
  await act(p, 'leave')
  await wait(p, 'home')
}

async function modes(a) {
  assert.match(await a.locator('.race-now small').textContent(), /20 bots/)
  await act(a, 'wallet')
  await a.locator('.wallet-sheet .next-part:not(.active-job)').waitFor()
  assert.match(await a.locator('.wallet-sheet .active-job').textContent(), /first race/i)
  assert.match(await a.locator('.wallet-sheet .active-job .money').textContent(), /^\+16$/)
  assert.equal(
    await a
      .locator('.wallet-sheet .money')
      .evaluateAll(nodes => nodes.some(n => /\d\+$/.test(n.textContent))),
    false,
  )
  await shot(a, 'credits')
  await a.locator('.wallet-sheet .tab').tap()
  await act(a, 'race-setup')
  await wait(a, 'solo')
  await act(a, 'solo-step:-1')
  assert.equal(
    await a
      .locator('.poster-caption h1')
      .innerText()
      .then(s => s.toLowerCase()),
    'crown traverse',
  )
  await act(a, 'solo-pick')
  await act(a, 'pick-region:0')
  await act(a, 'pick:0')
  const count = a.locator('[data-solo=count]')
  assert.equal(await count.inputValue(), '20')
  await act(a, 'bot-max')
  assert.equal(await count.inputValue(), '200')
  assert.match(await a.locator('[data-race-size]').textContent(), /201 rovers/)
  await count.fill('30')
  await count.blur()
  assert.equal(await count.inputValue(), '30')
  await a.locator('[data-solo=laps]').selectOption('1')
  await act(a, 'grip:stick')
  for (const [w, h] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [390, 844],
  ]) {
    await size(a, w, h)
    await reachable(a, '[data-act="solo-go"]')
    await reachable(a, '[data-act="solo-pick"]')
    await reachable(a, '[data-solo=count]')
    await reachable(a, '[data-act="grip:stick"]')
    await shot(a, 'solo-' + w)
  }
  const before = await a.evaluate(() => {
    rally.profile.settings.assist = 2
    rally.profile.settings.quality = 0
    rally.profile.kit.build.turbine = 1
    rally.hold = true
    return rally.profile.credits
  })
  await act(a, 'solo-go')
  await wait(a, 'race')
  assert.deepEqual(
    await a.evaluate(() => {
      rally.race.countdown = 0
      rally.frame(0.02)
      return [
        rally.race.players.length,
        rally.race.laps,
        new Set(rally.race.players.filter(p => p.bot).map(p => p.name)).size,
      ]
    }),
    [31, 1, 30],
  )
  await reachable(a, '.thumb-drive')
  assert.equal(await a.locator('.pedals .gas:visible').count(), 0)
  if (!apple) {
    const touch = await contacts(a)
    const start = await centre(a, '.thumb-drive', 1)
    await touch('Start', start)
    assert.equal((await advance(a)).throttle, 1)
    await touch('Move', { ...start, x: start.x - 62, y: start.y - 52 })
    await a.locator('[data-power="turbo"]').waitFor()
    const fast = await advance(a)
    assert.ok(fast.turbo && fast.throttle === 1 && fast.steer < -0.4)
    await shot(a, 'one-thumb')
    await touch('Move', { ...start, x: start.x + 57, y: start.y + 42 })
    await a.locator('[data-power="brake"]').waitFor()
    await advance(a)
    const slow = await advance(a)
    assert.ok(slow.brake === 1 && slow.throttle === 0 && slow.steer > 0)
    await touch('Cancel')
    await advance(a)
    assert.deepEqual(await advance(a), unpack(REST))
  } else {
    await a.locator('.thumb-drive').tap()
    assert.equal((await advance(a)).throttle, 1)
    assert.equal((await advance(a)).throttle, 0)
  }
  await finish(a)
  const after = await a.evaluate(() => rally.profile.credits)
  assert.ok(after > before)
  await a.reload()
  await wait(a, 'home')
  assert.deepEqual(
    await a.evaluate(() => [
      rally.profile.credits,
      rally.pack.profile.solo.count,
      rally.pack.profile.touch.stick,
    ]),
    [after, 31, true],
  )
  console.log(
    'Solo, 30 bots plus the player, one thumb, earnings, standings, replay and saved profile passed',
  )

  const b = await open(768, 1024)
  for (const p of [a, b]) {
    await p.evaluate(() => {
      rally.pack.profile.seen.name = true
      rally.profile.settings.quality = 0
    })
    await p.waitForFunction(() => rally.pack.net.state.link === 'on')
  }
  const selected = await a.evaluate(async () => {
    const { garage } = rally.pack
    rally.profile.credits += garage.price
    if (!(await garage.buy('pebble')).ok) throw Error('Could not buy the test rover')
    Object.assign(garage.own.build, { engine: 'diesel', tire: 'mud', turbine: 1 })
    rally.profile.kit.skin = 4
    garage.keep()
    localStorage.setItem(
      'rover-rally-room',
      JSON.stringify({ parts: 'equal', tire: 'road', listed: true }),
    )
    const { kind, skin, build } = rally.profile.kit
    return [kind, skin, build.engine, build.tire, build.turbine]
  })
  assert.deepEqual(selected, ['pebble', 4, 'diesel', 'mud', 1])
  await act(a, 'online')
  await act(b, 'online')
  await act(a, 'create')
  await a.locator('.room-code .code').waitFor()
  assert.deepEqual(
    await a.evaluate(() => {
      const { set, players } = rally.pack.net.room
      return [set.parts, set.tire, set.listed, players[0].loadout.kind]
    }),
    ['own', null, false, 'pebble'],
  )
  assert.equal(await b.evaluate(async () => (await rally.pack.net.rooms()).length), 0)
  await act(a, 'leave-net')
  await wait(a, 'online')
  await act(a, 'create:public')
  await a.locator('.room-code .code').waitFor()
  await act(a, 'room-tab:setup')
  await act(a, 'room-size:30')
  await a.waitForFunction(
    () => rally.pack.net.room.set.seats === 30 && rally.pack.net.room.set.grid === 30,
  )
  await shot(a, 'public-setup')
  await b.locator('.listed-room').waitFor()
  await b.waitForFunction(() => document.querySelector('.listed-room')?.innerText.includes('29'))
  await shot(b, 'browse')
  await b.locator('.listed-room').tap()
  await act(b, 'ready')
  await a.waitForFunction(() => rally.pack.net.room.players[1]?.ready)
  await act(a, 'launch')
  await Promise.all([a, b].map(p => wait(p, 'race')))
  for (const p of [a, b]) {
    const grid = await p.evaluate(() => {
      const { kind, skin, build } = rally.race.players[0].loadout
      return [rally.race.players.length, kind, skin, build.engine, build.tire, build.turbine]
    })
    assert.deepEqual(grid, [30, ...selected])
  }
  await a.waitForFunction(() => rally.race.race.tick > 40)
  await shot(a, 'public-grid')
  await shot(b, 'tablet-grid')
  for (const p of [b, a]) {
    await act(p, 'pause')
    await act(p, 'leave')
    await wait(p, 'online')
  }
  console.log('Invite only, listing, public join, own garage and 30 rovers on both clients passed')
  await act(a, 'find')
  await a.waitForFunction(() => rally.pack.net.room?.searching)
  await shot(a, 'waiting')
  await b.waitForFunction(() => rally.pack.net.state.activity?.looking === 1)
  await act(b, 'find')
  await a.waitForFunction(() => rally.pack.net.room?.players.length === 2)
  await shot(a, 'matched')
  await act(b, 'leave-net')
  await a.waitForFunction(() => rally.pack.net.room?.searching)
  await act(a, 'leave-net')
  await wait(a, 'online')
  await act(a, 'home')
  await wait(a, 'home')
  await act(a, 'race-now')
  await wait(a, 'race')
  assert.equal(await a.evaluate(() => rally.race.mode), 'bots')
  assert.equal(await a.evaluate(() => rally.pack.net.room), null)
  await act(a, 'pause')
  await act(a, 'leave')
  await wait(a, 'home')
  await act(b, 'home')
  await wait(b, 'home')
  console.log('Waiting, matching, losing a rival and explicitly starting solo passed')
}

async function multiplayer(a, b) {
  for (const p of [a, b]) {
    await p.evaluate(() => {
      rally.hold = false
      rally.pack.profile.seen.name = true
    })
    await p.waitForFunction(() => rally.pack.net.state.link === 'on')
    await act(p, 'online')
  }
  await act(a, 'create')
  const code = await a.locator('.room-code .code').textContent()
  await act(a, 'room-qr')
  const dialog = a.locator('.invite-sheet')
  await dialog.locator('figure svg').waitFor()
  assert.equal(await dialog.locator('.invite-code').inputValue(), code)
  const link = await dialog.locator('.invite-link').inputValue()
  assert.equal(link, origin + route + '?room=' + code)
  await shot(a, 'invite')
  if (shots) await dialog.locator('figure svg').screenshot({ path: path.join(shots, 'qr.png') })
  for (const [w, h] of [
    [320, 568],
    [568, 320],
    [820, 1180],
    [844, 390],
  ]) {
    await size(a, w, h)
    await reachable(a, '.invite-sheet .action')
    assert.ok(await dialog.evaluate(el => el.scrollHeight <= el.clientHeight + 1))
    if (w === 320 || w === 568) await shot(a, 'invite-' + w)
  }
  await dialog.locator('.action').tap()
  await dialog.waitFor({ state: 'detached' })
  await b.goto(link)
  await b.locator('#ticket:enabled').waitFor()
  assert.equal(await b.locator('#ticket').inputValue(), code)
  await b.locator('#ticket').fill('')
  await size(b, 568, 320)
  await b.locator('#ticket').tap()
  // Model a landscape software keyboard and a browser that has already
  // panned its visual viewport. The same row must keep its Join action.
  await b.evaluate(() => {
    Object.defineProperties(visualViewport, {
      height: { configurable: true, value: 148 },
      offsetTop: { configurable: true, value: 16 },
    })
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await b.waitForFunction(() => {
    const box = document.querySelector('#ticket').getBoundingClientRect()
    const join = document.querySelector('[data-act=join]').getBoundingClientRect()
    return box.top >= 16 && box.bottom <= 164 && join.top >= 16 && join.bottom <= 164
  })
  await b.locator('#ticket').evaluate(
    (node, link) => {
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => link } })
      node.dispatchEvent(event)
    },
    origin + route + '?room=' + code,
  )
  assert.equal(await b.locator('#ticket').inputValue(), code)
  await b.evaluate(() => {
    delete visualViewport.height
    delete visualViewport.offsetTop
    visualViewport.dispatchEvent(new Event('resize'))
    rally.pack.profile.touch.latch = true
    rally.pack.profile.seen.name = false
  })
  await b.waitForFunction(() => !document.querySelector('#ui').style.translate)
  await b.locator('#ticket').press('Enter')
  await b.locator('#new-name').fill('Rae')
  await b.locator('#new-name').press('Enter')
  await size(b, 768, 1024)
  await b.locator('[data-act=ready]').waitFor()
  assert.equal(await b.evaluate(() => rally.profile.name), 'Rae')
  await act(b, 'ready')
  await a.waitForFunction(() => document.querySelectorAll('.seat .ready').length > 0)
  await act(a, 'room-qr')
  await dialog.waitFor()
  await a.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert.equal(await a.evaluate(() => rally.pack.net.room?.code), code)
  await shot(a, 'room')
  await shot(b, 'room-tablet')
  await size(b, 320, 568)
  await shot(b, 'room-small')
  await size(b, 768, 1024)
  await act(a, 'launch')
  await Promise.all([a, b].map(p => wait(p, 'race')))
  await Promise.all(
    [a, b].map(p => p.waitForFunction(() => rally.race.net && rally.race.race.tick > 10)),
  )
  await shot(b, 'online')
  await b.locator('.gas').tap()
  await b.waitForFunction(() => rally.race.race.cars[rally.race.me].speed > 1)
  await size(b, 1024, 768)
  await b.waitForFunction(
    () => document.querySelector('.pedals .gas')?.getAttribute('aria-pressed') === 'false',
  )
  assert.equal(await b.evaluate(() => rally.screen), 'race')
  await size(a, 390, 844)
  await act(a, 'pause')
  await a.locator('.menu .note').waitFor()
  assert.match(await a.locator('.menu .note').textContent(), /race continues/i)
  await shot(a, 'pit-menu')
  await act(a, 'settings')
  await a.locator('.still-racing').waitFor()
  await act(a, 'pause')
  await act(a, 'leave')
  await act(b, 'pause')
  await act(b, 'leave')
}

async function offlineGame(p) {
  await act(p, 'settings')
  await act(p, 'settings:device')
  const status = p.locator('[data-copy-status]')
  await shot(p, 'device')
  const available = await p.evaluate(() => !!navigator.serviceWorker && !!window.caches)
  if (!available) {
    assert.match(await status.textContent(), /unavailable/)
    console.log('Offline storage unavailable in this browser')
    return
  }
  // Hold a request open to cancel after some assets have reached disk.
  await p.evaluate(() => {
    const fetchGame = window.fetch
    window.fetch = (url, opts) => {
      if (!String(url).endsWith('/rally.wasm')) return fetchGame(url, opts)
      window.fetch = fetchGame
      return new Promise((ok, no) => {
        opts.signal.addEventListener('abort', () => no(opts.signal.reason), { once: true })
      })
    }
  })
  await act(p, 'save-copy')
  await p.waitForFunction(() => document.querySelector('.device-copy progress').value > 0)
  await act(p, 'cancel-copy')
  await p.waitForFunction(() =>
    document.querySelector('[data-copy-status]').textContent.includes('cancelled'),
  )
  assert.ok(
    await p.evaluate(async () => !(await caches.keys()).some(k => k.startsWith('rover-rally:'))),
  )
  await act(p, 'save-copy')
  await p.waitForFunction(
    () => !/Saving|Finishing/.test(document.querySelector('[data-copy-status]').textContent),
  )
  assert.match(await status.textContent(), /^Saved/)
  await shot(p, 'saved')
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  // Simulate a full phone on a subsequent update. Only this disposable
  // context is affected. The previous installation must remain launchable.
  await p.evaluate(async () => {
    const root = new URL('./', location.href).href
    const book = await caches.open('rover-rally:' + root)
    const url = root + 'offline.json'
    const record = await (await book.match(url)).json()
    await book.put(url, Response.json({ ...record, version: 'earlier' }))
    await caches.open('other-site')
    const write = Cache.prototype.put
    Cache.prototype.put = function (...args) {
      Cache.prototype.put = write
      return Promise.reject(new DOMException('Full', 'QuotaExceededError'))
    }
  })
  await act(p, 'settings:controls')
  await act(p, 'settings:device')
  await act(p, 'save-copy')
  await p.waitForFunction(() =>
    document.querySelector('[data-copy-status]').textContent.includes('previous'),
  )
  await shot(p, 'saved-again')
  // Disable HTTP itself: a browser cache hit must not be enough to pass.
  unavailable = true
  try {
    if (!apple) await p.context().setOffline(true)
    const navigation = await p.goto(origin + route + '?offline=1')
    assert.ok(navigation.ok())
    if (!apple) assert.ok(navigation.fromServiceWorker())
    await wait(p, 'home')
    await start(p)
    assert.ok(await p.evaluate(() => rally.pack.physics.ready))
    await shot(p, 'offline-race')
  } finally {
    unavailable = false
    if (!apple) await p.context().setOffline(false)
  }
  await act(p, 'pause')
  await act(p, 'leave')
  await wait(p, 'home')
  await act(p, 'settings')
  await act(p, 'settings:device')
  await act(p, 'remove-copy')
  await p.locator('[data-act=remove-copy]').waitFor({ state: 'hidden' })
  await p.locator('[data-act=save-copy]:enabled').waitFor()
  assert.match(await status.textContent(), /^Download size/)
  assert.deepEqual(
    await p.evaluate(async () => (await caches.keys()).filter(s => s.startsWith('rover-rally:'))),
    [],
  )
  assert.ok(await p.evaluate(() => caches.has('other-site')))
  console.log(
    'Cancelled, saved, survived a quota failure, booted and raced without HTTP, removed only this game copy',
  )
}

try {
  if (shots) await mkdir(shots, { recursive: true })
  server = await preview({ site, lab: true, unavailable: () => unavailable })
  origin = server.origin
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple
      ? {}
      : process.platform === 'darwin'
        ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
        : { args: ['--enable-unsafe-swiftshader'] }),
  })
  const p = await open(390, 844)
  await wait(p, 'home')
  await shot(p, 'home')
  if (process.argv.includes('--modes')) {
    await modes(p)
    assert.deepEqual(errors, [])
  } else if (process.argv.includes('--offline')) {
    await offlineGame(p)
    assert.deepEqual(errors, [])
  } else {
    await menus(p)
    if (!apple) await steeringSensor(p)
    await act(p, 'settings')
    await act(p, 'settings:controls')
    await p.locator('#toggle-touch-swap').check()
    await p.locator('#toggle-touch-latch').check()
    await p.locator('#select-touch-size').selectOption('2')
    await p.reload()
    await wait(p, 'home')
    const prefs = await p.evaluate(() => rally.pack.profile.touch)
    assert.ok(prefs.latch && prefs.swap && prefs.size === 2)
    await start(p)
    await p.locator('.pedals .gas').tap()
    assert.equal((await advance(p)).throttle, 1)
    await p.locator('.pedals .brake').tap()
    assert.equal((await advance(p)).brake, 1)
    assert.equal((await advance(p)).throttle, 1)
    await act(p, 'camera')
    await act(p, 'pause')
    await act(p, 'resume')
    assert.equal((await advance(p)).throttle, 0)
    assert.equal(await p.evaluate(() => rally.race.cam), 1)
    await act(p, 'camera')
    await act(p, 'camera')
    const c = apple ? null : await p.context().newCDPSession(p)
    for (const [w, h] of [
      [320, 568],
      [390, 844],
      [768, 1024],
      [568, 320],
      [844, 390],
      [1180, 820],
      [390, 844],
    ]) {
      const insets =
        w === 390 ? { top: 47, bottom: 34 } : w === 844 ? { left: 47, right: 47, bottom: 21 } : {}
      await c?.send('Emulation.setSafeAreaInsetsOverride', { insets })
      await size(p, w, h)
      if (await p.evaluate(() => rally.screen === 'pause')) await act(p, 'resume')
      for (const id of ['left', 'right', 'gas', 'brake', 'turbo'])
        await reachable(p, '.pedals .' + id)
      for (const id of ['camera', 'pause']) await reachable(p, '.hud [data-act=' + id + ']')
      assert.ok(
        await p.evaluate(
          () =>
            document.querySelector('.left').getBoundingClientRect().x >
            document.querySelector('.gas').getBoundingClientRect().x,
        ),
      )
      if (c)
        assert.ok(
          await p.evaluate(edges => {
            const b = document.querySelector('.pedals').getBoundingClientRect()
            return (
              b.left >= (edges.left || 0) &&
              b.right <= innerWidth - (edges.right || 0) &&
              b.bottom <= innerHeight - (edges.bottom || 0) &&
              document.querySelector('.race-top').getBoundingClientRect().top >= (edges.top || 0)
            )
          }, insets),
        )
    }
    await c?.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
    await c?.detach()
    await act(p, 'pause')
    await act(p, 'settings')
    await p.locator('#toggle-touch-swap').uncheck()
    await p.locator('#toggle-touch-latch').uncheck()
    await act(p, 'pause')
    await act(p, 'resume')
    console.log('Saved controls, rotation, pause and tap-to-lock passed')
    if (!apple) await fingers(p)
    else {
      await size(p, 844, 390)
      await wait(p, 'pause')
      await act(p, 'resume')
    }
    await shot(p, 'race')
    await finish(p)
    console.log('Race, replay and PNG passed')
    const b = await open(768, 1024)
    await multiplayer(p, b)
    console.log('Two drivers raced on loopback')
    const desktop = await open(1280, 720, false)
    if (await desktop.locator('[data-act=name-skip]').count())
      await desktop.locator('[data-act=name-skip]').click()
    assert.equal(await desktop.locator('[data-act=race-now]').count(), 1)
    await desktop.evaluate(async () => {
      rally.hold = true
      rally.profile.settings.quality = 0
      await rally.start('test')
      rally.race.countdown = 0
    })
    assert.equal(await desktop.locator('.pedals').count(), 0)
    await desktop.keyboard.down('ArrowUp')
    assert.equal((await advance(desktop)).throttle, 1)
    await desktop.keyboard.up('ArrowUp')
    assert.equal((await advance(desktop)).throttle, 0)
    assert.deepEqual(errors, [])
    console.log('Desktop keyboard passed. No page errors.')
  }
} catch (error) {
  for (const context of browser?.contexts() ?? []) {
    const p = context.pages()[0]
    if (!p || p.isClosed()) continue
    await shot(p, 'failure').catch(() => {})
    console.error(
      await p
        .evaluate(() => [
          document.documentElement.dataset.screen,
          document.body.innerText.slice(0, 200),
        ])
        .catch(() => null),
    )
  }
  throw error
} finally {
  await browser?.close()
  await server?.close()
}
