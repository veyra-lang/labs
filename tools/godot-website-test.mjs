import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { verify } from '../bench/godot/verify.mjs'
const data = JSON.parse(read('results/godot.json'))
const rows = verify(data)
const base = process.argv[2] || 'http://127.0.0.1:42173/'
const out = '.tmp/visual-review/godot'
mkdirSync(out, { recursive: true })
for (const engine of [chromium, webkit]) {
  const b = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
    ]) {
      const tag = engine.name() + '-' + w
      const p = await b.newPage({
        viewport: { width: w, height: h },
        isMobile: w < 600,
        hasTouch: w < 600,
      })
      const errors = []
      p.on('pageerror', err => errors.push(err.message))
      p.on('console', m => {
        if (m.type() === 'error') errors.push(m.text().slice(-300))
      })
      p.setDefaultTimeout(7500)
      const get = s => p.locator(s)
      const click = el => (w < 600 ? el.tap() : el.click())
      const shot = async label => {
        await p.evaluate(() => document.fonts.ready)
        await p.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
      }
      await p.goto(base + 'benchmarks/godot.html')
      await get('#gd-result[data-answer]')
        .waitFor()
        .catch(async e => {
          await shot('failed')
          console.log(tag, errors, await get('#gd-result').textContent())
          throw e
        })
      await shot('top')
      const buttons = get('#gd-table button')
      assert.equal(await buttons.count(), 8)
      for (const mode of [2, 1]) {
        await click(get('[data-cost="' + mode + '"]'))
        for (let i = 0; i < rows.length; i++) {
          const info = rows[i]
          const button = buttons.nth(i)
          const lead = mode === 2 ? info.checked : info.ci
          const title = lead[0] > 1 ? 'Veyra' : lead[1] < 1 ? 'GDScript' : 'Too close'
          assert((await button.locator('.gd-fast').textContent()).startsWith(title))
          await click(button)
          assert(
            (await get('#gd-label').innerText()).includes(
              await button.locator('.gd-name').innerText(),
            ),
          )
          for (let k = 0; k < data.seeds.length; k++) {
            await get('#gd-seed').selectOption(String(k))
            assert.equal(
              await get('#gd-result').getAttribute('data-answer'),
              String(data.answers[k][i]),
            )
          }
          await click(get('#gd-run'))
          assert((await get('#gd-result').textContent()).includes('Matched Godot.'))
          assert(
            await get('#gd-canvas').evaluate(el => {
              const pixels = el.getContext('2d').getImageData(0, 0, el.width, el.height)
              const base = pixels.data[0]
              return pixels.data.some((v, i) => i % 4 === 0 && v !== base)
            }),
          )
          assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
          if (mode === 2 && [2, 5].includes(i)) {
            await get('#gd-case').evaluate(el => el.scrollIntoView())
            await shot(info.id)
          }
        }
      }
      await get('#gd-samples').evaluate(n => (n.parentElement.open = true))
      assert.equal(await get('#gd-samples p').count(), 3)
      assert.deepEqual(errors, [])
      console.log(tag, '64 checked answers, 16 row selections, both budgets, three timing series')
      await p.close()
    }
  } finally {
    await b.close()
  }
}
