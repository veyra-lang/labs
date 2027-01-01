// Two independent test drivers, one real local queue, no external server.
import { chromium, webkit } from 'playwright-core'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
const arg = k => process.argv.find(x => x.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from') || process.env.VEYRA_SITE, lab: true })
const errors = []
let browser, a, b
const click = (p, act) =>
  p
    .locator('[data-act="' + act + '"]:visible')
    .first()
    .tap()
async function snapshot(p, name) {
  if (shots) await p.screenshot({ path: path.join(shots, name + '.jpg'), quality: 92 })
}
async function open(name) {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  p.setDefaultTimeout(17000)
  p.on('pageerror', e => {
    errors.push(e.message)
    console.log('error', e.stack?.slice(0, 450))
  })
  p.on('console', m => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.log('console', m.text().slice(0, 480))
    }
  })
  await p.goto(server.url)
  await firstDrive(p, name === 'Orion' ? 'pebble' : 'goose')
  await p.waitForFunction(() => rally.pack.net.state.link === 'on')
  await p.evaluate(async name => {
    rally.profile.settings.quality = 0
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
    rally.pack.profile.seen.name = true
    rally.profile.name = name
    await rally.pack.net.rename(name)
  }, name)
  return p
}

const together = fn => Promise.all([a, b].map(fn))
const size = async (p, width, height, name) => {
  await p.setViewportSize({ width, height })
  await p.waitForTimeout(200)
  const over = await p.evaluate(() => {
    const root =
      document.querySelector('dialog.match-options[open]') ||
      document.querySelector('.mp-stage') ||
      document.querySelector('.match-hub')
    const visible = e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0
    return [...root.querySelectorAll('button,input')]
      .filter(visible)
      .filter(el => {
        const { left, right } = el.getBoundingClientRect()
        return left < -1 || right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2
      })
      .map(el => [el.dataset.act || el.innerText, el.scrollWidth, el.clientWidth])
  })
  assert.deepEqual(over, [], name + ' ' + width + ' overflows ' + JSON.stringify(over))
  await snapshot(p, name + '-' + width)
}
const waitScreen = (p, name) => p.waitForFunction(name => rally.screen === name, name)
const setFilters = async p => {
  await click(p, 'match-filters')
  const d = p.locator('dialog.match-options[open]')
  for (const n of [1, 2, 8]) await d.locator('[data-zone="' + n + '"]').tap()
  await d.locator('[data-tier="close"]').tap()
  await d.locator('[data-flag="fill"]').tap()
  if (p === a) {
    await size(p, 320, 568, 'filters')
    await size(p, 390, 844, 'filters')
  }
  await d.locator('[data-apply]').tap()
  await d.waitFor({ state: 'hidden' })
  const pref = await p.evaluate(() => rally.pack.searchOptions())
  assert.deepEqual(pref, { zones: 4, priority: 'close', lowPing: false, fill: false })
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple ? {} : { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }),
  })
  a = await open('Orion')
  b = await open('Juniper')
  await a.evaluate(async () => {
    const g = rally.pack.garage
    rally.profile.credits += g.price
    const got = await g.buy('barrow')
    if (!got.ok) throw Error('Local test purchase failed')
    const own = g.own
    Object.assign(own.lines, { wheels: 2, springs: 4, turbine: 1 })
    own.engines.v8 = 2
    own.modules.launch = true
    own.tires.push('mud')
    Object.assign(own.build, {
      engine: 'v8',
      stage: 2,
      springs: 4,
      wheels: 2,
      turbine: 1,
      module: 'launch',
    })
    own.flag = { shape: 'heart', ink: 'aqua', beat: 'steady' }
    g.keep()
    if (!(await g.drive('pebble'))) throw Error('Selection failed')
  })
  await b.setViewportSize({ width: 844, height: 390 })
  await together(async p => {
    await click(p, 'online')
    await p.locator('[data-act="quick-play"]').waitFor()
    assert.equal(await p.locator('[data-act="race-offline"]').count(), 0)
  })
  console.log('Connected both drivers')
  await size(a, 320, 568, 'online')
  await size(a, 390, 844, 'online')
  await size(b, 844, 390, 'online')
  await setFilters(a)
  await setFilters(b)
  await click(a, 'quick-play')
  await a.locator('.mp-search').waitFor()
  await size(a, 390, 844, 'quick-wait')
  await click(a, 'match-filters')
  await a.locator('dialog [data-apply]').tap()
  await a.waitForFunction(() => rally.pack.net.room?.match?.options.zones === 4)
  await click(b, 'quick-play')
  await together(p => p.locator('.mp-casual').waitFor())
  await snapshot(a, 'quick-grid')
  assert.deepEqual(
    await a.evaluate(() => {
      const { ranked, fill, players, track } = rally.pack.net.room
      return [!!ranked, !!fill, players.filter(Boolean).length, track >= 51 && track <= 60]
    }),
    [false, false, 2, true],
  )
  await together(p => waitScreen(p, 'race'))
  console.log('Quick Play started')
  const type = p =>
    p.evaluate(() => [!!rally.race.plan.ranked, !!rally.race.plan.quick, rally.race.players.length])
  for (const p of [a, b]) assert.deepEqual(await type(p), [false, true, 2])
  for (const p of [a, b]) {
    await click(p, 'pause')
    await click(p, 'leave')
    await waitScreen(p, 'online')
  }

  await click(a, 'find')
  await a.locator('.mp-search').waitFor()
  await a.waitForFunction(() => typeof rally.pack.net.room?.match?.ping === 'number')
  assert.match(await a.locator('[data-queue-elo]').innerText(), /1,000 Elo · Placement 0\/5/i)
  await size(a, 320, 568, 'rank-wait')
  await size(a, 768, 1024, 'rank-wait')
  await size(a, 390, 844, 'rank-wait')
  await click(a, 'warm-up')
  await a.locator('.queue-pill').waitFor()
  await snapshot(a, 'warmup')
  await click(b, 'find')
  await together(p => p.locator('.mp-setup').waitFor())
  assert.equal(await a.locator('.mp-field [data-queue-elo]').count(), 2)
  console.log('Shared setup phase')
  await size(a, 320, 568, 'setup')
  await size(a, 390, 844, 'setup')
  await size(b, 844, 390, 'setup')
  await size(b, 1180, 820, 'setup')
  await size(b, 768, 1024, 'setup')
  await click(a, 'grid-rover')
  await a.locator('dialog [data-vehicle="barrow"]').waitFor()
  await a.locator('dialog img').evaluateAll(all => Promise.all(all.map(img => img.decode())))
  await snapshot(a, 'garage')
  await a.locator('dialog [data-vehicle="barrow"]').tap()
  await a.waitForFunction(() => rally.pack.net.room?.match?.vehicle === 'barrow')
  await a.waitForFunction(() => rally.pack.net.room.match.setup.frame === 'garage')
  await snapshot(a, 'chosen')
  await click(a, 'race-chassis:rally')
  const tire = await a.evaluate(() => {
    const m = rally.pack.net.room.match
    return m.brief.loan ?? m.brief.tires.find(t => t !== m.setup.tire)
  })
  await click(a, 'race-rubber:' + tire)
  await together(p =>
    p.waitForFunction(tire => {
      const build = rally.pack.net.room?.players.find(s => s?.name === 'Orion')?.loadout?.build
      return build?.tire === tire && build.springs === 4 && build.module === 'launch'
    }, tire),
  )
  await click(a, 'elo-guide')
  await a.locator('dialog.match-options[open]').waitFor()
  await snapshot(a, 'guide')
  await a.locator('dialog [data-dismiss]').first().tap()
  await click(a, 'accept-race')
  await a.waitForFunction(() => rally.pack.net.room.players[rally.pack.net.room.me].ready)
  await snapshot(a, 'ready')
  await click(a, 'accept-race')
  await a.waitForFunction(() => !rally.pack.net.room.players[rally.pack.net.room.me].ready)
  await together(p => click(p, 'accept-race'))
  await together(p => waitScreen(p, 'race'))
  for (const p of [a, b]) {
    assert.deepEqual(await type(p), [true, false, 2])
    const run = await p.evaluate(() => ({
      cars: rally.race.players.map(s => s.loadout.kind),
      build: rally.race.players.find(s => s.name === 'Orion').loadout.build,
      laps: rally.race.laps,
      modules: rally.race.plan.modules,
      trims: rally.race.plan.trims,
      flag: rally.race.players.find(s => s.name === 'Orion').loadout.flag?.shape,
    }))
    assert.deepEqual(run.cars, ['barrow', 'goose'])
    assert.deepEqual(run.trims, ['rally', 'garage'])
    assert.equal(run.modules, true)
    assert.equal(run.flag, 'heart')
    assert.equal(run.build.engine, 'v8')
    assert.equal(run.build.wheels, 2)
    assert.equal(run.build.module, 'launch')
    assert.equal(run.build.springs, 4)
    assert.equal(run.build.tire, tire)
    assert.ok(run.laps >= 2)
  }
  assert.deepEqual(
    await a.evaluate(() => [rally.pack.garage.current, rally.pack.garage.own.build.tire]),
    ['barrow', 'road'],
  )
  await snapshot(a, 'race')
  if (process.argv.includes('--finish')) {
    // The browser reads a generated steering trace through the regular
    // input path. The local server still times and drives every tick.
    const { outputFiles } = await build({
      entryPoints: [fileURLToPath(new URL('../web/rover-pack/course/pilot.mjs', import.meta.url))],
      bundle: true,
      format: 'iife',
      globalName: 'Drive',
      write: false,
    })
    await together(async p => {
      const guide = await p.evaluateHandle(
        '(()=>{' + outputFiles[0].text + ';return Drive.guide})()',
      )
      await p.evaluate(guide => {
        const r = rally.race
        const input = rally.pack.input
        const paint = rally.pack.paint
        let due = 0
        rally.pack.paint = (...args) => {
          const time = performance.now()
          if (time >= due || r.results) {
            due = time + 350
            return paint(...args)
          }
        }
        rally.pack.input = (run, normal) => {
          if (run !== r) return input(run, normal)
          const car = run.race.cars[run.me],
            track = run.track
          const s = car.s + 1.5 + Math.max(0, car.speed) * 0.4
          const d = track.shapes ? guide(track, s, guide(track, s + 7)) : 0
          const aim = track.sample(s, d)
          const theta = Math.atan2(aim.x - car.x, car.z - aim.z) - car.yaw
          const want = Math.atan2(Math.sin(theta), Math.cos(theta))
          return input(run, {
            steer: Math.max(-1, Math.min(1, want * 2.2)),
            throttle: car.speed > 7 && Math.abs(want) > 0.3 ? 0.3 : 1,
            brake: 0,
            recover: car.stuck > 1.2 || !!car.tipped,
          })
        }
      }, guide)
    })
    console.log('Completing live race at normal speed')
    await together(p => p.locator('#rating .mp-why').waitFor({ timeout: 380000 }))
    const values = await together(p => p.evaluate(() => rally.race.rating))
    assert.deepEqual(
      values.map(v => v.after).sort((a, b) => a - b),
      [972, 1028],
    )
    assert.ok(values.every(v => v.elo.opponents === 1 && v.elo.active === 1))
    await snapshot(a, 'results')
    await click(a, 'elo-guide')
    await a.locator('dialog.match-options[open]').waitFor()
    await snapshot(a, 'explanation')
    await a.locator('dialog [data-dismiss]').first().tap()
    await together(p => click(p, 'rematch'))
    await together(p => p.locator('.mp-setup').waitFor())
    await snapshot(a, 'rematch')
    console.log(
      'Earned Elo and rejoined',
      values.map(v => v.after),
    )
  }
  assert.deepEqual(errors, [])
  console.log('Passed filtered Quick Play, Ranked, two-player tuning, readiness, warmup')
} catch (e) {
  for (const [p, n] of [
    [a, 'a'],
    [b, 'b'],
  ])
    if (p && !p.isClosed()) {
      await snapshot(p, 'failed-' + n).catch(() => {})
      console.log(
        n,
        await p
          .evaluate(() => [rally.screen, document.body.innerText.trim().slice(0, 220)])
          .catch(() => null),
      )
    }
  throw e
} finally {
  await browser?.close()
  await server.close()
}
