// node tools/rover-standings-test.mjs --from=site [--webkit]
// Disposable lab profiles only. Seed via the local store, then read, navigate,
// follow and race through the actual browser client and WebSocket connection.
import { mkdir } from 'node:fs/promises'
import { firstDrive } from './rover-start.mjs'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { game, lap } from '../tests/rover-online-kit.mjs'
import { daily, dayKit, today } from '../web/rover-pack/calendar.mjs'
import { loadout } from '../web/rover-pack/arena.mjs'
import { putDrive } from '../web/rover-pack/wire.mjs'

const site = process.argv.find(s => s.startsWith('--from='))?.slice(7)
const apple = process.argv.includes('--webkit')
const key = n => String(n + 1).padStart(40, 'p')
function seed(s) {
  const all = Array.from({ length: 48 }, (_, i) =>
    s.create(hashOf(key(i)), i === 0 ? 'Nova' : 'Pilot ' + i, i % 8),
  )
  for (let race = 0; race < 7; race++)
    s.finished({
      track: race,
      ranked: true,
      whole: false,
      rows: all.map((p, i) => ({ player: p.id, place: i + 1, time: 32 + i, rover: 'pebble' })),
    })
  const first = all[0],
    mine = all[39]
  s.setAvatar(first.id, 52)
  s.follow(mine.id, first.id, true)
  s.follow(all[3].id, mine.id, true)
  const d = daily(today(), game.list.length)
  const kit = loadout(dayKit(d, { kind: 'pebble', skin: 2 }, game.track(d)))
  const run = lap({ ...d, mode: 'daily', loadout: kit, seconds: 350 })
  s.record({
    player: first.id,
    kind: 'daily',
    track: d.day,
    real: d.track,
    laps: d.laps,
    mode: 'daily',
    rule: d.rule,
    sky: d.sky,
    time: run.time,
    loadout: kit,
    inputs: putDrive(run.inputs),
  })
  const trial = lap({ track: 0 })
  s.record({
    player: first.id,
    track: 0,
    laps: 1,
    kind: 'lap',
    time: trial.time,
    loadout: trial.loadout,
    inputs: putDrive(trial.inputs),
  })
  return all[7].tag
}

const server = await preview({ site, lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  const errors = []
  p.on('pageerror', err => errors.push(err.message))
  p.setDefaultTimeout(15000)
  const tap = async action =>
    p
      .locator('[data-act="' + action + '"]:visible')
      .first()
      .tap()
  const ready = () =>
    p.waitForFunction(() => window.rally?.screen === 'home' && rally.pack.net.state.features.tables)
  const tab = async id => {
    await tap('table:' + id)
    await p.waitForFunction(
      selected =>
        document.querySelector('.rankings')?.dataset.tab === selected &&
        document.querySelector('#table:not([aria-busy]) .rk-stage'),
      id,
    )
  }
  async function layouts() {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [568, 320],
      [844, 390],
      [768, 1024],
      [1024, 768],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height })
      await p.evaluate(() => document.fonts.ready)
      const failures = await p.evaluate(() => {
        const out = []
        for (const node of document.querySelectorAll(
          '.rankings :is(button,select,input), .rk-podium,.rk-tools,.rk-headings,.rk-own',
        )) {
          const r = node.getBoundingClientRect()
          if (!r.width || r.bottom < 0 || r.top > innerHeight) continue
          if (
            r.x < -0.5 ||
            r.right > innerWidth + 0.5 ||
            (node.matches('button,select,input') && (r.width < 43.8 || r.height < 43.8)) ||
            node.scrollWidth > node.clientWidth + 3
          )
            out.push(node.className)
        }
        const hero = document.querySelector('.rk-podium')?.getBoundingClientRect()
        const sheet = document.querySelector('.rk-sheet')?.getBoundingClientRect()
        if (hero && sheet && hero.bottom > sheet.top + 1 && hero.right > sheet.left + 1)
          out.push('leader overlap')
        return out
      })
      assert.deepEqual(failures, [], width + ' × ' + height)
    }
    await p.setViewportSize({ width: 390, height: 844 })
  }
  await p.goto(server.url)
  await firstDrive(p)
  await ready()
  await tap('tables')
  await p.waitForSelector('.rk-vacant')
  await p.context().setOffline(true)
  await p.waitForFunction(() =>
    document.querySelector('.rk-info')?.innerText.toLowerCase().includes('offline'),
  )
  await p.context().setOffline(false)
  await p.waitForSelector('.rk-vacant')
  const other = seed(server.records)
  await p.addInitScript(value => localStorage.setItem('rover-rally-key', value), key(39))
  await p.reload()
  await ready()
  await p.evaluate(() => {
    rally.pack.profile.seen.name = true
  })
  await p.locator('.home-day .record-time').waitFor({ state: 'attached' })
  assert.equal(await p.locator('[data-home-rank]').textContent(), '#40')
  assert.equal(await p.locator('.home-rank').getAttribute('title'), null)
  const navStyle = async a => {
    const e = p.locator('.grid-start [data-act="' + a + '"]')
    await e.hover()
    return await e.evaluate(n => [
      getComputedStyle(n).background,
      getComputedStyle(n).color,
      getComputedStyle(n, '::after').content,
    ])
  }
  assert.deepEqual(await navStyle('tables'), await navStyle('settings'))
  assert.match(await p.locator('.home-rank').getAttribute('aria-label'), /your world rank #40/)
  const shots = process.argv.find(s => s.startsWith('--shots='))?.slice(8)
  if (shots) await mkdir(shots, { recursive: true })
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
    [1440, 900],
    [1728, 1007],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => document.fonts.ready)
    const badge = p.locator('.home-rank')
    assert.ok(
      await badge.evaluate(node => {
        const b = node.getBoundingClientRect(),
          icon = node.querySelector('.home-cup').getBoundingClientRect()
        return (
          icon.left >= b.left &&
          icon.right <= b.right &&
          icon.top >= b.top - 1 &&
          b.bottom <= innerHeight + 1
        )
      }),
      'rank does not fit at ' + width,
    )
    if (shots)
      await p
        .locator('.grid-start > div')
        .screenshot({ path: `${shots}/standing-${width}.jpg`, quality: 96 })
    for (const name of ['darl', 'LongRacerName999']) {
      const ok = await p.locator('.home-day').evaluate((home, name) => {
        const field = home.querySelector('[data-day-leader]')
        const who = field.querySelector('.record-driver')
        const time = field.querySelector('.record-time')
        who.textContent = name
        time.textContent = '1:11.648'
        const a = who.getBoundingClientRect(),
          b = time.getBoundingClientRect(),
          c = field.getBoundingClientRect()
        if (!c.width) return innerHeight <= 400
        return (
          a.width > 0 &&
          a.bottom + 1 <= b.top &&
          time.scrollWidth <= time.clientWidth + 1 &&
          b.right <= c.right + 1 &&
          b.bottom <= c.bottom + 1 &&
          a.left >= c.left
        )
      }, name)
      if (shots && (await p.locator('.home-day').isVisible()))
        await p
          .locator('.home-day')
          .screenshot({ path: `${shots}/daily-${width}-${name}.jpg`, quality: 96 })
      assert.ok(ok, `Daily record clipped or overlapping at ${width} for ${name}`)
    }
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await tap('tables')
  await p.waitForSelector('.rk-champion .avatar')
  assert.ok((await p.locator('.rk-self').innerText()).includes('#40'))
  await layouts()
  await p.setViewportSize({ width: 1440, height: 900 })
  const cup = p.locator('.rk-podium .rk-hero-rank')
  await cup.waitFor()
  const champion = p.locator('.rk-champion')
  const pos = await champion.boundingBox()
  const beforeCup = await cup.boundingBox()
  await p.mouse.move(pos.x + pos.width / 2, pos.y + pos.height / 2)
  await p.mouse.down()
  await p.waitForTimeout(160)
  const pressedCup = await cup.boundingBox()
  assert.ok(
    Math.abs(beforeCup.y - pressedCup.y) < 0.5 && Math.abs(beforeCup.x - pressedCup.x) < 0.5,
    'trophy moved while pressing',
  )
  assert.equal(await champion.evaluate(n => getComputedStyle(n).outlineWidth), '0px')
  assert.equal(await p.locator('.rk-results .rk-gap').count(), 0)
  await p.mouse.up()
  await p.setViewportSize({ width: 390, height: 844 })
  await p.waitForSelector('.card-box .driver-file')
  await tap('pilot-tab:times')
  await tap('record-lap:0')
  await p.waitForFunction(
    () =>
      rally.screen === 'circuit' &&
      document.querySelector('.ghost-pick b')?.textContent.includes('Nova'),
  )
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1024, 768],
    [1728, 1007],
  ]) {
    await p.setViewportSize({ width, height })
    await p.locator('.lap-top button b').waitFor()
    const visible = await p.locator('.lap-top button').evaluate(node => {
      const time = node.querySelector('b')
      time.textContent = '15.657'
      const box = node.getBoundingClientRect()
      const value = time.getBoundingClientRect()
      const style = getComputedStyle(time)
      return (
        value.right <= box.right + 0.5 &&
        value.left >= box.left &&
        parseFloat(style.paddingRight) >= 0.14 * parseFloat(style.fontSize) &&
        time.scrollWidth <= time.clientWidth + 1
      )
    })
    if (shots)
      await p.locator('.lap-top').screenshot({ path: `${shots}/record-${width}.jpg`, quality: 96 })
    assert.ok(visible, 'Room for the last italic digit at ' + width)
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await tap('wallet')
  await p.locator('.wallet-sheet [data-earn]').tap()
  await p.waitForFunction(() => rally.screen === 'race' && rally.race.chase?.line?.length > 0)
  assert.equal(await p.evaluate(() => rally.race.chase?.name), 'Nova')
  await tap('pause')
  await tap('leave')
  await p.waitForFunction(() => rally.screen === 'circuit')
  await tap('circuits')
  await tap('home')
  await tap('tables')
  await p.waitForSelector('.rk-champion .avatar')
  await tap('table-near:near')
  await p.waitForSelector('.rk-list .is-me[data-rank="40"]')
  await tap('table-near:all')
  await p.waitForSelector('.rk-list [data-rank="2"]')
  await tap('table-page:20')
  await p.waitForSelector('.rk-list [data-rank="21"]')
  await tab('circuits')
  assert.equal(await p.locator('.rk-record').count(), game.list.length)
  await p.waitForSelector('.rk-record .rk-holder .avatar')
  await layouts()
  await p.locator('#rank-region').selectOption('7')
  assert.equal(await p.locator('.rk-record').count(), 10)
  await tap('table-span:week')
  await p.waitForSelector('[data-act="table-span:week"][aria-pressed=true]')
  await tab('friends')
  await layouts()
  await p.locator('#friend-tag').fill('XX')
  await tap('friend-add')
  assert.ok((await p.locator('[data-friend-message]').textContent()).length > 0)
  await p.locator('#friend-tag').fill('#' + other)
  await tap('friend-add')
  await p.waitForSelector('.rk-friends [data-act="card:' + other + '"]')
  await tab('today')
  await layouts()
  await tap('table-chase:1')
  await p.waitForFunction(
    () =>
      rally.screen === 'circuit' &&
      document.querySelector('.ghost-pick b')?.textContent?.includes('Nova'),
  )
  await tap('start')
  await p.waitForFunction(() => rally.screen === 'race' && rally.race.chase?.line?.length > 0)
  assert.equal(await p.evaluate(() => rally.race.chase?.name), 'Nova')
  assert.deepEqual(errors, [])
  console.log(
    'Rankings on seven layouts, offline recovery, profile, pagination, regions, friends and daily ghost passed.',
  )
} finally {
  await browser?.close()
  await server.close()
}
