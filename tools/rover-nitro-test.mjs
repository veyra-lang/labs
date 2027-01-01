// node tools/rover-nitro-test.mjs --from=site [--shots=directory] [--webkit]
// A verified synthetic record, the live field and a real decoded clip.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright-core'
import { build } from 'esbuild'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { game } from '../tests/rover-online-kit.mjs'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { pilots } from '../web/rover-pack/course/pilot.mjs'
import { HZ, pack, unpack, putDrive } from '../web/rover-pack/wire.mjs'

const option = k => process.argv.find(s => s.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const shots = option('shots')
const count = Number(option('field') ?? 21)
const publicOnly = process.argv.includes('--public')
const quick = process.argv.includes('--quick')
const track = 0
const own = loadout({ kind: 'courier', skin: 2, build: { turbine: 3, tank: 2 } })
function record(db) {
  const player = db.create(Buffer.alloc(32, 84), 'Pilot', 2)
  const desc = trial({ track, loadout: own })
  const sim = game.race(desc)
  const drive = pilots(game.track(desc), sim, { skill: 2 })
  const active = [false],
    words = []
  while (!sim.cars[0].finished && sim.tick < HZ * 150) {
    const input = drive(0)
    input.turbo = sim.tick >= 170 && sim.tick < 239
    const word = pack(input)
    words.push(word)
    sim.step([unpack(word)])
    active.push(sim.burning(0))
  }
  assert.ok(sim.cars[0].finished)
  const row = db.record({
    player: player.id,
    track,
    kind: 'lap',
    laps: 1,
    loadout: own,
    inputs: putDrive(Uint32Array.from(words)),
    time: sim.cars[0].finished,
  })
  return { id: row.run, active }
}
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: option('from'), lab: true })
let browser, p
const errors = []
async function shot(name) {
  if (shots) await p.screenshot({ path: shots + '/' + name + '.jpg', quality: 93 })
}
const act = k =>
  p
    .locator('[data-act="' + k + '"]:visible')
    .first()
    .click()
const film = k =>
  p
    .locator('[data-film="' + k + '"]:visible')
    .first()
    .click()
const screen = s => p.waitForFunction(k => rally.screen === k, s)
const seek = t =>
  p.evaluate(t => {
    rally.seek(t)
    const r = rally.race,
      i = rally.pack.studio.driver
    const badge = document.querySelector('[data-nitro]')
    const kit = rally.pack.smash?.view?.rovers?.[i]?.model?.kit
    const flag = badge?.getBoundingClientRect()
    return {
      active: !!badge && !badge.hidden,
      focus: i,
      engine: rally.pack.parts.turbine(i)?.burn,
      fire: kit?.fire.mesh.visible,
      fits:
        !!flag &&
        flag.top >= 0 &&
        flag.bottom <= innerHeight &&
        flag.left >= 0 &&
        flag.right <= innerWidth,
    }
  }, t)

async function video() {
  await act('clip')
  await p.locator('.rv-film[open]').waitFor()
  const select = (k, v) => p.locator('.rv-film [name="' + k + '"]').selectOption(String(v))
  await film('story')
  await select('fps', 24)
  await select('edge', 854)
  await select('hud', 'driver')
  await select('rate', 1)
  await select('shot', 0)
  await p.locator('[name=sound]').uncheck()
  await p.evaluate(() => {
    for (const [k, v] of [
      ['start', 1.12],
      ['end', 2.24],
    ]) {
      const input = document.querySelector('[name="' + k + '"]')
      input.value = v
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  await film('encode')
  await p.waitForFunction(() => document.querySelector('.rv-film').dataset.view !== 'busy')
  assert.equal(
    await p.locator('.rv-film').getAttribute('data-view'),
    'ready',
    await p.locator('.rv-message').textContent(),
  )
  await p.waitForFunction(() => document.querySelector('.rv-film video')?.readyState >= 2)
  const proof = await p.locator('.rv-film video').evaluate(async v => {
    const w = v.videoWidth,
      h = v.videoHeight
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const q = Math.min(w / 540, h / 455)
    const read = async time => {
      await new Promise((ok, no) => {
        const timer = setTimeout(() => no(Error('No decoded frame')), 4300)
        v.onseeked = () => {
          clearTimeout(timer)
          ok()
        }
        v.currentTime = time
      })
      ctx.drawImage(v, 0, 0)
      const d = ctx.getImageData(w - 168 * q, h - 102 * q, 138 * q, 26 * q).data
      let cyan = 0
      for (let i = 0; i < d.length; i += 4)
        if (d[i] < 158 && d[i + 1] > 183 && d[i + 2] > 207) cyan++
      return cyan
    }
    return {
      w,
      h,
      duration: v.duration,
      off: await read(0.12),
      on: await read(0.61),
      end: await read(1.04),
    }
  })
  console.log('Decoded switch', proof)
  assert.ok(proof.on > 1200 && proof.off < proof.on / 3 && proof.end < proof.on / 3)
  if (shots) {
    const save = p.waitForEvent('download')
    await p.locator('.rv-film a').click()
    const file = await save
    await writeFile(
      shots + '/nitro.' + file.suggestedFilename().split('.').pop(),
      await readFile(await file.path()),
    )
  }
  await film('edit')
  await film('close')
}
try {
  const author = record(server.records)
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  p = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    acceptDownloads: true,
  })
  p.setDefaultTimeout(40000)
  p.on('pageerror', e => errors.push(e.message.slice(0, 150)))
  p.on('console', m => {
    if (m.type() === 'error' && /WebGL|shader|program error/i.test(m.text()))
      errors.push(m.text().slice(0, 160))
  })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => window.rally?.pack.net.state.features.boards)
  await p.evaluate(async () => {
    rally.hold = true
    await rally.pack.fuel()
    rally.profile.settings.quality = 1
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
    rally.go('track:0')
  })
  await act('watch-lap:' + author.id)
  await screen('replay')
  for (const t of [170, 171, 210, 239.8, 240, 205.3, 168, 205]) {
    const frame = await seek(t)
    console.log('Public', t, frame)
    if ([170, 171, 210, 240].includes(t)) await shot('public-' + t)
    assert.equal(frame.active, author.active[Math.floor(t)])
    assert.ok(frame.fits)
    if (frame.fire !== undefined) assert.equal(frame.fire, frame.active)
  }
  await act('rate')
  await act('review-rate:0.5')
  await act('toggle-play')
  await p.evaluate(() => rally.frame(0.05))
  assert.equal(await p.evaluate(() => rally.race.at), 208)
  await act('toggle-play')
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [1024, 768],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(105)
    assert.ok((await seek(206)).fits)
    await shot('active-' + width)
  }
  if (!quick) await video()
  await act('standings')
  await screen('circuit')
  if (!publicOnly) {
    const road = Number(option('road') ?? 0)
    const src = await build({
      entryPoints: [fileURLToPath(new URL('../web/rover-pack/course/pilot.mjs', import.meta.url))],
      bundle: true,
      format: 'iife',
      globalName: 'Driver',
      write: false,
    })
    const make = await p.evaluateHandle(
      '(()=>{' + src.outputFiles[0].text + ';return Driver.pilots})()',
    )
    await p.evaluate(
      async ([count, road]) => {
        rally.go('home')
        const q = rally.pack
        rally.profile.kit.build.turbine = 2
        q.plans.bots = () => ({
          mode: 'bots',
          track: road,
          count,
          seed: 5917,
          laps: 1,
          rule: 'endless',
          sky: null,
          weatherSeed: 441013,
          skill: 2,
          turbo: true,
          items: { cells: true, nuts: true },
        })
        await rally.start('bots')
      },
      [count, road],
    )
    await screen('race')
    const source = await p.evaluate(make => {
      const r = rally.race,
        c = r.local.actual,
        go = make(r.track, c, { skill: 2 })
      const rows = []
      const before = c.step
      c.step = (...args) => {
        const result = before(...args)
        if (c.tick < 801) rows[c.tick] = [c.burning(0), c.burning(1)]
        return result
      }
      rally.bot = (_, encode) => encode({ ...go(0), turbo: c.tick >= 170 && c.tick < 239 })
      r.countdown = 0
      for (let i = 0; i < 2100 && !r.local.drive(0.1, () => ({})); i++) {}
      rally.frame(0.02)
      rally.bot = false
      return rows
    }, make)
    await make.dispose()
    await screen('award')
    await act('replay')
    await screen('replay')
    const found = source.findIndex(s => s?.[0] && !s?.[1])
    const at = found > 0 ? found : 204
    assert.ok(source.some(s => s?.[0]))
    for (const i of [0, 1, 0]) {
      if (i !== (await p.evaluate(() => rally.pack.studio.driver))) {
        if (!(await p.locator('.rv-search input').isVisible())) await act('review-grid')
        const name = await p.evaluate(i => rally.race.players[i].name, i)
        await p.locator('.rv-search input').fill(name)
        await act('review-car:' + i)
        if (await p.locator('.rv-search input').isVisible()) await act('review-grid')
      }
      for (const t of [at, 180, 410, 240, 205, 169]) {
        const frame = await seek(t)
        assert.equal(frame.focus, i)
        assert.equal(frame.active, source[t][i], i + ' at ' + t)
        if (t === 205) await shot('local-' + i)
      }
    }
    if (road) {
      const stats = await p.evaluate(() => {
        const snapshots = []
        const r = rally.race,
          q = rally.pack.ground
        for (const frac of [0.11, 0.42, 0.76, 0.33, 0.11]) {
          const at = r.to * frac
          rally.seek(at)
          snapshots.push({
            particles: q.spray.count,
            strokes: q.maps.log.count,
            wear: r.replay.seek(at).cars[0].wheels.map(w => w.mud),
          })
        }
        return snapshots
      })
      assert.ok(stats.some(f => f.particles > 0 && f.strokes > 0))
      assert.deepEqual(stats[0], stats.at(-1))
      await shot('ground-' + count)
    }
    console.log('Local confirmed', count)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
