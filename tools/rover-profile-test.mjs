// Two independent drivers, only generated test artwork and loopback sockets.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { unpack, stillWebp } from '../web/rover-pack/paint/art.mjs'
const arg = k => process.argv.find(x => x.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from') || process.env.VEYRA_SITE, lab: true })
const errors = []
let browser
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
  await firstDrive(p)
  await p.waitForFunction(() => rally.pack.net.state.link === 'on')
  await p.evaluate(async name => {
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
    rally.pack.profile.seen.name = true
    rally.profile.name = name
    await rally.pack.net.rename(name)
  }, name)
  return p
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple ? {} : { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }),
  })
  const a = await open('Coco'),
    b = await open('Juniper')
  const tag = await a.evaluate(async () => {
    const p = rally.pack
    Object.assign(p.garage.own.build, {
      engine: 'v8',
      stage: 3,
      tire: 'mud',
      turbine: 2,
      lights: 1,
      wheels: 2,
      springs: 2,
      wing: 1,
      nose: 1,
    })
    p.garage.own.flag = { shape: 'heart', ink: 'aqua', beat: 'steady' }
    rally.profile.kit.skin = 5
    const c = document.createElement('canvas')
    c.width = 190
    c.height = 172
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#fc0386'
    ctx.fillRect(0, 0, 190, 172)
    ctx.fillStyle = '#85fffc'
    ctx.fillRect(84, 17, 22, 138)
    ctx.fillRect(20, 75, 148, 22)
    const pic = await p.paint3d.store.add(c, { name: 'PRIVATE-IMAGE' })
    const items = [
      { id: 'bolt', side: 'left', x: 0.23, y: 0.42, size: 0.64 },
      { id: 'star', side: 'back', size: 0.4 },
      { id: 'cat', side: 'front', size: 0.53 },
      { id: 'flower', side: 'lid', size: 0.3 },
      { id: '#' + pic.key, side: 'left', x: 0.7, y: 0.55, size: 0.52 },
    ]
    const art = await p.paint3d.store.keep(null, { v: 1, items }, { [pic.key]: pic.image }, '')
    await p.paint3d.wear(art.id)
    p.garage.keep()
    await p.showcase.send('update')
    return p.net.me.tag
  })
  const profile = () => b.evaluate(tag => rally.pack.net.player(tag), tag)
  const seen = await profile()
  assert.equal(seen.loadout.build.engine, 'v8')
  assert.equal(seen.loadout.build.springs, 2)
  assert.equal(seen.loadout.flag.shape, 'heart')
  assert.equal(seen.wrap, undefined)
  assert.ok(!JSON.stringify(seen).includes('data:image'))
  assert.deepEqual(
    unpack(seen.stickers).items.map(i => i.id),
    ['bolt', 'star', 'cat', 'flower'],
  )
  await click(a, 'player')
  await a.waitForFunction(() => document.querySelector('.pilot-world'))
  await click(a, 'pilot-tab:rover')
  await snapshot(a, 'owner')
  await b.evaluate(() => rally.pack.open('tables'))
  await b.waitForFunction(() => rally.screen === 'tables')
  const show = async who => {
    await b.evaluate(tag => rally.pack.acts.card(tag), who)
    await b.locator('.card-box [data-profile-portrait] img').waitFor()
  }
  await show(tag)
  await b.evaluate(() => document.fonts.ready)
  const fit = await b.locator('.card-box [data-driver-name]').evaluate(title => {
    const range = document.createRange()
    range.selectNodeContents(title)
    const box = title.getBoundingClientRect()
    const ink = range.getBoundingClientRect()
    const css = getComputedStyle(title)
    return {
      name: title.textContent,
      space: box.right - ink.right,
      pad: parseFloat(css.paddingInlineEnd),
      em: parseFloat(css.fontSize),
    }
  })
  assert.equal(fit.name, 'Coco')
  assert.ok(
    fit.space > fit.em * 0.12 && fit.pad >= fit.em * 0.2,
    'Give the last italic glyph room: ' + JSON.stringify(fit),
  )
  await snapshot(b, 'visitor')
  await click(b, 'pilot-tab:rover')
  await snapshot(b, 'parts')
  assert.ok((await b.locator('.pilot-data .part-picture').count()) >= 9)
  await click(b, 'inspect-rover')
  const canvas = b.locator('.rover-scope canvas')
  await canvas.waitFor()
  await b.locator('.rover-scope canvas[data-drawn]').waitFor()
  const ink = () =>
    canvas.evaluate(c => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let painted = 0,
        pink = 0
      for (let i = 0; i < d.length; i += 4)
        if (d[i + 3] > 200) {
          painted++
          if (d[i] > 135 && d[i + 1] < 75 && d[i + 2] > 75) pink++
        }
      return { painted, pink }
    })
  const baseline = await ink()
  console.log('base', baseline)
  assert.ok(baseline.painted > 6000)
  await snapshot(b, 'inspect')
  const angle = await canvas.getAttribute('data-angle')
  await b.keyboard.press('ArrowRight')
  await b.waitForFunction(
    v => document.querySelector('.rover-scope canvas').dataset.angle !== v,
    angle,
  )
  await b.keyboard.press('=')
  await b.waitForFunction(() => +document.querySelector('.rover-scope canvas').dataset.zoom > 1)
  await b.locator('[data-part="springs"]').tap()
  await b.waitForFunction(
    () => document.querySelector('.rover-scope canvas').dataset.zoom === '2.20',
  )
  await snapshot(b, 'suspension')
  await b.locator('[data-part="flag"]').tap()
  await b.waitForFunction(
    () => document.querySelector('.rover-scope canvas').dataset.zoom === '2.45',
  )
  await snapshot(b, 'flag')
  await b.locator('[data-tool="reset"]').tap()
  await b.waitForFunction(
    () => document.querySelector('.rover-scope canvas').dataset.zoom === '1.00',
  )
  await canvas.evaluate(c => {
    const fire = (type, pointerId, clientX, clientY) =>
      c.dispatchEvent(
        new PointerEvent(type, {
          pointerType: 'touch',
          pointerId,
          clientX,
          clientY,
          button: 0,
          bubbles: true,
        }),
      )
    fire('pointerdown', 10, 45, 120)
    fire('pointermove', 10, 90, 150)
    fire('pointerdown', 11, 170, 150)
    fire('pointermove', 11, 225, 150)
    fire('pointerup', 11, 225, 150)
    fire('pointercancel', 10, 90, 150)
  })
  await b.waitForFunction(() => +document.querySelector('.rover-scope canvas').dataset.zoom > 1.5)
  if (apple)
    await canvas.evaluate(c =>
      c.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })),
    )
  else {
    await canvas.hover()
    await b.mouse.wheel(0, 100)
  }
  await b.waitForFunction(() => +document.querySelector('.rover-scope canvas').dataset.zoom < 1.5)
  await b.keyboard.press('Escape')
  await b.locator('dialog.rover-scope').waitFor({ state: 'detached' })
  await b.locator('.card-box').waitFor()
  const memory = () =>
    b.evaluate(async () => {
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      const { renderer, model } = rally.stage
      return {
        ...renderer.info.memory,
        model: model.root.uuid,
        active: !!renderer.getRenderTarget(),
      }
    })
  const before = await memory()
  for (let i = 0; i < 3; i++) {
    await click(b, 'inspect-rover')
    await b.locator('.rover-scope canvas[data-drawn]').waitFor()
    await b.locator('[data-tool="back"]').tap()
    await b.locator('.rover-scope').waitFor({ state: 'detached' })
  }
  const returned = await memory()
  console.log(
    'GPU resources',
    before.geometries,
    before.textures,
    returned.geometries,
    returned.textures,
  )
  assert.equal(before.model, returned.model)
  assert.equal(returned.active, false)
  assert.ok(
    returned.geometries <= before.geometries + 1 && returned.textures <= before.textures + 1,
  )
  await click(b, 'card-close')
  const toggle = a.locator('[data-act=wrap-sharing]')
  assert.equal(await toggle.getAttribute('aria-checked'), 'false')
  await toggle.tap()
  await a.waitForFunction(
    () =>
      document.querySelector('[data-act=wrap-sharing]')?.getAttribute('aria-checked') === 'true',
  )
  assert.equal((await profile()).wrap, undefined)
  await b.evaluate(tag => rally.pack.net.follow(tag), tag)
  assert.equal((await profile()).wrap, undefined)
  const other = await b.evaluate(() => rally.pack.net.me.tag)
  await a.evaluate(tag => rally.pack.net.follow(tag), other)
  const shared = await profile()
  assert.ok(shared.wrap && !JSON.stringify(shared).includes('data:image'))
  const image = await b.evaluate(
    async ({ tag, stamp }) => (await rally.pack.net.publicWrap(tag, stamp)).image,
    { tag, stamp: shared.wrap },
  )
  const flat = stillWebp(image, 48 * 1024)
  assert.ok(flat && flat.width === 2 * flat.height)
  await show(tag)
  await click(b, 'inspect-rover')
  await b.locator('.rover-scope canvas[data-drawn]').waitFor()
  const after = await ink()
  console.log('shared', after, flat.bytes)
  await snapshot(b, 'published')
  assert.ok(after.pink > baseline.pink + 40)
  for (const [width, height] of [
    [844, 390],
    [768, 1024],
    [1180, 820],
    [320, 568],
  ]) {
    await b.setViewportSize({ width, height })
    await b.waitForTimeout(330)
    await snapshot(b, 'scope-' + width)
  }
  await a.evaluate(tag => rally.pack.net.follow(tag, false), other)
  await b.locator('.rover-scope').waitFor({ state: 'detached' })
  assert.equal((await profile()).wrap, undefined)
  await a.evaluate(tag => rally.pack.net.follow(tag), other)
  await b.evaluate(tag => rally.pack.net.friendship(tag, 'accept'), tag)
  await click(b, 'card-close')
  await show(tag)
  await click(b, 'inspect-rover')
  await b.locator('.rover-scope canvas[data-drawn]').waitFor()
  await b.waitForFunction(() => !!document.querySelector('.rover-scope'))
  await toggle.tap()
  await b.locator('.rover-scope').waitFor({ state: 'detached' })
  await b.locator('.card-box [data-profile-portrait] img').waitFor()
  await click(b, 'card-close')
  await a.waitForFunction(
    () =>
      document.querySelector('[data-act=wrap-sharing]')?.getAttribute('aria-checked') === 'false',
  )
  assert.equal((await profile()).wrap, undefined)
  assert.ok(
    await b.evaluate(
      async ({ tag, stamp }) => {
        try {
          await rally.pack.net.publicWrap(tag, stamp)
          return false
        } catch {
          return true
        }
      },
      { tag, stamp: shared.wrap },
    ),
  )
  await show(tag)
  await click(b, 'inspect-rover')
  await b.locator('.rover-scope canvas[data-drawn]').waitFor()
  await b.evaluate(() => rally.pack.acts.card(rally.pack.net.me.tag))
  await b.locator('.rover-scope').waitFor({ state: 'detached' })
  await b.waitForFunction(
    () => document.querySelector('[data-driver-name]')?.textContent === 'Juniper',
  )
  await b.waitForTimeout(240)
  await snapshot(b, 'switched')
  assert.deepEqual(errors, [])
  console.log('PASS', apple ? 'WebKit' : 'Chromium')
} finally {
  if (browser && shots)
    for (const [n, c] of browser.contexts().entries())
      await snapshot(c.pages()[0], 'last-' + n).catch(() => {})
  await browser?.close()
  await server.close()
}
