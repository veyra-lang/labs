// Local build only. Verify the icon, price/lock and label on every module.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { moduleOf } from '../web/rover-pack/modules.mjs'
import { preview } from './rover-preview.mjs'
const arg = name => process.argv.find(s => s.startsWith('--' + name + '='))?.split('=')[1]
const apple = process.argv.includes('--webkit')
const dir = arg('shots')
if (dir) await mkdir(dir, { recursive: true })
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
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.goto(server.url)
  await firstDrive(p)
  await p.evaluate(() => {
    rally.profile.credits = 720
    rally.pack.garage.keep()
  })
  const act = a =>
    p
      .locator('[data-act="' + a + '"]:visible')
      .first()
      .tap()
  await act('garage')
  await act('modules')
  await p.locator('.chip-rack button').first().waitFor()
  const check = async name => {
    await p.evaluate(async () => {
      await document.fonts.ready
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))
    })
    const problems = await p.evaluate(() => {
      const bad = []
      const panel = document.querySelector('.tuning')
      if (panel.scrollWidth > panel.clientWidth + 2 || panel.scrollHeight > panel.clientHeight + 2)
        bad.push('dialog')
      for (const b of panel.querySelectorAll('.chip-rack button')) {
        const r = b.getBoundingClientRect()
        for (const part of b.children) {
          const c = part.getBoundingClientRect()
          if (
            c.left < r.left + 1 ||
            c.right > r.right - 1 ||
            c.bottom > r.bottom - 1 ||
            c.top < r.top + 1 ||
            part.scrollWidth > part.clientWidth + 2
          )
            bad.push([b.dataset.module, part.tagName, Math.round(r.width), Math.round(r.height)])
        }
      }
      for (const part of panel.querySelectorAll(
        'footer button,.chip-spec,.chip-rack,.module-layout',
      ))
        if (part.scrollWidth > part.clientWidth + 2) bad.push(part.className)
      const selected = panel.querySelector('button[aria-pressed=true]').getBoundingClientRect()
      const rack = panel.querySelector('.chip-rack').getBoundingClientRect()
      if (selected.bottom > rack.bottom + 1 || selected.top < rack.top - 1)
        bad.push('selected module clipped')
      const action = panel.querySelector('footer button').getBoundingClientRect()
      if (action.height < 44 || action.bottom > innerHeight) bad.push('action')
      return bad
    })
    if (dir) await p.screenshot({ path: dir + '/' + name + '.jpg', quality: 92 })
    if (problems.length) errors.push([name, problems])
  }
  const button = p.locator('.tuning [data-fit]')
  const pick = id => p.locator('[data-module="' + id + '"]').tap()
  assert.match(await button.textContent(), /Buy & Equip/)
  for (const [width, height] of [
    [1728, 1007],
    [1280, 720],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
    [375, 667],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(w => rally.pack.perf.view.w === w, width)
    await pick('launch')
    await check('buy-' + width)
    await pick('tour')
    assert.ok(await button.isDisabled())
    await check('goal-' + width)
  }
  await pick('launch')
  const price = moduleOf('launch').price
  assert.equal(await button.locator('.money').textContent(), String(price))
  await button.tap()
  assert.equal(await p.evaluate(() => rally.profile.credits), 720 - price)
  await check('equipped')
  await button.tap()
  await button.tap()
  assert.equal(await p.evaluate(() => rally.profile.credits), 720 - price)
  assert.deepEqual(errors, [])
  console.log('9 sizes, 10 modules, purchase, locks, equip and re-equip OK')
} finally {
  await browser?.close()
  await server.close()
}
