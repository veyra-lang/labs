// UI regression for the inspector. Inspect all three actions inside the
// actual scroll pane on a short phone, a laptop, a tablet and a desktop.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, writeFileSync as write } from 'node:fs'
import { strict as assert } from 'node:assert'
const before = process.argv.includes('--before')
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/visual-review/control/' + (before ? 'before' : 'after')
mkdirSync(out, { recursive: true })
const report = []
for (const driver of [chromium, webkit]) {
  const browser = await driver.launch({ headless: true })
  try {
    for (const [width, height] of [
      [1280, 720],
      [320, 568],
      [390, 844],
      [844, 390],
      [1024, 768],
      [1440, 900],
    ]) {
      const touch = width < 1000
      for (const legacy of [false, true]) {
        const tag = driver.name() + '-' + width + (legacy ? '-legacy' : '-direct')
        const p = await browser.newPage({
          viewport: { width, height },
          hasTouch: touch,
          isMobile: touch,
          deviceScaleFactor: width === 1280 || width === 320 ? 2 : 1,
        })
        p.setDefaultTimeout(7500)
        const click = key => (touch ? p.locator(key).tap() : p.locator(key).click())
        const issues = []
        p.on('pageerror', e => issues.push(e.message))
        const row = p.locator('#properties .block.actions')
        try {
          await p.goto(base + 'studio/index.html#orchard' + (legacy ? '/en' : ''))
          await p.locator('#canvas canvas').waitFor({ state: 'attached' })
          await p.evaluate(() => document.fonts.ready)
          if (!(await p.locator('[data-node=grove]').isVisible()))
            await click('#mobileTabs [data-pane=tree]')
          await click('[data-node=grove]')
          if (!(await row.isVisible())) await click('#mobileTabs [data-pane=properties]')
          await row.waitFor()
          await row.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
          const metrics = await row.evaluate(el => {
            const pane = el.getBoundingClientRect()
            return [...el.querySelectorAll('button')].map(button => {
              const rect = button.getBoundingClientRect(),
                icon = button.querySelector('svg').getBoundingClientRect()
              return {
                label: button.innerText,
                left: rect.x - pane.x,
                y: rect.y - pane.y,
                height: rect.height,
                width: rect.width,
                right: pane.right - rect.right,
                icon: icon.y - pane.y,
                clipped:
                  button.scrollWidth > button.clientWidth + 1 ||
                  button.scrollHeight > button.clientHeight + 1,
              }
            })
          })
          report.push({ tag, metrics })
          assert.equal(metrics.length, 3)
          if (width === 1280 || width === 320 || width === 844) {
            await row.screenshot({ path: out + '/' + tag + '-actions.png' })
            await p.screenshot({ path: out + '/' + tag + '.png' })
          }
          if (!before) {
            const line = metrics[0]
            for (const entry of metrics) {
              assert.equal(entry.y, line.y, tag)
              assert.equal(entry.height, line.height, tag)
              assert(Math.abs(entry.icon - line.icon) < 0.6, tag)
              assert(
                entry.height >= 44 && entry.width >= 44 && !entry.clipped && entry.right >= -1,
                tag,
              )
            }
            await click('#act-save')
            assert(await p.locator('#message').isVisible())
            await click('#act-clone')
            await click('#act-delete')
            if (!(await p.locator('#objects').isVisible()))
              await click('#mobileTabs [data-pane=tree]')
            assert.equal(await p.locator('[data-node]').count(), 22, tag)
          }
          assert.deepEqual(issues, [])
          console.log(tag, metrics.map(b => b.y + '/' + b.height).join(' '))
        } catch (error) {
          console.error(tag, issues)
          await p.screenshot({ path: out + '/' + tag + '-failed.png' })
          throw error
        } finally {
          await p.close()
        }
      }
    }
  } finally {
    await browser.close()
  }
}
write(out + '/inspector.json', JSON.stringify(report, null, 2) + '\n')
