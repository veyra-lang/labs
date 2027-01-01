// node tools/rover-melt-test.mjs [--grids] [--from=site --shots=out] [--webkit]
// Both roads in one process, same steering law and seed. For old runs use
// a synthetic verified public playback only, never a real driver's account.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { game, lap } from '../tests/rover-online-kit.mjs'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { soloRivals } from '../web/rover-pack/bot-field.mjs'
import { daily, DAY } from '../web/rover-pack/calendar.mjs'
import { MELT, archivedMelt, circuit } from '../web/rover-pack/course/index.mjs'
import { weather } from '../web/rover-pack/rules.mjs'
import { HZ, pack, putDrive, unpack } from '../web/rover-pack/wire.mjs'

const flag = k => process.argv.find(a => a.startsWith('--' + k + '='))?.slice(k.length + 3)
const old = archivedMelt()
const road = circuit(MELT)
const grids = process.argv.includes('--grids')
const round = n => Number(n.toFixed(5))

function profile(track, fraction) {
  let low = Infinity,
    high = -Infinity,
    grade = 0,
    bank = 0
  for (let m = 0; m < track.length; m += 0.05) {
    const p = track.sample(m, track.sample(m).width * fraction)
    low = Math.min(low, p.y)
    high = Math.max(high, p.y)
    grade = Math.max(grade, Math.abs(p.grade))
    bank = Math.max(bank, Math.abs(p.bank))
  }
  return { fraction, relief: round(high - low), grade: round(grade), bank: round(bank) }
}

function drive(track, aim, count = 1) {
  const own = loadout({ kind: 'courier' })
  const solo = count === 1
  const k = trial({
    track: MELT,
    legacyMelt: !!track.legacyMelt,
    legacyCoins: !!track.legacyMelt,
    loadout: own,
    laps: solo ? 1 : 2,
    mode: solo ? 'trial' : 'bots',
    skill: 1,
    seed: 5917,
  })
  if (!solo) {
    k.weatherSeed = 441013
    k.players.push(...soloRivals(count - 1, k.skill, k.seed, own, track, weather(track, k)))
  }
  const race = game.race(k)
  const controls = Array(count).fill(null)
  const car = race.cars[0]
  let low = Infinity,
    high = -Infinity,
    maxLift = 0,
    until = 0,
    air = 0,
    peak = 0,
    recoveries = 0
  const lateral = []
  const velocities = []
  const start = car.place
  while (!race.over && race.tick < 200 * HZ) {
    if (!car.finished) {
      const ahead = 1.5 + Math.max(0, car.speed) * 0.4
      const target = track.sample(car.s + ahead, aim)
      const angle = Math.atan2(target.x - car.x, car.z - target.z) - car.yaw
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
      const recover = car.stuck > 1.2 || !!car.tipped
      if (recover) recoveries++
      controls[0] = unpack(
        pack({
          steer: Math.max(-1, Math.min(1, 2.2 * turn)),
          throttle: car.speed > 7 && Math.abs(turn) > 0.3 ? 0.3 : 1,
          brake: 0,
          recover,
        }),
      )
    } else controls[0] = null
    race.step(controls)
    race.harm?.events()
    race.harm?.struck()
    if (!car.finished && car.progress > 1) {
      low = Math.min(low, car.y)
      high = Math.max(high, car.y)
      const gap = car.y - track.sample(car.s, car.d).y
      maxLift = Math.max(maxLift, gap)
      until = gap > 0.075 ? until + 1 : 0
      if (until) air++
      peak = Math.max(peak, until)
      velocities.push(Math.abs(car.vy))
      lateral.push(car.d)
    }
    if (race.cars.every(c => c.finished)) break
  }
  const times = race.cars.filter(c => c.finished).map(c => c.finished)
  assert.ok(car.finished)
  if (!track.legacyMelt) assert.equal(times.length, count)
  const p = (a, f) => round(a.sort((x, y) => x - y)[Math.floor(a.length * f)])
  return {
    count,
    aim,
    medianOffset: p(lateral, 0.5),
    start,
    finish: car.place,
    seconds: round(car.finished),
    finished: times.length,
    last: round(Math.max(...times)),
    relief: round(high - low),
    maxLift: round(maxLift),
    p95Vertical: p(velocities, 0.95),
    airSeconds: round(air / HZ),
    longestAir: round(peak / HZ),
    recoverTicks: recoveries,
  }
}

for (const track of [old, road]) {
  console.log(
    JSON.stringify({
      archive: !!track.legacyMelt,
      length: track.length,
      surface: [-0.95, -0.5, 0, 0.5, 0.95].map(f => profile(track, f)),
      laps: [-1, 0, 1].map(x => drive(track, x)),
      grids:
        grids && (!track.legacyMelt || !process.argv.includes('--current'))
          ? [30, 201].map(n => drive(track, 0, n))
          : [],
    }),
  )
}
if (flag('from')) await photos(flag('from'), flag('shots'))

async function photos(site, shots) {
  if (shots) await mkdir(shots, { recursive: true })
  const { preview } = await import('./rover-preview.mjs')
  const { firstDrive } = await import('./rover-start.mjs')
  const { chromium, webkit } = await import('playwright-core')
  const web = process.argv.includes('--webkit')
  const server = await preview({ site, lab: true })
  let browser
  try {
    const records = server.records
    const errors = []
    browser = await (web ? webkit : chromium).launch({
      headless: true,
      ...(!web && process.platform === 'darwin'
        ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
        : {}),
    })
    const p = await browser.newPage({
      viewport: { width: 960, height: 540 },
      hasTouch: true,
      isMobile: true,
    })
    p.on('pageerror', e => errors.push(e.message.slice(0, 160)))
    p.on('console', m => {
      if (m.type() === 'error' && /WebGL|shader|program error/i.test(m.text()))
        errors.push(m.text().slice(0, 160))
    })
    p.setDefaultTimeout(24000)
    await p.addInitScript(
      n => {
        window.roverNow = n
      },
      20819 * DAY + DAY / 2,
    )
    await p.goto(server.url)
    await firstDrive(p)
    await p.waitForFunction(() => window.rally?.pack.net.state.features.boards)
    await p.evaluate(async () => {
      rally.hold = true
      await rally.pack.fuel()
      rally.profile.settings.quality = 1
      rally.profile.settings.muted = true
      rally.profile.settings.reduced = true
    })
    const capture = async name => {
      if (!shots) return
      await p.screenshot({ path: shots + '/' + name + '.jpg', quality: 93 })
    }
    const track = MELT
    for (const historic of [true, false]) {
      const player = records.create(
        Buffer.alloc(32, historic ? 101 : 102),
        historic ? 'Snow 1' : 'Snow 2',
        2,
      )
      const scene = historic ? 'before' : 'after'
      const kit = loadout({ kind: 'courier', skin: 2 })
      const laps = lap({ track, day: historic ? 20819 : undefined, loadout: kit })
      const record = records.record({
        ...laps,
        player: player.id,
        kind: 'lap',
        inputs: putDrive(laps.inputs),
      })
      if (historic)
        records.db.prepare('UPDATE runs SET print=? WHERE id=?').run('6352b3c7586aa724', record.run)
      await p.evaluate(track => rally.go('track:' + track), track)
      const item = p.locator('#board [data-act="watch-lap:' + record.run + '"]')
      await item.waitFor()
      await item.first().click()
      await p.waitForFunction(() => rally.screen === 'replay')
      const snapshot = await p.evaluate(() => {
        const r = rally.race
        return [r.track.id, !!r.track.legacyMelt, r.track.rev, r.to / 120]
      })
      assert.deepEqual(snapshot, [track, historic, historic ? old.rev : road.rev, laps.time])
      for (const target of [5, 12, 24, 61, 86, 124, 137, 154, 166, 201, 215, 232, 245, 275]) {
        const actual = await p.evaluate(target => {
          const r = rally.race
          let low = 0,
            high = r.to
          for (let i = 0; i < 16; i++) {
            const at = (low + high) / 2
            if (r.replay.seek(at).cars[0].progress < target) low = at
            else high = at
          }
          rally.seek(high)
          return r.replay.seek(high).cars[0].progress
        }, target)
        assert.ok(Math.abs(actual - target) < 0.05)
        await p.waitForTimeout(130)
        await capture(scene + '-' + target)
      }
      await p.locator('[data-act=standings]:visible').first().click()
      await p.waitForFunction(() => rally.screen === 'circuit')
    }
    const event = daily(20819, game.list.length)
    const today = await p.evaluate(() => {
      const plan = rally.pack.plans.daily()
      return [plan.track, plan.laps, plan.road?.rev, plan.road?.legacyMelt]
    })
    assert.deepEqual(today, [event.track, event.laps, old.rev, true])
    assert.deepEqual(errors, [])
    console.log('verified replay, old challenge and resurfaced lap passed')
  } finally {
    await browser?.close()
    await server.close()
  }
}
