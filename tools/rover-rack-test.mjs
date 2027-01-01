// node tools/rover-rack-test.mjs --from=site [--webkit] [--shots=directory]
// Nine real models, three custom liveries and a single live garage renderer.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { KINDS } from '../web/rover-pack/kinds.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { preview } from './rover-preview.mjs'

const flag = name => process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3)
const apple = process.argv.includes('--webkit')
const shots = flag('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: flag('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  })
  page.setDefaultTimeout(18000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => {
    if (r.status() >= 400) errors.push(new URL(r.url()).pathname)
  })
  const act = name => page.locator(`[data-act="${name}"]:visible`).first().tap()
  const shot = name =>
    shots && page.screenshot({ path: path.join(shots, name + '.jpg'), quality: 90 })
  const ready = () =>
    page.waitForFunction(() => {
      const images = [...document.querySelectorAll('.rover-mini img')]
      return (
        images.length === 9 &&
        images.every(img => img.complete && img.naturalWidth > 32) &&
        images.filter(img => img.src.startsWith('data:image/')).length === 3
      )
    })
  const stats = async () => {
    // A moving camera can see both outgoing and incoming bays. Compare
    // memory with the same selection at rest, after the neighbours unload.
    await page.waitForFunction(() => !rally.pack.pit.gliding)
    await page.evaluate(
      () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
    return page.evaluate(() => {
      const info = rally.stage.renderer.info
      return {
        contexts: window.webglCount,
        pits: window.pitCalls,
        photos: window.photos,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs.length,
        bodies: rally.pack.parts.kits.length,
        parked: rally.stage.model.root.parent.children.filter(c => c.name.startsWith('Parked '))
          .length,
      }
    })
  }
  await page.addInitScript(() => {
    const seen = new WeakSet(),
      original = HTMLCanvasElement.prototype.getContext
    window.webglCount = 0
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const gl = original.call(this, type, ...args)
      if (type.includes('webgl') && gl && !seen.has(gl)) {
        seen.add(gl)
        window.webglCount++
      }
      return gl
    }
  })
  await page.goto(server.url)
  await act('name-skip')
  await page.waitForSelector('[data-first-rover]')
  const [balance, cost] = await page.evaluate(() => [
    rally.profile.credits,
    rally.pack.garage.price,
  ])
  assert.equal(cost, 1000)
  assert.equal(balance, cost + 60)
  assert.equal(await page.locator('.rover-tabs').count(), 0)
  await act('starter-back')
  await act('name-skip')
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.rover-mini img')].length === 9 &&
      [...document.querySelectorAll('.rover-mini img')].every(
        img => img.complete && img.naturalWidth > 100,
      ),
  )
  assert.deepEqual(
    await page
      .locator('.rover-mini img')
      .evaluateAll(list => list.map(img => img.getAttribute('src'))),
    KINDS.map(k => 'pack/rover-' + k.id + '.webp'),
  )
  const sizes = [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1024, 768],
    [1440, 900],
  ]
  const reachable = async selector => {
    const ok = await page
      .locator(selector)
      .first()
      .evaluate(button => {
        const r = button.getBoundingClientRect()
        return (
          r.height >= 43.9 &&
          r.width >= 43.9 &&
          r.left >= -0.5 &&
          r.right <= innerWidth + 0.5 &&
          r.bottom <= innerHeight + 0.5 &&
          button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
      })
    assert.ok(ok, selector + ' is reachable')
  }
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    await reachable('[data-act=kind-buy]')
    await reachable('[data-act=starter-back]')
    await shot('first-' + width)
  }
  await act('kind-pick:loaf')
  await page.locator('[data-act=kind-buy]').evaluate(b => {
    b.click()
    b.click()
  })
  await page.waitForFunction(() => rally.screen === 'home')
  assert.deepEqual(
    await page.evaluate(() => [
      rally.pack.garage.current,
      rally.pack.garage.list.length,
      rally.profile.credits,
    ]),
    ['loaf', 1, balance - cost],
  )
  await act('garage')
  await page.evaluate(
    async kinds => {
      const { garage } = rally.pack
      rally.profile.credits = garage.price * (garage.capacity + 2)
      for (const kind of kinds)
        if (!garage.of(kind) && !(await garage.buy(kind)).ok) throw Error('Failed to buy ' + kind)
    },
    KINDS.map(k => k.id),
  )
  await page.evaluate(
    async build => {
      const { garage, paint3d } = rally.pack
      for (const [kind, skin] of [
        ['loaf', 2],
        ['goose', 5],
        ['courier', 6],
      ]) {
        if (!(await garage.drive(kind))) throw Error('Missing purchased model ' + kind)
        rally.profile.kit.skin = skin
        if (kind === 'courier') {
          const chosen = garage.own
          chosen.engines.v8 = 3
          chosen.tires = ['road', 'mud']
          chosen.lines = Object.fromEntries(
            Object.entries(build).filter(([k, v]) => typeof v === 'number' && k !== 'stage'),
          )
          chosen.build = build
          chosen.flag = { shape: 'duck', ink: 'red', glow: 'same', beat: 'blink' }
        }
        if (kind === 'loaf') {
          const items = ['left', 'right', 'front'].map(side => ({ id: 'fox', side, size: 1.5 }))
          const art = await paint3d.store.keep(null, { items }, {}, '')
          await paint3d.wear(art.id)
        }
        garage.keep()
      }
      const stage = rally.stage
      const pit = stage.pit,
        render = stage.renderer.render
      window.photos = window.pitCalls = 0
      stage.pit = function (...args) {
        window.pitCalls++
        return pit.apply(this, args)
      }
      stage.renderer.render = function (...args) {
        if (this.getRenderTarget()?.width === 192 && this.getRenderTarget()?.height === 192)
          window.photos++
        return render.apply(this, args)
      }
    },
    full('mud', 'v8'),
  )
  const contexts = (await stats()).contexts
  await act('rover')
  const entered = await stats()
  await ready()
  const warmed = await stats()
  assert.equal(warmed.contexts, contexts)
  assert.equal(warmed.photos, 3)
  assert.equal(warmed.pits, entered.pits)
  assert.ok(warmed.parked >= 1 && warmed.parked <= 4)
  assert.equal(warmed.bodies, 1 + warmed.parked)
  assert.deepEqual(
    await page
      .locator('.rover-mini img')
      .evaluateAll(list =>
        list
          .filter(img => img.src.startsWith('data:'))
          .map(img => img.closest('button').dataset.key),
      ),
    ['loaf', 'courier', 'goose'],
  )
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    const issues = await page.evaluate(() => {
      const out = []
      const panel = document.querySelector('.rover-rack').getBoundingClientRect()
      const action = document.querySelector('[data-act="kind-wear"]')
      const a = action.getBoundingClientRect()
      if (
        a.height < 43.9 ||
        a.bottom > innerHeight + 0.5 ||
        !action.contains(document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2))
      )
        out.push('choose')
      for (const b of document.querySelectorAll('.rover-rack .gear')) {
        const r = b.getBoundingClientRect()
        const label = b.querySelector('b'),
          note = b.querySelector('small')
        const pic = b.querySelector('img').getBoundingClientRect()
        if (
          r.height < 43.9 ||
          r.width < 43.9 ||
          pic.height < 35 ||
          pic.width < 35 ||
          pic.right > label.getBoundingClientRect().left + 0.1 ||
          pic.top < r.top - 1 ||
          pic.bottom > r.bottom + 1 ||
          [label, note].some(n => n.getBoundingClientRect().right > r.right - 2)
        )
          out.push(b.dataset.key)
      }
      if (panel.top < 0 || panel.bottom > innerHeight + 0.5) out.push('panel')
      return out
    })
    assert.deepEqual(issues, [], width + ' × ' + height)
    await shot('rover-' + width)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  for (const kind of KINDS) {
    await act('kind-pick:' + kind.id)
    const selected = page.locator('.rover-rack [aria-pressed=true]')
    assert.equal(await selected.getAttribute('data-key'), kind.id)
    assert.ok(
      await selected.evaluate(el => {
        const b = el.getBoundingClientRect()
        return b.left >= -1 && b.right <= innerWidth + 1
      }),
    )
  }
  await act('kind-wear')
  await page.waitForFunction(id => rally.pack.garage.kind === id, KINDS.at(-1).id)
  await page.setViewportSize({ width: 1440, height: 900 })
  await act('kind-pick:courier')
  await act('kind-wear')
  await ready()
  const before = await stats()
  for (let k = 0; k < 4; k++) {
    await act('garage')
    await act('rover')
    await ready()
  }
  const after = await stats()
  for (const n of ['contexts', 'geometries', 'textures', 'programs', 'photos', 'bodies'])
    assert.equal(after[n], before[n], n)
  // Reuse a design ID and then change the paint. Each revision must replace
  // one photo without rebuilding anything else or accumulating GPU resources.
  for (let k = 0; k < 4; k++) {
    await act('garage')
    await page.evaluate(async i => {
      const { garage, paint3d } = rally.pack
      if (!i) {
        await paint3d.store.keep(
          garage.of('loaf').art,
          { items: [{ side: 'left', id: 'bolt', size: 1.8 }] },
          {},
          '',
        )
      } else rally.profile.kit.skin = i
      garage.keep()
    }, k)
    await act('rover')
    await ready()
    await page.waitForFunction(previous => window.photos > previous, before.photos + k)
    await page.waitForTimeout(250)
    const now = await stats()
    assert.equal(now.photos, before.photos + k + 1)
    for (const n of ['contexts', 'geometries', 'textures', 'programs', 'bodies'])
      assert.equal(now[n], before[n], n)
  }
  // Each extra car starts stock. Fitted parts stay with the original,
  // matching items are discounted and a double activation debits just once.
  await page.setViewportSize({ width: 390, height: 844 })
  const beforeBuy = await page.evaluate(() => rally.profile.credits)
  await act('rover-tab:showroom')
  await act('kind-pick:courier')
  await act('kind-buy')
  await page.locator('[data-close-rover]').tap()
  assert.equal(await page.evaluate(() => rally.profile.credits), beforeBuy)
  await act('kind-buy')
  await page.waitForSelector('.rover-prompt [type=submit]:enabled')
  await shot('confirm')
  await page.locator('.rover-prompt [type=submit]').evaluate(b => {
    b.click()
    b.click()
  })
  await page.waitForSelector('.rover-rack [data-key="courier-2"]')
  assert.deepEqual(
    await page.evaluate(() => {
      const { garage } = rally.pack
      return [
        garage.current,
        garage.kind,
        garage.list.length,
        rally.profile.credits,
        garage.own.build.engine,
        Object.hasOwn(garage.own.engines, 'v8'),
        garage.half('engine:v8:3'),
        garage.of('courier').build.engine,
      ]
    }),
    ['courier-2', 'courier', 10, beforeBuy - cost, 'electric', false, true, 'v8'],
  )
  await act('kind-name')
  await page.locator('#rover-name').fill('Loaf')
  await page.locator('.rover-prompt [type=submit]').tap()
  assert.equal(await page.locator('.rover-prompt[open]').count(), 1)
  await page.locator('#rover-name').fill('Summit Scout')
  await shot('rename')
  await page.locator('.rover-prompt [type=submit]').tap()
  await page.waitForSelector('.rover-rename:has-text("Summit Scout")')
  await shot('duplicate')
  await act('garage')
  assert.ok((await page.locator('.active-fleet').textContent()).includes('Summit Scout'))
  await act('upgrades')
  assert.equal(await page.locator('.bench-kind span').first().textContent(), 'Summit Scout')
  await page.reload()
  await page.waitForFunction(
    () => window.rally?.screen === 'home' && rally.pack.net.state.features.garage,
  )
  assert.deepEqual(
    await page.evaluate(() => [
      rally.pack.garage.current,
      rally.pack.garage.list.at(-1).name,
      rally.pack.garage.of('courier').build.engine,
    ]),
    ['courier-2', 'Summit Scout', 'v8'],
  )
  await act('online')
  await act('create')
  await page.waitForSelector('[data-act=room-garage]')
  const code = await page.evaluate(() => rally.pack.net.room.code)
  await act('room-garage')
  await act('rover')
  await act('rover-tab:showroom')
  await act('kind-pick:goose')
  await act('kind-buy')
  await page.locator('.rover-prompt [type=submit]').tap()
  await page.waitForFunction(() => rally.pack.garage.current === 'goose-2')
  await act('garage')
  await act('room-back')
  await page.waitForFunction(
    () => rally.screen === 'lobby' && rally.pack.net.room?.players[0]?.loadout?.kind === 'goose',
  )
  assert.ok(await page.evaluate(v => rally.pack.net.room.code === v, code))
  await act('leave-net')
  await page.waitForFunction(() => rally.screen === 'online')
  await page.evaluate(async () => {
    const { garage } = rally.pack
    while (garage.list.length < garage.capacity)
      if (!(await garage.buy('pip')).ok) throw Error('Garage capacity')
    rally.pack.open('rover')
  })
  await page.waitForSelector('.rover-tabs')
  assert.equal(
    await page.locator('.rover-rack .gear').count(),
    await page.evaluate(() => rally.pack.garage.capacity),
  )
  await act('rover-tab:showroom')
  assert.equal(await page.locator('[data-act="kind-buy"]').isDisabled(), true)
  const legacy = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  await legacy.addInitScript(() => {
    localStorage.setItem('rover-rally.garage.1', JSON.stringify({ credits: 73, name: 'Legacy' }))
  })
  await legacy.goto(server.url)
  await legacy.waitForFunction(() => window.rally?.screen === 'home')
  assert.deepEqual(
    await legacy.evaluate(() => [
      rally.profile.credits,
      rally.pack.garage.list.map(x => x.kind).sort(),
    ]),
    [73, KINDS.map(k => k.id).sort()],
  )
  assert.equal(await legacy.evaluate(() => rally.pack.garage.gifted), true)
  await legacy.locator('[data-act=garage]').first().tap()
  assert.equal(await legacy.evaluate(() => rally.pack.garage.gifted), false)
  assert.equal(await legacy.locator('[data-act=rover] .fleet-total.gift').count(), 1)
  await legacy.reload()
  await legacy.waitForFunction(() => window.rally?.screen === 'home')
  await legacy.locator('[data-act=garage]').first().tap()
  assert.equal(await legacy.locator('[data-act=rover] .fleet-total.gift').count(), 0)
  assert.equal(await legacy.locator('[data-act=rover] .fleet-total').textContent(), '9')
  await legacy.close()
  assert.deepEqual(errors, [])
  console.log(
    'First purchase, nine models, duplicate builds, shared discount, old profile migration, room reservation, seven layouts and GPU resources passed.',
    after,
  )
} finally {
  await browser?.close()
  await server.close()
}
