// Compare the text, actual result, compiler choice and output file separately.
import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { typescriptExamples } from '../web/lab/typescript.mjs'
import { checkSource } from '../packages/typescript/index.mjs'
import { listings } from '../web/lab/build.mjs'
const args = process.argv.slice(2)
const out = '.tmp/visual-review/ts'
mkdirSync(out, { recursive: true })
const base = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
    ]) {
      const touch = w < 600,
        tag = engine.name() + '-' + w
      const p = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: touch,
        hasTouch: touch,
        acceptDownloads: true,
        reducedMotion: 'reduce',
      })
      const errors = [],
        requests = []
      p.setDefaultTimeout(10500)
      p.on('pageerror', err => errors.push(err.message.slice(-320)))
      p.on('console', m => {
        if (m.type() === 'error') errors.push(m.text().slice(-300))
      })
      p.on('request', req => requests.push(req.url()))
      const $ = s => p.locator('#' + s)
      const click = el => (touch ? el.tap() : el.click())
      const shot = key => p.screenshot({ path: out + '/' + tag + '-' + key + '.png' })
      const command = async name => {
        await click($(name))
        await p.waitForFunction(() => !document.querySelector('#execute').disabled)
        return $('status').innerText()
      }
      let downloadedAt = -Infinity
      const download = async name => {
        // Avoid Chromium grouping a burst of 41 independent button clicks
        // into one automatic-download sequence on a fast local build.
        if (engine === chromium && !args.includes('--fast')) {
          const delay = 140 - (performance.now() - downloadedAt)
          if (delay > 0) await p.waitForTimeout(delay)
        }
        const pending = p.waitForEvent('download')
        await click($(name))
        const file = await pending
        assert.equal(await file.failure(), null)
        assert.equal(file.suggestedFilename(), 'module.mjs')
        downloadedAt = performance.now()
        return read(await file.path(), 'utf8')
      }
      const choose = async sample => {
        await $('example').selectOption(String(listings.findIndex(v => v.id === sample.id)))
      }
      try {
        await p.goto(base + 'lab/index.html#ts-simple')
        await p.evaluate(() => document.fonts.ready)
        await shot('start')
        assert.equal(await $('execute').innerText(), 'Compile')
        assert.equal(await $('example').locator('option').count(), typescriptExamples.length)
        assert(!requests.some(s => s.endsWith('ts-run.js') || s.endsWith('ts-check.js')))
        const cases = args.includes('--fast')
          ? typescriptExamples.filter(s =>
              ['ts-simple', 'ts-drift', 'ts-events', 'ts-tour-switches', 'ts-tour-julia'].includes(
                s.id,
              ),
            )
          : typescriptExamples
        for (const sample of cases) {
          await choose(sample)
          const source = await $('editor').inputValue()
          assert.equal(source, sample.source)
          const check = checkSource(source, 'module.ts', { readable: true })
          const status = await command('execute')
          assert.match(
            status,
            /^Compiled/,
            sample.id + ' ' + status + ' ' + (await $('out').textContent()).slice(0, 200),
          )
          assert.equal(await $('ts-result').isHidden(), true)
          const code = await $('out').textContent()
          assert.match(await $('ts-info').innerText(), check.ok ? /^Veyra/ : /^TypeScript/)
          if (check.ok) assert.equal(code, check.code)
          if (sample.id === 'ts-simple') {
            assert(!requests.some(s => s.endsWith('ts-run.js')))
            assert.equal(code.split('\n')[0], 'export function energy(speed, mass) {')
            await click($('ts-columns'))
            assert.equal(await $('out').textContent(), check.positioned)
            assert.equal(await download('ts-save'), check.positioned)
            await click($('ts-columns'))
          }
          if (!touch || ['ts-simple', 'ts-drift', 'ts-events'].includes(sample.id))
            assert.equal(await download('ts-save'), code)
          if (sample.id === 'ts-drift')
            assert.match(await $('ts-kernels').innerText(), /bytes of WebAssembly/)
          if (sample.id === 'ts-dependency')
            assert.match(await $('ts-kernels').innerText(), /Kept JavaScript/)
          const answer = await command('ts-run')
          const result = await $('ts-result').textContent()
          assert.match(answer, /^Run complete/, sample.id + ' ' + answer + ' ' + result)
          assert(result.includes(sample.expected), sample.id + ': ' + result.slice(0, 255))
          if (sample.id === 'ts-simple' || sample.id === 'ts-events' || sample.tour)
            await shot(sample.id)
          if (sample.tour) assert(await $('program-picture').isVisible(), sample.id)
          assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          assert.deepEqual(errors, [], sample.id)
          console.log(tag, sample.id, check.ok ? 'Veyra' : 'TS', sample.expected)
        }
        await choose(typescriptExamples[0])
        const set = text => $('editor').fill(text)
        await set('export const total: number = "wrong"')
        assert.equal(await command('execute'), 'Compilation failed')
        assert.match(await $('out').innerText(), /TSV2322/)
        assert(await $('ts-save').isDisabled())
        assert(await $('ts-result').isHidden())
        await shot('error')
        await set('export const value = typeof globalThis')
        await $('ts-engine').selectOption('official')
        await set(
          'export const flags = ["fetch","process","window","document","require","postMessage","WebSocket","indexedDB"].some(k => k in globalThis)',
        )
        assert.match(await command('ts-run'), /^Run complete/)
        assert.match(await $('ts-result').innerText(), /flags = false/)
        await set('export const n: number = "wrong"')
        assert.equal(await command('ts-run'), 'Compilation failed')
        assert.match(await $('out').innerText(), /TS2322/)
        await set('export const content = "<b>printed as text</b>"')
        assert.match(await command('ts-run'), /^Run complete/)
        assert.equal(await $('ts-result').locator('b').count(), 0)
        assert.match(await $('ts-result').innerText(), /printed as text/)
        await set('export const n = await Promise.resolve(21 * 2)')
        assert.match(await command('ts-run'), /^Run complete/)
        assert.match(await $('ts-result').innerText(), /n = 42/)
        await set('throw new Error("planned failure")')
        assert.equal(await command('ts-run'), 'Execution stopped')
        assert.match(await $('ts-result').innerText(), /planned failure/)
        await set('while (true) {}')
        assert.equal(await command('ts-run'), 'Execution stopped')
        assert.match(await $('ts-result').innerText(), /limit|interrupt/i)
        await set('export const bytes = new Uint8Array(64 * 1024 * 1024)')
        assert.equal(await command('ts-run'), 'Execution stopped')
        await set('export const n=1')
        await $('ts-engine').selectOption('auto')
        await set('while (true) {}')
        await click($('ts-run'))
        await click($('cancel'))
        assert.equal(await $('status').innerText(), 'Cancelled')
        await set('export const n = 6 * 7')
        assert.match(await command('ts-run'), /^Run complete/)
        assert.match(await $('ts-result').innerText(), /n = 42/)
        await set('export const n = 8 * 8')
        assert(await $('ts-result').isHidden())
        assert.equal(await $('out').textContent(), '')
        assert(await $('ts-save').isDisabled())
        await click($('show-vey'))
        assert.equal(await $('execute').innerText(), 'Run')
        assert(await $('ts-run').isHidden())
        assert.deepEqual(errors, [])
        const elsewhere = requests.filter(
          u => !u.startsWith(base) && !u.startsWith('blob:') && !u.startsWith('data:'),
        )
        assert.deepEqual(elsewhere, [])
        console.log(tag, 'diagnostics, interruption, heap, output and isolation checks passed')
      } catch (e) {
        await shot('failed')
        console.error(
          errors,
          await $('status').textContent(),
          await $('ts-info').textContent(),
          (await $('ts-result').textContent()).slice(0, 200),
        )
        throw e
      }
      await p.close()
    }
  } finally {
    await browser.close()
  }
}
