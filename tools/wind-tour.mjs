// Play from the visible controls. No test hooks, clock or private game state.
import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { readVoyage } from '../gallery/islands/voyage-log.mjs'
import assert from 'node:assert/strict'
const args = process.argv.slice(2)
const root = args.find(x => x.startsWith('http')) || 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const errors = []
const source = compile(read('gallery/islands/sim.vey', 'utf8'))
mkdirSync('.tmp/roads', { recursive: true })
async function run(width, height) {
  const touch = width < 700,
    legacyLink = width === 320,
    tag = engine.name() + '-' + width
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(10500)
  page.on('pageerror', err => {
    errors.push(err.message)
    console.error(err.message)
  })
  page.on('console', m => {
    if (m.type() === 'error') console.log(m.text().slice(0, 200))
  })
  const snap = id => page.screenshot({ path: '.tmp/roads/' + tag + '-' + id + '.png' })
  const click = async id => {
    const el = page.locator('#' + id)
    if (touch) await el.tap()
    else await el.click()
  }
  const text = id => page.locator('#' + id).textContent()
  const wait = () =>
    page.evaluate(
      () =>
        new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  const cdp = touch && engine === chromium ? await page.context().newCDPSession(page) : null
  let held
  async function lift() {
    if (!held) return
    if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    else if (touch) await page.mouse.up()
    else await page.keyboard.up(held)
    held = null
  }
  async function steer(left) {
    const key = left ? 'a' : 'd'
    if (held === key) return
    await lift()
    if (!touch) await page.keyboard.down(key)
    else {
      const rect = await page.locator('#air-' + (left ? 'left' : 'right')).boundingBox()
      const x = rect.x + rect.width / 2,
        y = rect.y + rect.height / 2
      if (cdp)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y, id: 0 }],
        })
      else {
        await page.mouse.move(x, y)
        await page.mouse.down()
      }
    }
    held = key
  }
  try {
    await page.goto(root + 'd/islands/index.html' + (legacyLink ? '?lang=zz' : ''))
    await page.locator('#windRoad').waitFor()
    await wait()
    await snap('title')
    await click('windRoad')
    await page.locator('#wind-parts').waitFor()
    await wait()
    await snap('yard')
    for (let stage = 0; stage < 3; stage++) {
      if (stage === 1) {
        await click('wind-menu')
        await click('road-leave')
        await click('windRoad')
        await click('road-resume')
        await wait()
        assert.match(await text('port-name'), /^02/)
      }
      const ready = () => page.locator('#take-off').isEnabled()
      let actions = 0
      while (!(await ready())) {
        if (++actions > 22) throw Error('Hint cycle ' + stage + ' ' + (await text('wind-task')))
        if (stage || actions > 1) await click('next-part')
        await wait()
        const p = await page.locator('#wind-pin').evaluate(el => {
          const r = el.getBoundingClientRect()
          return [r.x, r.y, el.hidden]
        })
        assert.equal(p[2], false)
        if (touch) await page.touchscreen.tap(p[0], p[1])
        else await page.mouse.click(p[0], p[1])
        await wait()
      }
      if (!stage) {
        await click('undo-part')
        assert.equal(await ready(), false)
        await click('redo-part')
        assert.equal(await ready(), true)
        await click('seed-run')
        await wait()
        await snap('scout')
        await page.locator('#take-off').waitFor({ timeout: 30000 })
      }
      await snap('ready-' + stage)
      if (args.includes('--short')) return
      await click('take-off')
      const start = Date.now()
      let shot = false
      while (!(await page.locator('#road-paper').isVisible())) {
        if (Date.now() - start > 95000) throw Error('Long flight')
        const s = await text('wind-task')
        if (/left/i.test(s)) await steer(true)
        else if (/right/i.test(s)) await steer(false)
        else await lift()
        if (!shot && Date.now() - start > 900) {
          await snap('flight-' + stage)
          shot = true
        }
        await wait()
      }
      await lift()
      await snap('end-' + stage)
      console.log(tag, stage + 1, actions, await text('paper-title'), await text('paper-note'))
      await click('road-next')
    }
    await snap('finish')
    const download = page.waitForEvent('download')
    await click('road-export')
    const saved = await download
    assert.match(saved.suggestedFilename(), /skyloam-wind-902\.skyloam/)
    const json = read(await saved.path(), 'utf8')
    const vm = instantiate(source)
    assert.equal(readVoyage(vm, json).length, 3)
    assert.equal(vm.exports.voyage.value, 5)
    assert.match(await text('paper-note'), new RegExp('^' + vm.exports.delivered.value + ' '))
    console.log(tag, 'delivered', vm.exports.delivered.value, Buffer.byteLength(json), 'bytes')
    const summary = await text('paper-note')
    await click('road-watch')
    await wait()
    await page.locator('#road-watch').waitFor({ timeout: 130000 })
    assert.equal(await text('paper-note'), summary)
    await click('road-leave')
    page.once('dialog', dialog => dialog.accept())
    await page.locator('#file').setInputFiles({
      name: 'route.skyloam',
      mimeType: 'application/json',
      buffer: Buffer.from(json),
    })
    await page.locator('#road-watch').waitFor()
    assert.equal(await text('paper-note'), summary)
    console.log(tag, 'replay and import verified')
  } catch (error) {
    await snap('error')
    throw error
  } finally {
    await page.close()
  }
}
try {
  for (const [w, h] of [
    [1440, 860],
    [390, 844],
    [320, 568],
  ]) {
    if (args.some(a => /^\d+$/.test(a)) && !args.includes('' + w)) continue
    await run(w, h)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
