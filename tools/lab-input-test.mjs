import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const dir = fileURLToPath(new URL('../.tmp/lab/', import.meta.url))
mkdirSync(dir, { recursive: true })
const source = read('node_modules/axe-core/axe.min.js', 'utf8')
const url = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
for (const driver of [chromium, webkit]) {
  const browser = await driver.launch({ headless: true })
  try {
    for (const width of [1440, 390, 320]) {
      const small = width !== 1440
      const tag = driver.name() + '-' + width
      const ctx = await browser.newContext({
        hasTouch: small,
        isMobile: small,
        viewport: { width, height: width === 320 ? 568 : small ? 844 : 944 },
      })
      const p = await ctx.newPage()
      const issues = []
      p.on('pageerror', e => issues.push(e.message))
      p.setDefaultTimeout(7500)
      const id = name => p.locator('#' + name)
      const click = val => (small ? id(val).tap() : id(val).click())
      const settle = () => p.waitForFunction(() => !document.getElementById('execute').disabled)
      await p.goto(url + 'lab/index.html#hello')
      await p.evaluate(() => document.fonts.ready)
      assert.equal(await id('actual-result').textContent(), '385')
      assert.equal(await id('point').inputValue(), '10')
      assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
      if (small) {
        const cramped = await p
          .locator('.toolrow button:visible')
          .evaluateAll(nodes =>
            nodes.filter(n => n.offsetHeight < 44 || n.offsetWidth < 42).map(n => n.id),
          )
        assert.deepEqual(cramped, [])
        await click('jump-to-result')
      }
      const box = await id('distribution').boundingBox()
      const at = box.x + box.width * (5.5 / 15)
      if (small) await p.touchscreen.tap(at, box.y + box.height * 0.52)
      else await p.mouse.click(at, box.y + box.height * 0.52)
      assert.equal(await id('actual-result').textContent(), '55')
      await id('inspector').screenshot({ path: dir + tag + '-values.png' })
      if (driver === chromium) {
        await p.evaluate(source)
        const audit = await p.evaluate(async () =>
          (
            await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
          ).violations.map(v => [v.id, v.nodes[0].target]),
        )
        assert.deepEqual(audit, [])
      }
      await click('trace-point')
      await p.locator('#recording[open]').waitFor()
      assert.equal(await id('args').inputValue(), '5')
      await p.keyboard.press('Escape')
      await p.locator('#recording[open]').waitFor({ state: 'detached' })
      await click('explore-inputs')
      await settle()
      assert.equal(await id('actual-result').textContent(), '55')
      assert.match(await id('origin').textContent(), /Local/)
      const [data] = await Promise.all([p.waitForEvent('download'), click('save-grid')])
      const file = JSON.parse(read(await data.path()))
      assert.equal(file.points[file.selected].result, 55)
      assert.equal(file.points.length, 11)
      await click('pin-value')
      await settle()
      assert.match(await id('editor').inputValue(), /assert main\(5\) == 55/)
      assert.equal(await id('status').textContent(), '2 tests passed')
      await id('editor').fill('pub fn main(n: int = 3) -> int = n * n')
      assert(await id('explore').isHidden())
      await click('explore-inputs')
      await settle()
      // The argument selected during Trace survives a source edit.
      assert.equal(await id('actual-result').textContent(), '25')
      await id('args').fill('')
      await click('explore-inputs')
      await settle()
      assert.equal(await id('actual-result').textContent(), '9')
      await p.locator('#range-options summary').click()
      await id('range-from').fill('-3')
      await id('range-to').fill('3')
      await p.locator('#range-form button').click()
      await settle()
      assert.equal(await id('smallest').textContent(), '-3')
      assert.equal(await id('plot-summary').textContent(), '7 calls')
      await p.goto(url + 'lab/index.html#debug')
      await id('actual-result').filter({ hasText: 'Stopped' }).waitFor()
      assert.match(await id('point-note').textContent(), /Index 8/)
      assert(await id('pin-value').isHidden())
      await id('point').focus()
      await p.keyboard.press('ArrowLeft')
      assert.equal(await id('actual-result').textContent(), '36')
      await click('run-point')
      await settle()
      assert.match(await id('status').textContent(), /36/)
      assert.deepEqual(issues, [])
      console.log(tag, 'range, export, trace, test and error recovery')
      await ctx.close()
    }
  } finally {
    await browser.close()
  }
}
