// node tools/rover-menu-test.mjs --from=site [--webkit] [--shots=directory]
// Check the sixth entry, whose presence depends on wear after an actual race.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const shots = arg('shots'),
  apple = process.argv.includes('--webkit')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  for (const mobile of [false, true]) {
    const sizes = mobile
      ? [
          [390, 844],
          [320, 568],
          [568, 320],
          [667, 375],
          [812, 380],
          [844, 390],
          [926, 428],
          [932, 464],
          [950, 480],
          [1024, 768],
          [768, 1024],
        ]
      : [
          [1728, 1001],
          [1366, 768],
          [1280, 720],
          [1024, 600],
          [950, 950],
          [941, 949],
          [1800, 640],
          [990, 530],
          [820, 485],
          [540, 540],
          [800, 800],
        ]
    const page = await browser.newPage({
      isMobile: mobile,
      hasTouch: mobile,
      viewport: { width: sizes[0][0], height: sizes[0][1] },
      deviceScaleFactor: 1,
    })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(server.url)
    await firstDrive(page)
    await page.evaluate(() => {
      const { garage } = rally.pack
      garage.own.damage = { lost: ['lid'], bent: [], hits: [] }
      garage.keep()
    })
    await page.locator('[data-act=garage]:visible').first().click()
    await page.locator('.menu [data-act=repair]').waitFor()
    const issues = []
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction(
        ([w, h]) => rally.pack.perf.view.w === w && rally.pack.perf.view.h === h,
        [width, height],
      )
      await page.evaluate(
        () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      )
      const details = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll('.menu .nav-stack button'))
        const rect = n => n.getBoundingClientRect()
        const foot = rect(document.querySelector('.footer'))
        const head = rect(document.querySelector('.top .return'))
        return items.map(n => {
          const b = rect(n)
          const center = document
            .elementFromPoint(b.left + b.width * 0.47, b.top + b.height / 2)
            ?.closest('button')
          // The slanted pseudo-element intentionally protrudes; inspect
          // the text and icons themselves, not its scrollable ink overflow.
          let extra = 0
          for (const child of n.childNodes) {
            if (child.nodeType === 1 && getComputedStyle(child).opacity === '0') continue
            const range = document.createRange()
            range.selectNode(child)
            const r = range.getBoundingClientRect()
            if (r.width)
              extra = Math.max(
                extra,
                r.right - b.right,
                r.bottom - b.bottom,
                b.left - r.left,
                b.top - r.top,
              )
          }
          return {
            act: n.dataset.act,
            x: b.left,
            y: b.top,
            w: b.width,
            h: b.height,
            right: b.right,
            inset: foot.top - b.bottom,
            above: b.top - head.bottom,
            extra,
            hit: center === n,
          }
        })
      })
      for (const d of details)
        if (
          d.inset < 1 ||
          d.above < 0 ||
          d.extra > 1 ||
          !d.hit ||
          d.x < 0 ||
          d.right > width ||
          d.h < (mobile ? 43 : 20)
        )
          issues.push({ width, height, ...d })
      if (!mobile) {
        const [up, rover, modules] = details
        const x = rover.x + rover.w * 0.44
        await page.mouse.move(x, rover.y + rover.h / 2)
        const selected = () => page.locator('.menu .nav-choice.main').getAttribute('data-act')
        assert.equal(await selected(), 'rover')
        await page.mouse.move(x, (rover.y + rover.h + modules.y) * 0.5)
        if (modules.y - rover.y - rover.h > 1) assert.equal(await selected(), 'rover')
        await page.mouse.move(x, modules.y + modules.h / 2)
        assert.equal(await selected(), 'modules')
        const after = await page.locator('[data-act=upgrades]').first().boundingBox()
        assert.ok(Math.abs(after.height - up.h) < 0.5, 'No height change during hover')
        await page.locator('.nav-stack [data-act=modules]').focus()
        await page.keyboard.press('ArrowDown')
        assert.equal(await selected(), 'paint')
      }
      if (shots)
        await page.screenshot({
          path: shots + '/' + (mobile ? 'touch' : 'mouse') + '-' + width + '.jpg',
          quality: 88,
        })
    }
    assert.deepEqual(issues, [])
    assert.deepEqual(errors, [])
    await page.locator('[data-act=rover]:visible').first().click()
    const tab = page.locator('[role=tab][data-act="rover-tab:showroom"]')
    assert.equal(await tab.innerText().then(text => text.toLowerCase()), 'shop')
    await tab.click()
    assert.ok(await page.locator('[aria-label=Shop]').first().isVisible())
    console.log(mobile ? 'Touch' : 'Desktop', sizes.length, 'layouts checked')
    if (!mobile) {
      await page.locator('[data-act=garage]:visible').first().click()
      await page.locator('[data-act=home]:visible').first().click()
      await page.locator('.race-now').first().click()
      await page.waitForFunction(() => rally.screen === 'race')
      await page.locator('[data-act=pause]').click()
      const list = page.locator('.menu .nav-choice')
      await list.first().waitFor()
      for (const [w, h] of [
        [1280, 720],
        [941, 949],
        [820, 485],
      ]) {
        await page.setViewportSize({ width: w, height: h })
        const line = await list.evaluateAll(nodes => nodes.map(n => n.dataset.act))
        assert.ok(line.length >= 4)
        const active = async i => {
          const stated = await list.evaluateAll(nodes =>
            nodes.map(n => [
              n.classList.contains('main'),
              getComputedStyle(n, '::before').backgroundColor,
            ]),
          )
          assert.equal(stated.filter(([hot]) => hot).length, 1)
          assert.equal(stated[i][0], true, 'Active pause row ' + line[i])
          assert.equal(
            stated.filter(([, c]) => c === stated[i][1]).length,
            1,
            JSON.stringify(stated),
          )
        }
        await list.first().hover()
        await active(0)
        await list.first().focus()
        for (let i = 1; i < line.length; i++) {
          await page.keyboard.press('ArrowDown')
          await active(i)
        }
        for (let i = line.length - 2; i >= 0; i--) {
          await page.evaluate(() => rally.pack.step('up'))
          await active(i)
        }
        const b = await list.nth(2).boundingBox()
        await page.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2)
        await active(2)
        await page.keyboard.press('ArrowUp')
        await active(1)
        await page.mouse.move(b.x + b.width * 0.3 + 2, b.y + b.height / 2)
        await active(2)
        if (shots) await page.screenshot({ path: shots + '/pause-' + w + '.jpg' })
      }
    }
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
