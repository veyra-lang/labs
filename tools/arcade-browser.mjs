// Local acceptance: a real WebGL client plus two distinct WebSocket clients.
// Only the test build exposes the instrumentation below.
import { chromium } from 'playwright-core'
import { buildArcade } from '../web/arcade/build.mjs'
import { serveArcade } from '../web/arcade/server.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const work = resolve('.tmp/arcade28/acceptance')
const frames = join(work, 'frames')
mkdirSync(frames, { recursive: true })
const { html, program } = await buildArcade(work, { inspect: true })
const local = pathToFileURL(join(work, 'arcade', 'index.html')).href
const host = await serveArcade({ html, program, port: 0 })
const origin = 'http://127.0.0.1:' + host.port
const args = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding']
if (process.platform === 'darwin') args.push('--use-angle=metal')
const issues = [],
  proof = {}
let browser
const button = async (p, id) =>
  p
    .locator('[data-act="' + id + '"]')
    .first()
    .click({ timeout: 5000 })
const shot = async (p, name) => {
  await p.waitForTimeout(210)
  await p.screenshot({ path: join(frames, name + '.png') })
}
function watch(page) {
  page.on('pageerror', err => issues.push(err.message))
  page.on('console', m => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 320))
  })
  page.on('request', req => {
    if (![local, origin + '/', 'data:', 'blob:'].some(prefix => req.url().startsWith(prefix)))
      issues.push('External request ' + new URL(req.url()).origin)
  })
}
async function ready(page, url, phase = 'menu') {
  watch(page)
  await page.goto(url)
  await page.waitForFunction(p => window.riot?.c.phase === p, phase, { timeout: 16000 })
}
async function inventory() {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  await ready(page, local + '?lang=en')
  await shot(page, 'menu')
  for (const panel of ['mode', 'map', 'heroes', 'records', 'settings', 'rooms', 'how', 'source']) {
    await button(page, panel)
    if (panel === 'map')
      await page.waitForFunction(() => document.querySelectorAll('.arena img').length === 6)
    if (panel === 'mode') assert.equal(await page.locator('.modes .option').count(), 8)
    if (panel === 'heroes') assert.equal(await page.locator('.faces button').count(), 10)
    if (panel === 'source') {
      assert.match(await page.locator('#sample').innerText(), /fn protectionFrames/)
      await page.locator('[data-act="download"]').waitFor()
      assert.doesNotMatch(await page.locator('.panelBody').innerText(), /prompt|coding agent/i)
    }
    await shot(page, panel)
    await button(page, 'close')
  }
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  await button(page, 'settings')
  await button(page, 'quality-0')
  await page.waitForFunction(() => riot.view.dimensions[0] <= 1280)
  await button(page, 'quality-2')
  await page.waitForFunction(
    () => riot.view.dimensions[0] === Math.round(innerWidth * devicePixelRatio),
  )
  await button(page, 'quality-1')
  assert.equal(await page.locator('#renderSize').innerText(), '1366 × 768')
  await button(page, 'close')
  const frame = await page.evaluate(() => riot.view.frame)
  const recovery = await page.evaluate(async () => {
    const { view, canvas } = riot
    const device = view.gl.getContext()
    const control = device.getExtension('WEBGL_lose_context')
    if (!control) return 'extension unavailable'
    const result = new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error('WebGL context did not recover')), 6000)
      canvas.addEventListener(
        'webglcontextrestored',
        () => {
          clearTimeout(timer)
          ok('restored')
        },
        { once: true },
      )
      canvas.addEventListener(
        'webglcontextlost',
        () => setTimeout(() => control.restoreContext(), 50),
        { once: true },
      )
    })
    control.loseContext()
    return result
  })
  await page.waitForFunction(before => riot.view.frame > before + 5 && !riot.view.gl.lost, frame)
  assert.equal(await page.evaluate(() => riot.view.gl.getContext().getError()), 0)
  proof.context = recovery
  await button(page, 'play')
  await page.waitForFunction(() => riot.c.phase === 'play' && riot.vm.s.clock > 8)
  await page.keyboard.down('KeyW')
  await page.keyboard.down('KeyZ')
  await page.waitForTimeout(700)
  await page.keyboard.up('KeyZ')
  await page.keyboard.up('KeyW')
  assert.ok((await page.evaluate(() => riot.vm.a.player.shots[0])) > 0)
  await page.keyboard.press('KeyP')
  await page.waitForFunction(() => riot.c.panel === 'pause')
  const frozen = await page.evaluate(() => riot.vm.s.clock)
  await page.waitForTimeout(160)
  assert.equal(await page.evaluate(() => riot.vm.s.clock), frozen)
  await button(page, 'resume')
  await page.waitForFunction(t => riot.vm.s.clock > t, frozen)
  await page.evaluate(() => {
    riot.vm.e.clock.value = riot.vm.s.duration - 1
  })
  await page.waitForFunction(() => riot.c.phase === 'result')
  assert.equal(await page.evaluate(() => riot.vm.a.progress[1]), 1)
  await shot(page, 'finished')
  await button(page, 'leave')
  await page.waitForFunction(() => riot.c.phase === 'menu')
  await page.reload()
  await page.waitForFunction(() => window.riot?.c.phase === 'menu')
  assert.equal(await page.evaluate(() => riot.vm.a.progress[1]), 1)
  for (let map = 0; map < 6; map++) {
    await page.goto(local + '?map=' + map + '&mode=' + (map >= 4 ? 7 : 0) + '&play=1&lang=en')
    await page.waitForFunction(() => window.riot?.vm.s.clock >= 12)
    assert.equal(await page.evaluate(() => riot.vm.s.area), map)
    await shot(page, 'map-' + map)
  }
  for (let mode = 0; mode < 8; mode++) {
    const map = mode === 7 ? 5 : mode % 4
    await page.goto(local + '?map=' + map + '&mode=' + mode + '&play=1')
    await page.waitForFunction(() => window.riot?.vm.s.clock >= 10)
    assert.equal(await page.evaluate(() => riot.vm.s.mode), mode)
    await shot(page, 'mode-' + mode)
  }
  proof.offline = { maps: 6, modes: 8, localProgress: true }
  await page.close()
}
async function multitouch() {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  })
  await ready(page, local + '?touch=1')
  await shot(page, 'touch-menu')
  assert.deepEqual(await page.evaluate(() => riot.view.dimensions), [780, 1688])
  proof.sizes = []
  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [390, 844],
    [600, 960],
    [768, 1024],
    [1024, 768],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    for (const name of ['menu', 'mode', 'map', 'heroes', 'settings', 'source']) {
      if (name === 'source') {
        await page.locator('[data-act="settings"]').first().tap()
        await page.locator('.panel [data-act="source"]').tap()
        await page.locator('#sample').waitFor()
        await page.locator('[data-act="download"]').waitFor()
      } else if (name !== 'menu') {
        await page
          .locator('[data-act="' + name + '"]')
          .first()
          .tap()
      }
      if (name === 'map')
        await page.waitForFunction(() => document.querySelectorAll('.arena img').length === 6)
      await shot(page, 'narrow-' + width + '-' + name)
      const bad = await page.evaluate(() => {
        const nodes = document.querySelectorAll(
          document.querySelector('.panel') ? '.panel button,.panel input' : '.home button',
        )
        return [...nodes]
          .filter(
            el =>
              el.clientWidth > 0 &&
              (el.getBoundingClientRect().right > innerWidth + 2 ||
                el.getBoundingClientRect().left < -2 ||
                el.scrollWidth > el.clientWidth + 3),
          )
          .map(el => el.dataset.act ?? el.id)
      })
      proof.sizes.push({ width, height, name, bad })
      if (name !== 'menu') await page.locator('[data-act="close"]').first().tap()
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-act="play"]').tap()
  await page.waitForFunction(() => riot.c.phase === 'play')
  await shot(page, 'touch-portrait')
  await page.setViewportSize({ width: 844, height: 390 })
  await shot(page, 'touch-landscape')
  const devtools = await page.context().newCDPSession(page)
  const center = async (selector, id) => {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box)
    return { id, x: box.x + box.width * 0.5, y: box.y + box.height * 0.5 }
  }
  const one = await center('#stick', 1),
    two = await center('.touchButton.fire', 2)
  const send = (type, touchPoints) =>
    devtools.send('Input.dispatchTouchEvent', { type, touchPoints })
  await send('touchStart', [one])
  await send('touchStart', [one, two])
  await send('touchMove', [
    { ...one, y: one.y - 42 },
    { ...two, x: two.x + 24 },
  ])
  await page.waitForTimeout(280)
  const data = await page.evaluate(() => ({
    shots: riot.vm.a.player.shots[0],
    forward: riot.c.input.forward,
    pressed: riot.c.input.keys,
  }))
  assert.ok(data.shots > 0 && data.forward > 0.6 && data.pressed & 1)
  await send('touchEnd', [])
  await page.waitForTimeout(110)
  assert.equal(await page.evaluate(() => riot.c.input.keys & 1), 0)
  proof.touch = data
  await page.close()
}
async function duel(kind) {
  const context = await browser.newContext({ viewport: { width: 1080, height: 650 } })
  const other =
    kind === 'lan' ? await browser.newContext({ viewport: { width: 1080, height: 650 } }) : context
  const left = await context.newPage(),
    right = await other.newPage()
  const both = [left, right]
  const codePage = kind === 'lan' ? origin + '/arcade/' : local
  await Promise.all(
    both.map(async (page, i) => {
      await ready(page, codePage + '?count=2&map=1&mode=0&lang=en&skin=' + i + '&kind=' + kind)
      await button(page, 'rooms')
      await button(page, 'transport-' + kind)
    }),
  )
  await button(left, 'createRoom')
  await left.waitForFunction(() => riot.c.netInfo?.owner, null, { timeout: 8000 })
  const code = await left.evaluate(() => riot.c.code)
  await right.locator('#roomInput').fill(code)
  await button(right, 'join')
  await Promise.all(
    both.map(p =>
      p.waitForFunction(() => riot.c.netInfo?.players.length === 2, null, { timeout: 8000 }),
    ),
  )
  await button(left, 'launch')
  await Promise.all(
    both.map(p =>
      p.waitForFunction(() => riot.c.phase === 'play' && riot.vm.s.clock > 9, null, {
        timeout: 8000,
      }),
    ),
  )
  const sample = page =>
    page.evaluate(() => {
      const {
        vm: { s, a },
        c,
      } = riot
      return {
        tick: s.clock,
        me: c.me,
        x: a.player.x[0],
        z: a.player.z[0],
        hp: a.player.hp[1],
        pops: a.player.pops[0],
        falls: a.player.falls[1],
        shots: a.player.shots[0],
        score: s.scoreA,
      }
    })
  const before = await sample(left)
  await left.bringToFront()
  if (await left.evaluate(() => !!riot.c.panel)) await left.evaluate(() => riot.action('resume'))
  await left.keyboard.down('w')
  await left.waitForTimeout(412)
  await left.keyboard.up('w')
  await left.waitForTimeout(300)
  const moved = await Promise.all(both.map(sample))
  assert.ok(Math.hypot(moved[0].x - before.x, moved[0].z - before.z) > 0.1)
  assert.ok(Math.hypot(moved[0].x - moved[1].x, moved[0].z - moved[1].z) < 0.4)
  proof[kind] = { before, moved }
  if (kind === 'lan') {
    // Arrange a sight line only. The client must still fire an ordinary
    // control packet; the server computes every impact, respawn and point.
    const game = host.groups.get(code).simulation
    const p = game.a.player
    for (let i = 0; i < 2; i++) {
      p.x[i] = -23 + i * 4
      p.z[i] = 2
      p.y[i] = 0
      p.yaw[i] = i ? -Math.PI / 2 : Math.PI / 2
      p.vx[i] = p.vz[i] = 0
      p.protection[i] = 0
      game.a.controls.yaw[i] = p.yaw[i]
    }
    await left.evaluate(() => {
      riot.c.input.yaw = Math.PI / 2
      riot.c.input.pitch = -0.085
    })
    await left.waitForTimeout(160)
    await left.keyboard.down('KeyZ')
    await right.waitForFunction(() => riot.vm.a.player.falls[1] === 1, null, { timeout: 4000 })
    await left.keyboard.up('KeyZ')
    await left.waitForTimeout(140)
    const duel = await Promise.all(both.map(sample))
    assert.ok(
      duel.every(row => row.pops === 1 && row.falls === 1 && row.score === 1 && row.hp === 0),
    )
    proof.lan.duel = duel
    await Promise.all([shot(left, 'duel-one'), shot(right, 'duel-two')])
    await left.waitForFunction(() => riot.vm.a.player.alive[1] === 1)
    await right.waitForFunction(() => riot.vm.a.player.alive[1] === 1)
  }
  await context.close()
  if (other !== context) await other.close()
}
try {
  browser = await chromium.launch({
    channel: process.platform === 'darwin' ? 'chromium' : undefined,
    headless: true,
    args,
  })
  await inventory()
  await multitouch()
  await duel('lan')
  await duel('tabs')
  assert.deepEqual(
    proof.sizes.filter(record => record.bad.length),
    [],
  )
  assert.deepEqual(issues, [])
  console.log(JSON.stringify(proof))
} finally {
  writeFileSync(join(work, 'results.json'), JSON.stringify({ proof, issues }, null, 2))
  await browser?.close()
  await host.close()
}
