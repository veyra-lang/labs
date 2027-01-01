// node tools/rover-debug-test.mjs --from=site [--webkit] [--shots=directory]
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { preview } from './rover-preview.mjs'
const flag = name => process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3)
const apple = process.argv.includes('--webkit'),
  shots = flag('shots')
if (shots) await mkdir(shots, { recursive: true })
let browser
const server = await preview({ site: flag('from'), lab: true })
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.setDefaultTimeout(17000)
  await p.goto(server.url)
  await firstDrive(p)
  const act = key =>
    p
      .locator('[data-act="' + key + '"]:visible')
      .first()
      .tap()
  await act('settings')
  await act('settings:audio')
  assert.equal(await p.locator('[data-act=sound-lab]').count(), 0)
  const label = p.locator('[data-diagnostics-entry]')
  const box = p.locator('dialog.debug-menu')
  for (let n = 0; n < 14; n++) await label.tap()
  assert.equal(await box.count(), 0)
  await label.tap()
  await box.waitFor()
  await p.waitForFunction(() => document.querySelector('[data-num=fps]')?.textContent !== '—')
  const sizes = [
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1366, 768],
  ]
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    for (const section of ['frame', 'network', 'controller', 'build']) {
      await box.locator('[data-page=' + section + ']').tap()
      const issues = await box.evaluate(n => {
        const b = n.getBoundingClientRect()
        return Array.from(n.querySelectorAll('button,.dg-panel,dd,output,dt'))
          .filter(e => {
            const r = e.getBoundingClientRect()
            return (
              r.width > 0 &&
              (r.left < -0.5 ||
                r.right > innerWidth + 0.5 ||
                e.scrollWidth > e.clientWidth + 2 ||
                (e.matches('button') &&
                  (r.bottom > b.bottom + 0.1 || r.top < b.top - 0.1 || r.height < 38)))
            )
          })
          .map(e => [
            e.className || e.tagName,
            e.textContent.slice(0, 22),
            e.scrollWidth,
            e.clientWidth,
          ])
      })
      assert.deepEqual(issues, [], section + ' at ' + width + ' ' + JSON.stringify(issues))
      if (section === 'controller') {
        await p.keyboard.down('ArrowUp')
        assert.equal(await box.locator('[data-pressed]').count(), 1)
        await p.keyboard.up('ArrowUp')
      }
      if (shots)
        await p.screenshot({ path: shots + '/' + section + '-' + width + '.jpg', quality: 92 })
    }
  }
  await box.locator('[data-page=frame]').tap()
  await box.locator('[data-freeze]').tap()
  const download = p.waitForEvent('download')
  await box.locator('[data-save]').tap()
  const data = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.ok(data.measurements.length > 0 && data.measurements.length <= 120)
  assert.ok(data.measurements.some(m => m.fps > 0 && m.cpu >= 0))
  assert.doesNotMatch(
    JSON.stringify(data),
    /key|message|player|\.com|avatar|tag|code|device|password|chat/i,
  )
  await act('sound-lab')
  await p.locator('dialog.sound-lab').waitFor()
  await p.locator('dialog.sound-lab [data-cmd=exit]').tap()
  await box.waitFor()
  await box.locator('[data-lock]').tap()
  await box.waitFor({ state: 'detached' })
  await label.tap()
  assert.equal(await box.count(), 0)
  assert.equal(await p.evaluate(() => rally.pack.debug.active), false)
  assert.deepEqual(errors, [])
  console.log('15 taps, 6 layouts, local counters, controls, Sound Lab, report, relock passed.')
} finally {
  await browser?.close()
  await server.close()
}
