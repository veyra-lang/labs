import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync as read } from 'node:fs'

const output = '.tmp/torch'
mkdirSync(output, { recursive: true })
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [width, height] of [
      [1440, 900],
      [950, 800],
      [390, 844],
      [320, 568],
    ]) {
      const touch = width < 500
      const page = await browser.newPage({
        viewport: { width, height },
        isMobile: touch,
        hasTouch: touch,
      })
      const errors = []
      page.setDefaultTimeout(7500)
      page.on('pageerror', m => errors.push(m.message))
      await page.goto(base + 'guide/voxels.html#place-a-torch')
      await page.evaluate(() => document.fonts.ready)
      const root = page.locator('#place-a-torch')
      const click = async locator => (touch ? locator.tap() : locator.click())
      const act = text => click(root.getByRole('button', { name: text, exact: true }))
      const shot = async label =>
        root
          .locator('.run-view')
          .screenshot({ path: output + '/' + engine.name() + '-' + width + '-' + label + '.png' })
      await act('Run main()')
      await root.locator('.run-view').waitFor()
      const status = async m =>
        assert.equal(
          await root
            .locator('[aria-live="polite"].viz-status,.viz-body p:first-of-type')
            .first()
            .textContent(),
          m,
        )
      const pos = (x, y, z) => status('Torch at (' + [x, y, z].join(', ') + ')')
      await pos(3, 2, 4)
      assert.match(await root.locator('output').textContent(), /height y = 2/)
      await shot('top')
      await act('On the side')
      await pos(4, 1, 4)
      await shot('side')
      const saved = page.waitForEvent('download')
      await act('Save data')
      const state = JSON.parse(read(await (await saved).path(), 'utf8'))
      assert.deepEqual(state.torch.at, [4, 1, 4])
      assert.equal(state.cells[4 + 16 * (4 + 16)], state.materials.indexOf('torch'))
      assert.equal(state.cells.filter(v => v === state.materials.indexOf('torch')).length, 1)
      await act('Remove torch')
      await status('The torch is out')
      await shot('removed')
      const canvas = root.locator('canvas')
      const box = await canvas.boundingBox()
      await canvas.scrollIntoViewIfNeeded()
      const choose = { position: { x: box.width * 0.5, y: box.height * 0.48 } }
      if (touch) await canvas.tap(choose)
      else await canvas.click(choose)
      assert.match(await root.locator('.viz-body p').first().textContent(), /^Torch at/)
      await act('Turn left')
      await act('On top')
      await pos(3, 2, 4)
      await act('Turn right')
      await act('Close')
      assert.equal(await root.locator('.run-view').count(), 0)
      await act('Run main()')
      await root.locator('.run-view').waitFor()
      await pos(3, 2, 4)
      assert.deepEqual(errors, [])
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      )
      console.log(engine.name(), width, 'top, side, download, remove, face and rerun passed')
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
