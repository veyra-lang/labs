// Real input events. Freeze the game clock so exact frames, craters, undo
// and the downloadable save can be inspected on both browser engines.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { instantiate, compile } from '../src/index.mjs'
import { restore } from '../gallery/islands/session.mjs'

const options = process.argv.slice(2)
const root = options.find(value => value.startsWith('http')) || 'http://127.0.0.1:42173/'
const software = options.includes('--software')
const engine = options.includes('--webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: [software ? '--use-angle=swiftshader' : '--use-angle=metal'] }
    : {}),
})
const failures = []
mkdirSync('.tmp/blast', { recursive: true })
async function run(w, h, legacyLink, touch) {
  const page = await browser.newPage({
    viewport: { width: w, height: h },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(software ? 24000 : 9000)
  page.on('pageerror', err => {
    console.error(err.message)
    failures.push(err.message)
  })
  page.on('console', m => {
    if (m.type() === 'error') {
      console.log(m.text().slice(0, 2000))
      failures.push(m.text())
    }
  })
  const label =
    engine.name() + (software ? '-software-' : '-') + w + (legacyLink ? '-legacy' : '-direct')
  const shot = id => page.screenshot({ path: '.tmp/blast/' + label + '-' + id + '.png' })
  const press = async id => (touch ? page.tap('#' + id) : page.click('#' + id))
  const hit = async (x = 0.5, y = 0.5) =>
    touch ? page.touchscreen.tap(x * w, y * h) : page.mouse.click(x * w, y * h)
  const advance = async (n, dt = 1 / 60) =>
    page.evaluate(
      ([n, dt]) => {
        const {
          app: { e },
          scene,
          draw,
        } = window.sample
        for (let i = 1; i < n; i++) scene.update(dt)
        draw(n ? dt : 0)
        return [
          e.Land_solid.value,
          e.airborne.value + e.moving.value,
          e.blastBroken.value,
          e.launched.value,
          e.blastRadius.value,
          scene.blast.device?.calls ?? scene.view.renderer.info.render.calls,
          e.blastAge.value,
          scene.blast.level,
        ]
      },
      [n, dt],
    )
  const submissions = async () =>
    page.evaluate(() => {
      const {
        app: { e },
        scene: { blast },
      } = sample
      return [blast.device.submitted, e.moving.value ? e.birthCount.value : 0]
    })
  const equal = () =>
    page.evaluate(() => sample.app.a.Land_cells.every((b, i) => b === window.startState[i]))
  const fits = async key => {
    const trouble = await page.evaluate(() => {
      const visible = [
        ...document.querySelectorAll(
          'button:not([hidden]),input:not([hidden]),#blast-note,#blast-end,.chapter h1',
        ),
      ].filter(el => el.offsetWidth > 0)
      return visible
        .filter(el => {
          const { left, right, top, bottom } = el.getBoundingClientRect()
          return left < -0.5 || right > innerWidth + 0.5 || top < -0.5 || bottom > innerHeight + 0.5
        })
        .map(el => el.id || el.className)
    })
    if (trouble.length) failures.push([w, h, key, trouble])
  }
  try {
    await page.goto(root + 'd/islands/index.html?capture' + (legacyLink ? '&lang=zz' : ''))
    await page.waitForFunction(() => window.sample)
    await page.evaluate(() => document.fonts.ready)
    await shot('title')
    await fits('title')
    await page.evaluate(() => {
      window.startState = sample.app.a.Land_cells.slice()
    })
    await press('shatter')
    await page.waitForFunction(() => !document.getElementById('blast-fire').disabled)
    const base = await advance(0)
    const backend = await page.evaluate(() => sample.scene.blast.device.backend)
    if (software) assert.equal(backend, 'raster')
    console.log(label, backend, 'start', base)
    await shot('ready')
    await fits('ready')
    await hit()
    await advance(12)
    await shot('fuse')
    const local = await advance(72)
    console.log(label, 'local', local)
    await shot('local')
    await fits('local')
    assert.ok(local[0] < base[0] && local[1] > 0 && local[2] === base[0] - local[0])
    assert.ok(local[5] <= 7)
    await press('blast-stop')
    assert.deepEqual(await advance(30), local)
    await press('blast-stop')
    await advance(182)
    await shot('crater')
    await press('blast-undo')
    assert.equal((await advance(0))[0], base[0])
    assert.ok(await equal())
    await press('blast-fire')
    const front = await advance(66)
    console.log(label, 'wave', front)
    assert.ok(front[0] < base[0] && front[1] > 0 && front[4] > 0 && front[5] <= 7)
    await shot('front')
    assert.deepEqual(await submissions(), [front[2], front[2]])
    await press('blast-stop')
    const angle = () => page.evaluate(() => sample.scene.blast.camera.rotation.y)
    const facing = await angle()
    if (touch && engine === chromium) {
      const session = await page.context().newCDPSession(page)
      for (const [type, points] of [
        ['touchStart', [{ x: w * 0.42, y: h * 0.47 }]],
        ['touchMove', [{ x: w * 0.63, y: h * 0.41 }]],
        ['touchEnd', []],
      ])
        await session.send('Input.dispatchTouchEvent', { type, touchPoints: points })
      await session.detach()
    } else {
      await page.mouse.move(w * 0.42, h * 0.47)
      await page.mouse.down()
      await page.mouse.move(w * 0.63, h * 0.41, { steps: 4 })
      await page.mouse.up()
    }
    const frozen = await advance(20)
    assert.equal(frozen[6], front[6])
    assert.equal(frozen[2], front[2])
    assert.notEqual(await angle(), facing)
    await press('blast-stop')
    await press('blast-mode')
    const middle = await advance(34)
    await shot('middle')
    assert.ok(middle[0] < front[0])
    await advance(30)
    await shot('wide')
    await press('blast-slow')
    const slowed = await advance(12)
    const next = await advance(12)
    assert.ok(Math.abs(next[6] - slowed[6] - 0.05) < 0.0001)
    await press('blast-slow')
    await advance(32)
    assert.deepEqual(await submissions(), [base[0], base[0]])
    await shot('all')
    const final = await advance(560)
    await shot('clear')
    await fits('clear')
    console.log(label, 'clear', final)
    assert.deepEqual(final.slice(0, 4), [0, 0, base[0], base[0]])
    assert.ok(
      await page.evaluate(
        () =>
          sample.app.a.Land_cells.every(x => x === 0) &&
          sample.app.a.Land_filled.every(x => x === 0),
      ),
    )
    await press('blast-fire')
    assert.ok((await advance(68))[1] > 0)
    if (options.includes('--fallback') && backend === 'webgl') {
      const prior = await submissions()
      assert.equal(prior[0], prior[1])
      const state = await advance(86, 0.027)
      assert.ok(state[1] > 0)
      assert.equal(await page.evaluate(() => sample.scene.blast.device.backend), 'raster')
      const after = await submissions()
      assert.equal(after[0], after[1])
      assert.ok(after[0] > prior[0])
      await shot('fallback')
    }
    await press('blast-out')
    assert.ok(await page.evaluate(() => !document.getElementById('blast-picture')?.offsetWidth))
    assert.ok(await equal())
    assert.equal(await page.evaluate(() => localStorage.getItem('skyloam.1.last')), null)
    await advance(0)
    await press('creative')
    await advance(1)
    await fits('creative')
    await shot('creative')
    await press('buildBlast')
    await hit()
    const built = await advance(84)
    assert.ok(built[1] > 0)
    await press('blast-keep')
    await advance(0)
    await shot('built')
    const changed = await page.evaluate(() => {
      window.edited = sample.app.a.Land_cells.slice()
      return sample.app.e.Land_solid.value
    })
    assert.ok(changed < base[0] && !(await equal()))
    await page.keyboard.press('z')
    await advance(0)
    assert.ok(await equal())
    await page.keyboard.press('x')
    await advance(0)
    assert.ok(
      await page.evaluate(() => sample.app.a.Land_cells.every((v, i) => v === window.edited[i])),
    )
    await press('buildBlast')
    await press('blast-fire')
    await advance(75)
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    assert.equal(await page.evaluate(() => localStorage.getItem('skyloam.1.free')), null)
    await press('blast-out')
    await advance(0)
    await press('stow')
    const download = page.waitForEvent('download')
    await press('export')
    const save = read(await (await download).path(), 'utf8')
    const vm = instantiate(compile(read('gallery/islands/sim.vey', 'utf8')))
    restore(vm, save)
    assert.equal(vm.exports.Land_solid.value, changed)
    assert.equal(vm.exports.Land_count(13), 3)
    assert.equal(vm.exports.pockets.value, 27)
    const saved = await page.evaluate(() => {
      const bytes = window.edited
      let out = ''
      for (let i = 0; i < bytes.length; i += 32768)
        out += String.fromCharCode(...bytes.subarray(i, i + 32768))
      return btoa(out)
    })
    assert.deepEqual(Buffer.from(vm.arrays.Land_cells), Buffer.from(saved, 'base64'))
    console.log(label, 'kept and exported', changed)
  } finally {
    await page.close()
  }
}
try {
  const layouts = [
    [1440, 900, false, false],
    [390, 844, true, true],
    [320, 568, true, true],
    [844, 390, true, true],
    [640, 360, false, true],
  ]
  for (const layout of options.includes('--phone')
    ? layouts.slice(1, 2)
    : options.includes('--one')
      ? layouts.slice(0, 1)
      : layouts)
    await run(...layout)
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
