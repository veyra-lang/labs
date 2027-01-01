// Loopback only. Exercise real WebGL paths, including low-detail rivals.
// node tools/rover-guard-test.mjs --from=<site> [--webkit] [--shots=<dir>]
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { lap } from '../tests/rover-online-kit.mjs'
import { loadout } from '../web/rover-pack/arena.mjs'
import { putDrive } from '../web/rover-pack/wire.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'

const arg = k => process.argv.find(a => a.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from') ?? process.env.VEYRA_SITE, lab: true })
const errors = []
let browser
try {
  assert.match(server.socket, /^ws:\/\/127\.0\.0\.1:/)
  const build = full('tracks', 'diesel')
  const player = server.records.create(Buffer.alloc(32, 27), 'Track fit', 3)
  const run = lap({ loadout: loadout({ kind: 'goose', build, skin: 5 }) })
  server.records.record({ ...run, player: player.id, kind: 'lap', inputs: putDrive(run.inputs) })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple ? {} : { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }),
  })
  const p = await browser.newPage({
    viewport: apple ? { width: 390, height: 844 } : { width: 960, height: 560 },
    hasTouch: true,
    isMobile: apple,
  })
  p.setDefaultTimeout(16000)
  const act = name =>
    p
      .locator('[data-act="' + name + '"]:visible')
      .first()
      .click()
  const menu = name => p.evaluate(name => rally.go(name), name)
  const check = async (label, kind, min = 1) => {
    const result = await p.evaluate(() => {
      const kits = []
      for (const k of rally.pack.parts.kits) {
        if (!k.root.visible) continue
        const sides = [0, 0]
        k.body.traverse(o => {
          const uv = o.geometry?.attributes?.uv?.array
          if (!o.visible || !uv) return
          for (let i = 0; i < uv.length; i += 2) if (uv[i] === -24) sides[Number(uv[i + 1] > 0)]++
        })
        if (!sides[0] || sides[0] !== sides[1]) continue
        const { z, w } = k.material.userData.rig.snout.value
        kits.push([k.at().id, k.hero, sides[0], z, w])
      }
      return { screen: rally.screen, kits, error: rally.stage.renderer.getContext().getError() }
    })
    console.log(label, JSON.stringify(result))
    if (shots) await p.screenshot({ path: shots + '/' + label + '.jpg', quality: 90 })
    assert.equal(result.error, 0)
    assert.deepEqual(errors, [])
    assert.ok(result.kits.filter(([k]) => k === kind).length >= min, label)
    assert.ok(result.kits.every(([, , n, z, w]) => n > 50 && z >= 0 && w >= 0))
    return result.kits
  }
  p.on('pageerror', e => {
    console.error(e.stack?.slice(0, 500))
    errors.push(e.message)
  })
  p.on('console', m => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 600))
      errors.push(m.text().slice(0, 600))
    }
  })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => rally.pack.net.state.features.boards)
  await p.evaluate(async build => {
    const pack = rally.pack
    Object.assign(rally.profile.settings, { quality: 1, muted: true, reduced: true })
    Object.assign(pack.garage.own.build, build)
    pack.garage.keep()
    await pack.fuel()
  }, build)
  await act('garage')
  await p.waitForFunction(() => rally.screen === 'garage' && !rally.pack.pit.gliding)
  await check('garage', 'courier')
  await menu('home')
  await act('player')
  await act('inspect-rover')
  await p.locator('.rover-scope canvas[data-drawn]').waitFor()
  await p.locator('[data-part="tires"]').click()
  await p.waitForFunction(() => +document.querySelector('.rover-scope canvas').dataset.zoom > 1)
  await check('inspect', 'courier', 2)
  await p.locator('.rover-scope [data-tool="back"]').click()
  await menu('home')
  await p.evaluate(() => (rally.hold = true))
  await menu('track:0')
  await p.locator('#board [data-act^="watch-lap:"]').first().click()
  await p.waitForFunction(() => rally.screen === 'replay')
  await p.evaluate(() => rally.seek(120 * 4))
  await check('replay', 'goose')
  await p.evaluate(() => rally.seek(0))
  await check('rewind', 'goose')
  await menu('home')
  await p.evaluate(async build => {
    const pack = rally.pack
    rally.profile.settings.quality = 0
    pack.plans.bots = () => ({
      mode: 'bots',
      track: 0,
      laps: 1,
      count: 4,
      skill: 1,
      seed: 84,
      turbo: true,
      items: { cells: false, nuts: false },
      sky: 'day',
      note: '',
    })
    const grid = pack.grid
    pack.grid = (players, ...args) => {
      grid(players, ...args)
      players.forEach(({ loadout }, i) => {
        loadout.kind = ['courier', 'goose', 'barrow', 'rookie'][i]
        loadout.build = { ...build }
      })
    }
    await rally.start('bots')
    rally.race.countdown = 0
    for (let i = 0; i < 5; i++) rally.frame(0.05)
  }, build)
  const kits = await check('race', 'courier')
  assert.ok(kits.some(([kind, hero]) => kind === 'goose' && !hero))
  assert.ok(kits.some(([kind, hero]) => kind === 'barrow' && !hero))
  // Feed only the renderer an asymmetric pose. The authoritative state
  // and the saved lap stay untouched.
  const pose = index =>
    p.evaluate(index => {
      const { cars, tick } = rally.race.race
      const focus = cars[index]
      const old = rally.pack.eye
      rally.pack.eye = (camera, ...args) => {
        old(camera, ...args)
        const c = Math.cos(focus.yaw),
          s = Math.sin(focus.yaw)
        camera.position.set(
          focus.x - 1.6 * c - 0.55 * s,
          focus.y + 0.42,
          focus.z - 1.6 * s + 0.55 * c,
        )
        camera.lookAt(focus.x, focus.y + 0.39, focus.z)
        camera.fov = 39
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
      }
      const posed = cars.map(car => ({
        ...car,
        wheels: car.wheels.map((w, i) => ({
          ...w,
          travel: i === 2 ? 0.09 : 0,
          rest: 0,
          contactY: NaN,
        })),
      }))
      try {
        rally.stage.frame(posed, 0, 6, tick / 120, 0.01, true)
      } finally {
        rally.pack.eye = old
      }
    }, index)
  await pose(0)
  const compressed = await check('compression', 'courier')
  assert.ok(
    compressed.some(
      ([kind, hero, , left, right]) => kind === 'courier' && hero && left > 0.05 && right < 0.015,
    ),
  )

  assert.ok(
    await p.evaluate(() => {
      const k = rally.pack.parts.kits.find(kit => kit.hero && kit.at().id === 'courier')
      const shard = k.piece('skirt-left')
      const detached = shard.geometry.attributes.uv.array.every(v => v !== -24)
      shard.geometry.dispose()
      return detached
    }),
  )
  await pose(1)
  await check('opponent', 'goose')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
