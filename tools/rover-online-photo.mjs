// Refresh the Online backplate with the game's own renderer.
// node tools/rover-online-photo.mjs --from=site [--out=online.jpg]
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'

const arg = name => process.argv.find(x => x.startsWith('--' + name + '='))?.slice(name.length + 3)
const output = arg('out') ?? new URL('../web/rover-pack/files/online.jpg', import.meta.url)
const server = await preview({ site: arg('from') ?? process.env.VEYRA_SITE, lab: true })
let browser
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  // Ultra oversamples by 1.25. Deliver native pixels, with no resampling.
  const page = await browser.newPage({
    viewport: { width: 1728, height: 1080 },
    deviceScaleFactor: 0.8,
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 280))
  })
  await page.goto(server.url)
  await firstDrive(page)
  await page.waitForFunction(() => window.rally?.screen === 'home')
  const photo = await page.evaluate(async () => {
    await document.fonts.ready
    const { profile, pack } = rally
    Object.assign(profile.settings, { quality: 3, reduced: true, muted: true })
    Object.assign(profile.kit.build, {
      engine: 'petrol',
      gears: 2,
      stage: 2,
      lights: 2,
      wheels: 1,
      lidar: 2,
      turbine: 2,
    })
    rally.hold = true
    // A portrait of the grid. In a race the camera follows the driver,
    // here several cars in the foreground get the full close-up model.
    pack.perf.roster = (scene, camera, quality, players, me, make) =>
      players.map((p, i) => {
        const model = make({ loadout: p.loadout, quality, hero: i <= 4, decal: p.art })
        scene.add(model.root)
        return model
      })
    const tire = pack.tire,
      leg = pack.leg
    pack.tire = (_, loadout) => tire(3, loadout)
    pack.leg = (_, loadout) => leg(3, loadout)
    pack.plans.bots = () => ({
      mode: 'bots',
      track: 48,
      laps: 3,
      count: 8,
      skill: 1,
      seed: 8842,
      turbo: true,
      items: { cells: false, nuts: false },
      sky: 'night',
      note: '',
    })
    const grid = pack.grid
    pack.grid = (players, ...args) => {
      grid(players, ...args)
      const kinds = ['rookie', 'courier', 'pebble', 'cupid', 'loaf', 'barrow', 'picnic', 'goose']
      const skins = [4, 0, 1, 2, 6, 3, 7, 5]
      players.forEach(({ loadout }, i) => {
        loadout.kind = kinds[i]
        loadout.skin = skins[i]
        loadout.plate = ['07', '22', '31', '68', '12', '54', '16', '93'][skins[i]]
        if (i === 1 || i === 2)
          Object.assign(loadout.build, {
            lights: i === 1 ? 0 : 1,
            gears: 1,
            stage: 1,
            nose: 0,
            lidar: 1,
            turbine: 1,
            wheels: 1,
          })
      })
    }
    await rally.start('bots')
    const r = rally.race
    r.countdown = 0
    for (let i = 0; i < 3; i++) rally.frame(0.066)
    for (let i = 0; i < 10; i++) rally.frame(0.08)
    const { cars, tick } = r.race
    const lead = cars[1],
      sin = Math.sin(lead.yaw),
      cos = Math.cos(lead.yaw)
    const ahead = 1.78,
      side = 1.58,
      shift = 0.53
    const eye = pack.eye
    pack.eye = (camera, ...args) => {
      eye(camera, ...args)
      camera.position.set(
        lead.x + sin * ahead + cos * side,
        lead.y + 0.51,
        lead.z - cos * ahead + sin * side,
      )
      camera.up.set(0, 1, 0)
      camera.fov = 42
      camera.updateProjectionMatrix()
      camera.lookAt(lead.x + cos * shift, lead.y + 0.33, lead.z + sin * shift)
      camera.rotateZ(0.052)
      camera.updateMatrixWorld()
    }
    for (let i = 0; i < 3; i++) rally.stage.frame(cars, 0, 6, tick / 120, 0.01, i === 0)
    const renderer = rally.stage.renderer
    const canvas = renderer.domElement
    return {
      width: canvas.width,
      height: canvas.height,
      quality: rally.stage.quality,
      jpeg: canvas.toDataURL('image/jpeg', 0.85).split(',')[1],
      error: renderer.getContext().getError(),
    }
  })
  assert.deepEqual(errors, [])
  assert.deepEqual([photo.width, photo.height, photo.quality, photo.error], [1728, 1080, 3, 0])
  const image = Buffer.from(photo.jpeg, 'base64')
  assert.ok(image.length > 100000)
  await writeFile(output, image)
  console.log('Lantern Port, Online, 1728 × 1080, Ultra, ' + image.length + ' bytes')
} finally {
  await browser?.close()
  await server.close()
}
