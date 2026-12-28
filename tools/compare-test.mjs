// Check the public programs, the displayed result and the data behind each plot.
import { readFileSync as read, mkdirSync } from 'node:fs'
import { chromium, webkit } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { load } from '../src/index.mjs'
import { samples, languages, extensions } from '../web/site/examples.mjs'
import { runData } from '../web/runs/data.mjs'
const out = '.tmp/visual-review/compare'
mkdirSync(out, { recursive: true })
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const normal = x =>
  JSON.parse(JSON.stringify(x, (_, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)))
for (const browserType of [chromium, webkit]) {
  const browser = await browserType.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
    ]) {
      const touch = w < 600
      const tag = browserType.name() + '-' + w
      const p = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: touch,
        hasTouch: touch,
        acceptDownloads: true,
        reducedMotion: 'reduce',
      })
      const errors = []
      p.on('pageerror', e => errors.push(e.message.slice(0, 320)))
      p.on('console', m => {
        if (m.type() === 'error') errors.push(m.text().slice(-300))
      })
      p.setDefaultTimeout(7400)
      const $ = s => p.locator(s)
      const press = async el => (touch ? el.tap() : el.click())
      const photo = async key => p.screenshot({ path: out + '/' + tag + '-' + key + '.png' })
      const view = $('#compare-view')
      const download = async b => {
        const d = p.waitForEvent('download')
        await press(b)
        return read(await (await d).path())
      }
      await p.goto(base + 'index.html#compare/switches/TypeScript')
      await p.evaluate(() => document.fonts.ready)
      try {
        assert.equal(await $('#second .snippet-top > span').first().textContent(), 'TypeScript')
        await photo('start')
        for (const [i, s] of samples.entries()) {
          if (touch) await $('#choose-example').selectOption(String(i))
          else await press($('[data-case="' + i + '"]'))
          await press($('#execute'))
          await view.locator('canvas').waitFor()
          assert.match(await $('#answer').textContent(), new RegExp('→ ' + s.result + ' '))
          await view.scrollIntoViewIfNeeded()
          await photo(s.id)
          assert.equal(
            await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
          )
          for (const lang of languages) {
            await press($('[data-lang="' + lang + '"]'))
            assert.equal((await $('#second code').textContent()).trim(), s[lang].trim())
            assert.equal(
              await $('#download-other').getAttribute('href'),
              'compare/' + s.id + '/main.' + extensions[lang],
            )
            assert(await view.isVisible())
          }
          const vm = load(s.Veyra)
          const result = vm.call('main')
          const data = await download(view.getByRole('button', { name: 'Save data' }))
          assert.deepEqual(JSON.parse(data), normal(runData(vm, s.id, result)))
          if (s.id === 'quarry') {
            const c = view.locator('canvas')
            await c.scrollIntoViewIfNeeded()
            const box = await c.boundingBox()
            const options = { position: { x: box.width * 0.5, y: box.height * 0.32 } }
            if (touch) await c.tap(options)
            else await c.click(options)
            const mined = JSON.parse(
              await download(view.getByRole('button', { name: 'Save data' })),
            )
            const before = JSON.parse(data)
            const idx = before.cells.findIndex((v, i) => mined.cells[i] !== v)
            assert(idx >= 0 && mined.cells[idx] === 0)
            const next = vm.call('mine', idx % 15, Math.floor(idx / 165), Math.floor(idx / 15) % 11)
            assert.match(await $('#answer').textContent(), new RegExp('Now ' + next + ' faces'))
            await press(view.getByRole('button', { name: 'Undo' }))
            assert.deepEqual(
              JSON.parse(await download(view.getByRole('button', { name: 'Save data' }))),
              before,
            )
            await press(view.getByRole('button', { name: 'Turn right' }))
            await photo('mined')
          }
          if (s.id === 'switches') {
            const slider = view.locator('input[type=range]')
            await slider.press('Home')
            assert.match(await view.textContent(), /Pass 0 \//)
            await slider.press('End')
            assert.match(await view.textContent(), /4 of 4/)
            await press(view.getByRole('button', { name: 'Inspect switches 1 and 1' }))
            assert.match(await view.textContent(), /stay shut/)
          }
          await press(view.getByRole('button', { name: 'Close', exact: true }))
          assert(await view.isHidden())
          assert.deepEqual(errors, [], s.id)
          console.log(tag, s.id, result)
        }
      } catch (e) {
        await photo('failure')
        console.error(errors, await $('#answer').textContent())
        throw e
      }
      await p.close()
    }
  } finally {
    await browser.close()
  }
}
