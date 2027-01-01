// node tools/rover-surface-test.mjs --from=site [--shots=folder] [--webkit]
// Verify several materials in a local, authenticated public record and
// the driver's 3D stage. The browser never receives the recorded controls.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { game } from '../tests/rover-online-kit.mjs'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { pilots } from '../web/rover-pack/course/pilot.mjs'
import { HZ, pack, unpack, putDrive } from '../web/rover-pack/wire.mjs'

const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const shots = arg('shots')
const apple = process.argv.includes('--webkit')
const checks = [
  [0, 0],
  [11, 3],
  [20, 4],
  [35, 5],
  [42, 7],
]
const own = loadout({ kind: 'courier', skin: 2, build: { turbine: 2, tank: 1 } })
const fixture = (records, track, material) => {
  const player = records.create(Buffer.alloc(32, 108 + track), 'Pilot', 2)
  const desc = trial({ track, loadout: own })
  const sim = game.race(desc)
  const drive = pilots(game.track(desc), sim, { skill: 2 })
  const words = []
  const car = sim.cars[0]
  let best = -1,
    point = null,
    run = 0
  while (!car.finished && sim.tick < 240 * HZ) {
    const word = pack(drive(0))
    words.push(word)
    sim.step([unpack(word)])
    const wheels = car.wheels.filter(w => w.surface === material && w.load >= 0.04)
    run = wheels.length >= 4 ? run + 1 : 0
    const mean = key => car.wheels.reduce((n, w) => n + (w[key] || 0), 0) / car.wheels.length
    if (run < 100 || sim.tick % 12 || car.speed < 3) continue
    const score =
      car.speed +
      Math.min(1.3, run / 120) * 3 +
      mean('mud') * 3 +
      mean('snow') * 3 -
      Math.abs(car.yawRate) * (material === 0 ? 14 : 1)
    if (score > best) {
      best = score
      point = { tick: sim.tick, material, mud: mean('mud'), snow: mean('snow'), wet: mean('wet') }
    }
  }
  assert.ok(point && car.finished, 'No sustained wheel contact on ' + track)
  const id = records.record({
    player: player.id,
    kind: 'lap',
    track,
    laps: 1,
    loadout: own,
    inputs: putDrive(Uint32Array.from(words)),
    time: car.finished,
  }).run
  return { ...point, id, track }
}
const server = await preview({ site: arg('from'), lab: true })
let browser, p
const errors = []
const screen = s => p.waitForFunction(s => rally.screen === s, s)
const act = k =>
  p
    .locator('[data-act="' + k + '"]:visible')
    .first()
    .click()
const shot = n => shots && p.screenshot({ path: shots + '/' + n + '.jpg', quality: 92 })
try {
  if (shots) await mkdir(shots, { recursive: true })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  p = await browser.newPage({
    viewport: { width: 960, height: 540 },
    isMobile: true,
    hasTouch: true,
  })
  p.on('pageerror', e => errors.push(e.message.slice(0, 160)))
  p.on('console', m => {
    if (m.type() === 'error' && /shader|webgl|program error/i.test(m.text()))
      errors.push(m.text().slice(0, 160))
  })
  p.setDefaultTimeout(25000)
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => window.rally?.pack.net.state.features.boards)
  await p.evaluate(async () => {
    rally.hold = true
    await rally.pack.fuel()
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 1
    rally.profile.settings.reduced = true
  })
  for (const pair of checks) {
    const at = fixture(server.records, ...pair)
    await p.evaluate(track => rally.go('track:' + track), at.track)
    await act('watch-lap:' + at.id)
    await screen('replay')
    await act('camera')
    await act('review-shot:0')
    const read = async t =>
      p.evaluate(t => {
        rally.seek(t)
        const q = rally.pack.ground
        const c = rally.race.replay.seek(t).cars[0]
        const average = key => c.wheels.reduce((n, w) => n + (w[key] || 0), 0) / c.wheels.length
        const data = q.spray?.mesh.geometry.attributes.born.array
        let hash = 0
        if (data)
          for (let i = 0; i < data.length; i += 4)
            hash = (Math.imul(hash, 31) + Math.round(data[i] * 500)) | 0
        return {
          particles: q.spray?.count,
          hash,
          strokes: q.maps.log.count,
          seen: q.maps.log.seen,
          mud: average('mud'),
          wet: average('wet'),
          snow: average('snow'),
        }
      }, t)
    const first = await read(at.tick)
    await shot('surface-' + at.material)
    await read(Math.max(0, at.tick - 200))
    const start = await read(0)
    const again = await read(at.tick)
    const packet = await p.evaluate(async id => {
      const g = await rally.pack.net.ghost(id)
      return [g.view.contact?.length ?? 0, g.time]
    }, at.id)
    console.log(JSON.stringify({ at, first, again, start, packet }))
    if (!process.argv.includes('--baseline')) {
      assert.ok(packet[0] > 0 && packet[0] <= 43212, 'contact packet')
      assert.equal(first.hash, again.hash)
      assert.equal(first.particles, again.particles)
      assert.equal(start.particles, 0)
      assert.equal(start.strokes, 0)
      assert.ok(first.seen <= at.tick && first.strokes > 0)
      if (at.material)
        assert.ok(first.particles > 3, 'Missing particles on material ' + at.material)
      else assert.ok(first.particles < 12, 'The dry straight has a false dust cloud')
      for (const key of ['mud', 'snow', 'wet'])
        assert.ok(Math.abs(first[key] - at[key]) < 0.04, key)
    }
    if (at.material === 4 && !apple && !process.argv.includes('--baseline')) {
      await act('clip')
      const field = k => p.locator('.rv-film [name="' + k + '"]')
      const film = k =>
        p
          .locator('[data-film="' + k + '"]:visible')
          .first()
          .click()
      await p.locator('.rv-film[open]').waitFor()
      await film('wide')
      await field('shot').selectOption('0')
      await field('hud').selectOption('clean')
      await field('rate').selectOption('0.5')
      await field('edge').selectOption('854')
      await field('fps').selectOption('24')
      await field('sound').uncheck()
      await p.evaluate(point => {
        for (const [name, v] of [
          ['start', point - 0.4],
          ['end', point + 0.25],
        ]) {
          const f = document.querySelector('[name="' + name + '"]')
          f.value = v
          f.dispatchEvent(new Event('change', { bubbles: true }))
        }
        const s = rally.pack.ground.spray
        const original = s.review.bind(s)
        window.hits = []
        s.review = frame => {
          original(frame)
          window.hits.push([frame.at, s.count])
        }
      }, at.tick / HZ)
      await film('encode')
      await p.waitForFunction(() => document.querySelector('.rv-film').dataset.view === 'ready')
      await p.waitForFunction(() => document.querySelector('.rv-film video').readyState >= 2)
      const result = await p.evaluate(async () => {
        const v = document.querySelector('.rv-film video')
        await new Promise((ok, no) => {
          const timer = setTimeout(() => no(Error('Clip timeout')), 5000)
          v.onseeked = () => {
            clearTimeout(timer)
            ok()
          }
          v.currentTime = 0.76
        })
        return {
          hits: window.hits.slice(-32).filter(r => r[1] > 100).length,
          time: v.duration,
          w: v.videoWidth,
          h: v.videoHeight,
        }
      })
      assert.ok(result.hits > 17 && result.w === 854 && result.h === 480 && result.time > 1.1)
      console.log('Decoded muddy slow-motion clip', result)
      await shot('clip')
      if (shots) {
        const download = p.waitForEvent('download')
        await p.locator('.rv-film a').click()
        const media = await download
        await media.saveAs(shots + '/mud.' + media.suggestedFilename().split('.').pop())
      }
      await film('edit')
      await film('close')
    }
    await act('standings')
    await screen('circuit')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
