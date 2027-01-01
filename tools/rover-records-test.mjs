// node tools/rover-records-test.mjs --from=site [--webkit] [--shots=directory]
// Recreate the Grey Melt report with real steering and a disposable server.
// No fixture inserts times into the public board.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { preview } from './rover-preview.mjs'

const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const day = 20819
const clock = Date.now
const start = clock()
const noon = day * 86400000 + 43200000
const src = await build({
  entryPoints: [fileURLToPath(new URL('../web/rover-pack/course/pilot.mjs', import.meta.url))],
  bundle: true,
  format: 'iife',
  globalName: 'Driver',
  write: false,
})
let server, browser
const errors = []
const act = (p, key) =>
  p
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .tap()
const screen = (p, name) => p.waitForFunction(name => window.rally?.screen === name, name)
const shot = (p, name) => shots && p.screenshot({ path: shots + '/' + name + '.jpg', quality: 90 })
const connected = p =>
  p.waitForFunction(() => window.rally?.screen === 'home' && rally.pack.net.state.features.daily)
const mine = (p, where) => p.evaluate(async query => (await rally.pack.net.board(query)).me, where)

async function driver(name, prior) {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  p.setDefaultTimeout(35000)
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(noon => {
    globalThis.roverNow = noon
  }, noon)
  await p.goto(server.url)
  await firstDrive(p)
  await connected(p)
  await p.evaluate(
    async ({ name, prior, day }) => {
      const q = rally.pack
      await q.net.rename(name)
      rally.profile.name = name
      rally.profile.settings.muted = true
      rally.profile.settings.quality = 0
      rally.hold = true
      q.profile.chase = 'none'
      if (prior) {
        q.profile.dailyBest[day] = 59.797
        q.profile.laps[0] = 15.476
        q.profile.laps[1] = 17.847
      }
      q.garage.keep()
      q.save()
    },
    { name, prior, day },
  )
  await act(p, 'daily')
  await p.waitForSelector('.day-page .day-personal')
  return p
}
async function drive(p, delay = 0, offline = false) {
  await act(p, 'start')
  await screen(p, 'race')
  const make = await p.evaluateHandle(
    '(()=>{' + src.outputFiles[0].text + ';return Driver.pilots})()',
  )
  const detail = await p.evaluate(
    ({ make, delay, offline }) => {
      const r = rally.race
      const drive = make(r.track, r.local.actual, { skill: 2 })
      rally.bot = (state, encode) => encode(state.tick < delay * 120 ? { brake: 1 } : drive(0))
      r.countdown = 0
      if (offline) rally.pack.net.disconnect()
      let frames = 0
      while (frames++ < 2500 && !r.local.drive(0.1, () => ({}))) {}
      rally.frame(0.02)
      rally.bot = false
      return { time: r.race.cars[0].finished, track: r.track.name, laps: r.laps }
    },
    { make, delay, offline },
  )
  await make.dispose()
  assert.ok(detail.time > 0)
  await screen(p, 'award')
  console.log('Driven', detail)
  return detail
}

try {
  Date.now = () => noon + clock() - start
  server = await preview({ site: arg('from'), lab: true })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const leader = await driver('Comet', false)
  const first = await drive(leader, 12)
  assert.equal(first.track, 'Grey Melt')
  assert.equal(first.laps, 2)
  await leader.waitForFunction(() => rally.race.rank?.includes('Today'))
  assert.equal((await mine(leader, { daily: day })).rank, 1)
  await leader.close()
  const p = await driver('Quartz', true)
  await p.waitForSelector('.day-who')
  assert.match(await p.locator('.day-personal').textContent(), /59\.797.*Local/i)
  assert.equal(await mine(p, { daily: day }), null)
  await shot(p, 'local')
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1280, 760],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(
      () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    )
    await shot(p, 'local-' + width)
    const bounds = await p.evaluate(() => {
      const $ = q => document.querySelector(q)
      const content = $('.day-personal')
      const layout = $('.day-page')
      const goal = content.querySelector('small').getBoundingClientRect()
      const tabs = $('.day-times .tabs').getBoundingClientRect()
      return {
        gap: tabs.top - goal.bottom,
        personal: content.scrollWidth - content.clientWidth,
        width: layout.scrollWidth - layout.clientWidth,
      }
    })
    assert.ok(
      bounds.gap >= -1 && bounds.personal <= 1 && bounds.width <= 1,
      'Daily layout at ' + width + ' ' + JSON.stringify(bounds),
    )
  }
  const next = await drive(p, 3)
  assert.ok(next.time > 59.797 && next.time < first.time)
  await p.waitForFunction(() => rally.race.rank?.includes('Today'))
  const checked = await mine(p, { daily: day })
  assert.equal(checked.rank, 1)
  assert.ok(Math.abs(next.time - checked.time) < 0.0006)
  await act(p, 'leave')
  await p.waitForSelector('.day-personal .proof-local')
  await p.waitForSelector('.day-personal small:has-text("Verified")')
  await shot(p, 'verified')
  // This one is still behind the old local PB, but beats our own server time.
  const faster = await drive(p, 1)
  assert.ok(faster.time > 59.797 && faster.time < next.time)
  await p.waitForFunction(() => rally.race.rank?.includes('Today'))
  assert.ok(Math.abs((await mine(p, { daily: day })).time - faster.time) < 0.0006)
  assert.equal(await p.evaluate(d => rally.pack.profile.dailyBest[d], day), 59.797)
  await act(p, 'leave')
  await screen(p, 'circuit')
  for (const [track, best, name] of [
    [0, 15.476, 'Sunshade Loop'],
    [1, 17.847, 'Copper Canopy'],
  ]) {
    await p.evaluate(track => rally.go('track:' + track), track)
    await p.waitForSelector('.lap-personal .subhead:has-text("Local")')
    assert.equal(await mine(p, { track }), null)
    const run = await drive(p, 2)
    assert.equal(run.track, name)
    assert.ok(run.time > best)
    await p.waitForFunction(() => rally.race.rank?.includes('World'))
    const posted = await mine(p, { track })
    assert.ok(Math.abs(posted.time - run.time) < 0.0006)
    assert.equal(await p.evaluate(t => rally.pack.profile.laps[t], track), best)
    await act(p, 'leave')
    await screen(p, 'circuit')
  }
  await p.close()

  const waiting = await driver('Beacon', false)
  const saved = await drive(waiting, 1, true)
  await waiting.waitForFunction(
    () => Object.keys(JSON.parse(localStorage.getItem('rover-rally-laps') || '{}')).length,
  )
  await act(waiting, 'leave')
  await waiting.waitForSelector('.proof-pending')
  await shot(waiting, 'pending')
  await waiting.reload()
  await connected(waiting)
  await waiting.waitForFunction(day => !rally.pack.net.pendingRun({ daily: day }), day)
  const replayed = await mine(waiting, { daily: day })
  assert.ok(Math.abs(replayed.time - saved.time) < 0.0006)
  await act(waiting, 'daily')
  await waiting.waitForSelector('.proof-verified')
  await shot(waiting, 'restored')
  assert.deepEqual(errors, [])
  console.log('Daily, two circuits, offline capture, reload and server verification passed.')
} finally {
  await browser?.close()
  await server?.close()
  Date.now = clock
}
