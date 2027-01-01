// node tools/rover-replay-test.mjs --from=site [--webkit] [--field=201]
// Real loopback scenes, real UI controls, actual video playback and seek.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { game, lap } from '../tests/rover-online-kit.mjs'
import { daily, dayKit, DAILY_GRID, DAY } from '../web/rover-pack/calendar.mjs'
import { loadout } from '../web/rover-pack/arena.mjs'
import { putDrive } from '../web/rover-pack/wire.mjs'

const flag = k => process.argv.find(a => a.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const native = process.argv.includes('--native')
const showcase = process.argv.includes('--showcase')
const wide = showcase || process.argv.includes('--wide')
const shots = flag('shots')
const count = Number(flag('field') ?? 21)
const kinds = process.argv.includes('--quick')
  ? [[390, 844]]
  : [
      [390, 844],
      [320, 568],
      [844, 390],
      [768, 1024],
      [1280, 720],
    ]
const site = flag('from')
const noon = DAILY_GRID * DAY + DAY / 2
function playback(store) {
  const player = store.create(Buffer.alloc(32, 21), 'Nova', 3)
  const chassis = loadout({
    kind: 'pip',
    skin: 4,
    flag: { shape: 'heart' },
    build: { engine: 'diesel', stage: 1, turbine: 2 },
  })
  const path = lap({ track: 0, loadout: chassis })
  const run = store.record({
    ...path,
    player: player.id,
    kind: 'lap',
    inputs: putDrive(path.inputs),
  })
  const day = daily(DAILY_GRID, game.list.length)
  const kit = loadout(dayKit(day, chassis, game.track(day)))
  const race = lap({ ...day, mode: 'daily', loadout: kit, seconds: 330 })
  store.record({
    ...race,
    player: player.id,
    kind: 'daily',
    mode: 'daily',
    track: day.day,
    real: day.track,
    sky: day.sky,
    rule: day.rule,
    inputs: putDrive(race.inputs),
  })
  const second = store.create(Buffer.alloc(32, 26), 'Second racer', 1)
  const slower = lap({ ...day, mode: 'daily', loadout: kit, hold: 0.77, seconds: 340 })
  store.record({
    ...slower,
    player: second.id,
    kind: 'daily',
    mode: 'daily',
    track: day.day,
    real: day.track,
    sky: day.sky,
    rule: day.rule,
    inputs: putDrive(slower.inputs),
  })
  return { time: path.time, id: run.run }
}
const src = await build({
  entryPoints: [fileURLToPath(new URL('../web/rover-pack/course/pilot.mjs', import.meta.url))],
  bundle: true,
  format: 'iife',
  globalName: 'Pilot',
  write: false,
})
const server = await preview({ site, lab: true })
const first = playback(server.records)
let browser,
  p,
  phase = 'start'
const errors = []
async function shot(suffix) {
  if (!shots) return
  await p.screenshot({ path: shots + '/' + suffix + '.jpg', quality: 88 })
}
function note(label) {
  phase = label
  console.log(label)
}
async function checkInside(selector) {
  const issues = await p.evaluate(
    selector =>
      [...document.querySelectorAll(selector)].flatMap(el => {
        const r = el.getBoundingClientRect()
        return r.width > 0 &&
          r.height > 0 &&
          (r.top < -0.5 ||
            r.left < -0.5 ||
            r.bottom > innerHeight + 0.5 ||
            r.right > innerWidth + 0.5)
          ? [[el.tagName, el.className, r.left, r.top, r.width, r.height]]
          : []
      }),
    selector,
  )
  assert.deepEqual(issues, [], selector + ' should fit ' + JSON.stringify(issues))
}
const seat = () => p.evaluate(() => rally.pack.studio.driver)
const act = k => p.locator(`[data-act="${k}"]:visible`).first().click()
const film = k => p.locator(`[data-film="${k}"]:visible`).first().click()
const screen = name => p.waitForFunction(n => window.rally?.screen === n, name)
const seek = sec => p.evaluate(sec => rally.seek(sec * 120), sec)
async function fit([width, height]) {
  await p.setViewportSize({ width, height })
  await p.waitForTimeout(150)
  await p.evaluate(() => {
    if (rally.screen === 'replay') rally.seek(rally.race.at)
  })
}
async function decode() {
  const media = p.locator('.rv-film video')
  await p.waitForFunction(() => {
    const v = document.querySelector('.rv-film video')
    return v.readyState >= 2 || v.error
  })
  return media.evaluate(async v => {
    if (v.error) throw Error('Undecodable output ' + v.error.code)
    const cv = document.createElement('canvas')
    cv.width = 82
    cv.height = 72
    const c = cv.getContext('2d', { willReadFrequently: true })
    const grab = () => {
      c.drawImage(v, 0, 0, cv.width, cv.height)
      return c.getImageData(0, 0, cv.width, cv.height).data
    }
    const seek = frac =>
      new Promise((res, rej) => {
        const t = setTimeout(() => rej(Error('Seeking the saved video stalled')), 5000)
        v.onseeked = () => {
          clearTimeout(t)
          res()
        }
        v.currentTime = v.duration * frac
      })
    await seek(0.025)
    const a = grab()
    await seek(0.78)
    const b = grab()
    let diff = 0,
      lit = 0
    for (let k = 0; k < a.length; k += 4) {
      diff += Math.abs(a[k] - b[k])
      lit += a[k] + a[k + 1] + a[k + 2]
    }
    return { w: v.videoWidth, h: v.videoHeight, duration: v.duration, lit, diff }
  })
}
try {
  if (shots) await mkdir(shots, { recursive: true })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'no-preference',
    acceptDownloads: true,
  })
  p.on('pageerror', e => errors.push(e.message.slice(0, 160)))
  p.setDefaultTimeout(19000)
  await p.addInitScript(
    ({ noon, native }) => {
      window.roverNow = noon
      if (native) globalThis.VideoEncoder = undefined
    },
    { noon, native },
  )
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => window.rally?.pack.net.state.features.boards)
  await p.evaluate(async showcase => {
    rally.hold = true
    await rally.pack.fuel()
    rally.profile.settings.quality = showcase ? 1 : 0
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
  }, showcase)
  note('Watch a verified driver')
  const personal = await p.evaluate(() => [
    rally.profile.credits,
    rally.pack.profile.xp,
    rally.pack.profile.stats.races,
  ])
  await p.evaluate(() => rally.go('track:0'))
  const vid = p.locator('#board [data-act^="watch-lap:"]')
  await vid.first().waitFor()
  await shot('board')
  await vid.first().click()
  await screen('replay')
  await seek(7.1)
  const data = await p.evaluate(async id => {
    const r = rally.race,
      q = rally.pack
    const record = await q.net.ghost(id)
    return {
      keys: Object.keys(record),
      public: Object.keys(record.view),
      stats: [rally.profile.credits, q.profile.xp, q.profile.stats.races],
      watch: r.watch,
      track: r.track.id,
      driver: r.players[0].name,
      kind: r.players[0].loadout.kind,
      position: r.replay.seek(120 * 7.1).cars[0].x,
      point: record.path[212][0],
      time: r.to / 120,
    }
  }, first.id)
  assert.deepEqual(data.stats, personal)
  assert.equal(data.driver, 'Nova')
  assert.equal(data.kind, 'pip')
  assert.equal(data.time, first.time)
  assert.equal(data.watch, true)
  assert.ok(Math.abs(data.position - data.point) < 0.001)
  for (const key of [...data.keys, ...data.public])
    assert.ok(!['input', 'inputs', 'damage', 'art', 'password', 'secret', 'device'].includes(key))
  await shot('watch')
  await act('review-grid')
  await shot('splits')
  await act('review-grid')
  await act('standings')
  await screen('circuit')
  await p.evaluate(() => rally.go('home'))
  await screen('home')
  note('Open a public daily from rankings')
  await act('tables')
  await screen('tables')
  await act('table:today')
  await p.locator('.rk-caption .rv-watch').first().waitFor()
  await shot('daily-table')
  assert.equal(await p.locator('.rk-list .rv-watch').count(), 1)
  await p.locator('.rk-caption .rv-watch').first().click()
  await screen('replay')
  await seek(8)
  assert.equal(await p.evaluate(() => rally.race.daily), true)
  await act('standings')
  await screen('tables')
  assert.equal(await p.locator('.rankings').getAttribute('data-tab'), 'today')
  await act('table:circuits')
  await p.locator('.rk-record .rv-watch').first().waitFor()
  await shot('circuit-table')
  await p.evaluate(() => rally.go('home'))
  await screen('home')
  note('Race and save a ' + count + '-rover finish')
  await p.evaluate(async count => {
    const q = rally.pack
    q.plans.bots = () => ({
      mode: 'bots',
      track: 0,
      count,
      seed: 5917,
      laps: 1,
      rule: null,
      sky: null,
      weatherSeed: 441013,
      skill: 1,
      turbo: true,
      items: { cells: true, nuts: true },
    })
    await rally.start('bots')
  }, count)
  await screen('race')
  const driver = await p.evaluateHandle(
    '(()=>{' + src.outputFiles[0].text + ';return Pilot.pilots})()',
  )
  await p.evaluate(make => {
    const r = rally.race,
      go = make(r.track, r.local.actual, { skill: 2 })
    rally.bot = (_, pack) => pack(go(0))
    r.countdown = 0
    let frames = 0
    while (frames++ < 1500 && !r.local.drive(0.1, () => ({}))) {}
    rally.frame(0.02)
    rally.bot = false
  }, driver)
  await driver.dispose()
  await screen('award')
  const before = await p.evaluate(() => [
    rally.profile.credits,
    rally.pack.profile.xp,
    rally.pack.profile.stats.races,
  ])
  await act('replay')
  await screen('replay')
  await seek(4.5)
  assert.equal(await seat(), 0)
  note('Choose camera, clock and focus')
  for (const dims of kinds) {
    await fit(dims)
    await seek(8.5)
    await checkInside('.rv-header button,.reel,.rv-title,.reel button')
    await shot('play-' + dims[0])
    await act('review-grid')
    await checkInside('#rv-field,.rv-search input,.rv-strategy button')
    await shot('drivers-' + dims[0])
    assert.ok((await p.locator('.rv-row').count()) <= 32)
    await act('review-grid')
  }
  await fit([390, 844])
  await act('review-grid')
  const search = p.locator('.rv-search input')
  const name = await p.evaluate(() => rally.race.players.at(-1).name)
  await search.fill(name)
  const chosen = p.locator(`[data-act="review-car:${count - 1}"]`)
  await chosen.click()
  assert.equal(await seat(), count - 1)
  for (const t of [1, 6, 9, 4]) {
    await seek(t)
    const both = await p.evaluate(() => [
      Number(document.querySelector('#review-place').textContent),
      rally.race.replay.seek(rally.race.at).cars.at(-1).place,
    ])
    assert.equal(both[0], both[1])
  }
  for (const mode of ['leader', 'action', 'battle']) {
    await act('review-grid')
    await act('review-mode:' + mode)
    const ids = []
    for (const t of [3, 8, 13, 17, 21]) {
      await seek(t)
      ids.push(await seat())
    }
    assert.ok(ids.every(k => k >= 0 && k < count))
    await seek(8)
    assert.equal(await seat(), ids[1])
    console.log(mode, ids)
  }
  await act('review-points')
  await shot('moments')
  await p.locator('[data-act^="review-point:"]').first().click()
  assert.equal(await p.evaluate(() => rally.pack.studio.strategy), 'manual')
  await act('camera')
  await act('review-shot:9')
  await seek(5)
  await shot('front')
  await act('rate')
  await act('review-rate:0.5')
  await act('photo')
  assert.equal(await p.evaluate(() => rally.race.cam), 6)
  const photo = p.waitForEvent('download')
  await act('photo-save')
  assert.ok((await readFile(await (await photo).path())).length > 12000)
  await act('photo')
  await act('clean-review')
  await shot('clean')
  await act('clean-review')
  note('Preview actual 3D, stop an export, verify restoration')
  if (wide) await fit([1280, 720])
  await act('clip')
  await p.locator('.rv-film[open]').waitFor()
  await p.waitForTimeout(320)
  await shot('export')
  if (!process.argv.includes('--quick')) {
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [1024, 768],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(130)
      await checkInside('.rv-film,.rv-film footer button:not([hidden])')
      await shot('export-' + width)
    }
    await p.setViewportSize({ width: 390, height: 844 })
  }
  await checkInside('.rv-film,.rv-film footer button:not([hidden])')
  await film('encode')
  await p.locator('.rv-film[data-view=busy]').waitFor()
  await film('abort')
  await p.locator('.rv-film[data-view=setup]').waitFor()
  const set = (k, v) => p.locator('.rv-film [name="' + k + '"]').selectOption(String(v))
  await film(wide ? 'wide' : 'story')
  await set('fps', showcase ? 30 : 24)
  await set('edge', wide ? 1280 : 854)
  await set('rate', showcase ? 1 : 0.5)
  await set('hud', wide && !showcase ? 'clean' : 'full')
  if (wide && !showcase) await p.locator('[name=sound]').uncheck()
  await set('mode', showcase ? 'action' : 'leader')
  await set('shot', showcase ? 8 : 0)
  if (showcase) await set('quality', 'high')
  if (native) await set('format', 'webm')
  await p.evaluate(showcase => {
    for (const [k, v] of [
      ['start', showcase ? 6.25 : 3],
      ['end', showcase ? 14.25 : 3.75],
    ]) {
      const input = document.querySelector('[name="' + k + '"]')
      input.value = v
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, showcase)
  await p.waitForTimeout(120)
  await shot('trim')
  note('Decode and seek the exported video')
  await film('encode')
  await p.waitForFunction(() => document.querySelector('.rv-film').dataset.view !== 'busy')
  assert.equal(
    await p.locator('.rv-film').getAttribute('data-view'),
    'ready',
    await p.locator('.rv-message').textContent(),
  )
  const info = await decode()
  console.log('Decoded', info)
  assert.equal(info.w, wide ? 1280 : 480)
  assert.equal(info.h, wide ? 720 : 854)
  assert.ok(Math.abs(info.duration - (showcase ? 8 : 1.5)) < (native ? 0.6 : 0.045))
  await shot('ready')
  const save = p.waitForEvent('download')
  await p.locator('.rv-film a').click()
  const file = await save
  const bytes = await readFile(await file.path())
  assert.ok(bytes.length > 20000)
  if (!native) {
    assert.equal(bytes.toString('ascii', 4, 8), 'ftyp')
    const head = bytes.subarray(0, bytes.indexOf('mdat'))
    assert.equal(head.includes('mp4a'), showcase || !wide)
  }
  if (shots) await writeFile(shots + '/' + (native ? 'native.webm' : 'replay.mp4'), bytes)
  assert.ok(info.lit > 100000 && info.diff > 5000)
  await film('edit')
  await film('close')
  await p.waitForFunction(() => !document.querySelector('.rv-film'))
  assert.deepEqual(
    await p.evaluate(() => [rally.race.at, rally.race.cam, rally.race.rate]),
    [600, 9, 0.5],
  )
  await act('standings')
  await screen('award')
  assert.deepEqual(
    await p.evaluate(() => [
      rally.profile.credits,
      rally.pack.profile.xp,
      rally.pack.profile.stats.races,
    ]),
    before,
  )
  assert.deepEqual(errors, [])
  console.log('Public records, dynamic places, driver cuts, camera, PNG and real video passed.')
} catch (e) {
  console.error('Failed at', phase, e.message.slice(0, 420), errors)
  if (p) await shot('failure').catch(() => {})
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
