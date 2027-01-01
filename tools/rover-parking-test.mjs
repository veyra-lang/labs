// node tools/rover-parking-test.mjs --from=site [--webkit] [--desktop] [--shots=directory] [--video]
// A local first purchase, independently dressed duplicates and a measured camera dolly.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { BAY } from '../web/rover-pack/parked.mjs'

const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const touch = !process.argv.includes('--desktop')
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
const record = shots && process.argv.includes('--video')
if (shots) await mkdir(shots, { recursive: true })
const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 900 }
const server = await preview({ site: arg('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport,
    hasTouch: touch,
    isMobile: touch,
    deviceScaleFactor: 1,
    ...(record ? { recordVideo: { dir: shots, size: viewport } } : {}),
  })
  const errors = []
  p.setDefaultTimeout(24000)
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text().slice(0, 420))
  })
  const click = action =>
    p
      .locator('[data-act="' + action + '"]:visible')
      .first()
      [touch ? 'tap' : 'click']()
  const shot = async (name, delay = 980) => {
    await p.waitForTimeout(delay)
    if (shots) await p.screenshot({ path: shots + '/' + name + '.jpg', quality: 93 })
    const status = await p.evaluate(() => {
      const { stage } = rally
      const scene = stage.model.root.parent
      const parked = scene.children.filter(c => c.name.startsWith('Parked '))
      return {
        page: rally.screen,
        miniatures: document.querySelectorAll('.parked-rover,.parked-car,.parked-reflection')
          .length,
        camera: stage.camera.position.toArray(),
        selected: stage.model.root.position.x,
        others: parked.map(c => [c.name, c.position.x, c.userData.flag.choice.shape]),
        pageShift: [window.scrollX, document.body.scrollLeft, document.documentElement.scrollLeft],
        projection: stage.model.root.rotation.y,
        calls: stage.renderer.info.render.calls,
      }
    })
    assert.deepEqual(status.pageShift, [0, 0, 0], name + ' document scrolled')
    assert.equal(status.miniatures, 0, name + ' misplaced background sprites')
    assert.ok(!status.projection, name + ' chassis moved')
    assert.ok(status.others.length <= 4, name + ' too many neighbours')
    if (['home', 'garage'].includes(status.page)) assert.equal(status.others.length, 0, name)
    console.log(name, JSON.stringify(status))
    assert.deepEqual(errors, [])
    return status
  }
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => rally.screen === 'home')
  await p.evaluate(async low => {
    const { garage: g, paint3d } = rally.pack
    rally.profile.settings.reduced = false
    rally.profile.settings.muted = true
    if (low) {
      rally.profile.settings.quality = 0
      rally.stage.dimensions()
    }
    // Exercise only the throwaway, loopback-backed browser profile.
    rally.profile.credits = 10000
    for (const kind of ['courier', 'picnic', 'pip']) {
      const r = await g.buy(kind)
      if (!r.ok) throw Error('purchase ' + kind + ': ' + r.reason)
    }
    const art = await paint3d.store.keep(
      '',
      {
        v: 1,
        items: [
          { id: 'flame', side: 'left', x: 0.42, y: 0.46, size: 1.1 },
          { id: 'bolt', side: 'front', x: 0.5, y: 0.29, size: 0.38 },
        ],
      },
      {},
      '',
    )
    const a = g.of('courier')
    a.art = art.id
    a.skin = 2
    a.flag = { shape: 'heart', ink: 'pink', beat: 'steady' }
    Object.assign(a.build, { turbine: 2, wheels: 2, springs: 2, wing: 1 })
    g.of('courier-2').flag = { shape: 'duck', ink: 'yellow', beat: 'steady' }
    g.of('picnic').flag = { shape: 'bolt', ink: 'aqua', beat: 'steady' }
    if (!(await g.drive('courier'))) throw Error('drive')
    rally.go('home')
  }, touch)
  await shot('home')
  await click('garage')
  await shot('garage')
  await click('rover')
  const a = await shot('collection')
  assert.ok(a.others.some(([id, , shape]) => id === 'Parked mine:courier-2' && shape === 'duck'))
  assert.equal(await p.evaluate(() => rally.pack.paint3d.pit.look.design?.items[0].id), 'flame')
  const samples = await p.evaluate(() => {
    const { stage, pack } = rally
    rally.hold = true
    pack.acts['kind-pick']('courier-2')
    const points = []
    for (let i = 0; i < 12; i++) {
      rally.frame(0.02)
      points.push([
        stage.camera.position.x,
        stage.model.root.position.x,
        stage.model.root.parent.getObjectByName('Parked mine:courier')?.position.x,
      ])
    }
    return points
  })
  assert.ok(
    samples.every(
      (v, i) =>
        v[2] === a.selected &&
        Math.abs(v[1] - a.selected + BAY) < 0.001 &&
        (!i || v[0] < samples[i - 1][0]),
    ),
  )
  const mid = await shot('between', 80)
  await p.evaluate(() => {
    rally.hold = false
  })
  const b = await shot('duplicate')
  assert.ok(a.camera[0] > mid.camera[0] && mid.camera[0] > b.camera[0])
  assert.ok(b.others.some(([id, , shape]) => id === 'Parked mine:courier' && shape === 'heart'))
  assert.equal(await p.evaluate(() => rally.pack.paint3d.pit.look.design ?? null), null)
  assert.equal(await p.evaluate(() => rally.pack.garage.current), 'courier')
  // Retarget the lens in both directions before the last stop. The click
  // cannot move it even by a millimetre, only subsequent frames can.
  const interrupt = await p.evaluate(() => {
    const { stage, pack } = rally
    rally.hold = true
    let jump = 0,
      peak = 0
    try {
      for (const id of ['courier', 'pip', 'courier-2', 'picnic', 'courier-2']) {
        const before = stage.camera.position.clone()
        pack.acts['kind-pick'](id)
        jump = Math.max(jump, stage.camera.position.distanceTo(before))
        for (let i = 0; i < 3; i++) {
          rally.frame(0.051)
          const row = stage.model.root.parent.children.filter(c => c.name.startsWith('Parked '))
          peak = Math.max(peak, row.length)
        }
      }
      return { jump, peak }
    } finally {
      rally.hold = false
    }
  })
  console.log('interrupt', interrupt)
  assert.ok(interrupt.jump < 0.001 && interrupt.peak <= 4)
  await click('kind-pick:picnic')
  await shot('picnic')
  await click('kind-wear')
  await p.waitForFunction(() => rally.pack.garage.current === 'picnic')
  await click('rover-tab:showroom')
  await shot('shop')
  for (const kind of ['pip', 'barrow', 'cupid', 'goose']) {
    await click('kind-pick:' + kind)
    await p.waitForTimeout(kind === 'pip' ? 590 : 115)
  }
  await shot('rapid')
  await click('kind-buy')
  const confirm = p.locator('dialog.rover-prompt button[type=submit]')
  await confirm.waitFor()
  await confirm.click()
  await p.waitForFunction(
    () => rally.pack.garage.current === 'goose' && document.querySelector('[data-fleet-tab=mine]'),
  )
  await shot('new')
  if (touch)
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [768, 1024],
      [1024, 768],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height })
      await shot('touch-' + width, 420)
    }
  await click('garage')
  await shot('return')
  await click('style')
  if (await p.evaluate(() => rally.pack.pit.view !== 'flag')) await click('look:flag')
  await shot('flag')
  assert.match(await p.evaluate(() => document.querySelector('#backplate').style.filter), /blur/)
  await click('look:glow')
  await shot('glow')
  await click('garage')
  await click('upgrades')
  await shot('turbo')
  await click('bench:tires')
  await shot('tires')
  await click('garage')
  await shot('finish')
  assert.deepEqual(errors, [])
  await p.close()
  if (record) console.log(await p.video().path())
} finally {
  await browser?.close()
  await server.close()
}
