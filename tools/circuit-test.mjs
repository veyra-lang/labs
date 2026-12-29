// An independent click-through on the actual gallery page. A downloaded
// schedule, a viewport change and a failed import must preserve the trace.
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright-core'

const src = process.argv.find(s => s.startsWith('http')) ?? 'http://127.0.0.1:42173/'
const out = '.tmp/visual-review/circuit'
mkdirSync(out, { recursive: true })
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
      [568, 320],
    ]) {
      const mobile = w < 680
      const tag = engine.name() + '-' + w
      const page = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: mobile,
        hasTouch: mobile,
        locale: mobile ? 'de-DE' : 'en-US',
        acceptDownloads: true,
      })
      const get = id => page.locator('#' + id)
      const press = async id => (mobile ? get(id).tap() : get(id).click())
      const file = async id => {
        const [download] = await Promise.all([page.waitForEvent('download'), press(id)])
        return read(await download.path())
      }
      const expect = async bytes =>
        assert.ok((await get('delivered').innerText()).includes(bytes), tag + ' ' + bytes)
      const send = async data => {
        const [dialog] = await Promise.all([page.waitForEvent('filechooser'), press('open')])
        await dialog.setFiles({ name: 'queue.json', buffer: data, mimeType: 'application/json' })
      }
      const errors = []
      page.setDefaultTimeout(7500)
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', e => {
        if (e.type() === 'error') errors.push(e.text())
      })
      await page.context().route(/^https?:/, r => {
        if (r.request().url().startsWith(src)) return r.continue()
        errors.push('unexpected external request')
        return r.abort()
      })
      await page.addInitScript({ content: axe })
      await page.addInitScript(() => {
        Object.defineProperty(window, 'AudioContext', {
          get() {
            throw Error('Unexpected request for audio')
          },
        })
      })
      const inspect = async name => {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: join(out, tag + '-' + name + '.png') })
        const cut = await page.evaluate(() => {
          const result = []
          for (const el of [
            document.documentElement,
            document.getElementById('extra'),
            ...document.querySelectorAll('#machine,#bus-transport,button,select,#change'),
          ]) {
            if (el.clientWidth && el.scrollWidth > el.clientWidth + 1)
              result.push([el.id || el.nodeName, el.clientWidth, el.scrollWidth])
          }
          return result
        })
        assert.deepEqual(cut, [], tag + ' ' + name + ' ' + JSON.stringify(cut))
      }
      try {
        await page.goto(src + 'd/loop/index.html' + (mobile ? '?lang=zz' : ''))
        await get('apply').waitFor()
        await inspect('start')
        await expect('22 / 45')
        if (!mobile) {
          const b = await get('bus-display').boundingBox()
          const dx = (b.width - 100 - 18) / 64
          const x = b.x + 100 + dx * 4
          const y = b.y + 44 + (b.height - 44 - 25) / 8
          await page.mouse.move(x, y)
          await page.mouse.down()
          await page.mouse.move(x - dx, y, { steps: 5 })
          await page.mouse.up()
          assert.equal(await get('start').inputValue(), '1')
        } else {
          await press('earlier')
        }
        await press('undo')
        assert.equal(await get('start').inputValue(), '2')
        await press('preview')
        await inspect('preview')
        await press('apply')
        await expect('45 / 45')
        await get('unit').selectOption('100')
        const good = await file('save')
        const data = JSON.parse(good)
        assert.deepEqual(data.starts, [1, 7, 16, 27, 31, 44, 51, 57])
        assert.equal(data.unit, 100)
        const trace = await file('export')
        write(join(out, tag + '.vcd'), trace)
        write(join(out, tag + '.json'), good)
        assert.match(trace.toString(), /\$timescale 100 ns \$end/)
        assert.doesNotMatch(trace.toString(), /^1d$/m)
        await page.setViewportSize({ width: w + 20, height: h + 20 })
        assert.equal(await page.locator('html').getAttribute('lang'), 'en')
        await inspect('resized')
        await page.setViewportSize({ width: w, height: h })
        await expect('45 / 45')
        assert.deepEqual(await file('export'), trace)
        await press('undo')
        await expect('22 / 45')
        await get('pattern').selectOption('3')
        assert.ok(await get('apply').isDisabled())
        await inspect('pinned')
        if (mobile) await page.tap('#tickets button:nth-child(2)')
        else await page.click('#tickets button:nth-child(2)')
        await press('pin')
        await press('apply')
        await expect('63 / 63')
        await inspect('solved')
        await send(good)
        await get('delivered').filter({ hasText: '45 / 45' }).waitFor()
        await send(
          Buffer.from(JSON.stringify({ ...data, starts: [1000, ...data.starts.slice(1)] })),
        )
        await get('message').waitFor()
        assert.deepEqual(await file('save'), good)
        await get('pattern').selectOption('2')
        await inspect('queue')
        const violations = await page.evaluate(async () =>
          (
            await window.axe.run('#machine', {
              runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
            })
          ).violations.map(v => [v.id, v.nodes.slice(0, 7).map(n => n.target)]),
        )
        assert.deepEqual(violations, [], tag)
        await press('apply')
        await expect('61 / 61')
        await get('pattern').selectOption('1')
        await press('apply')
        await expect('57 / 57')
        assert.deepEqual(errors, [])
        console.log(tag, '4 plans, 6 wires, JSON, VCD, undo, viewport change and invalid file')
      } catch (error) {
        await page.screenshot({ path: join(out, tag + '-error.png') })
        console.log(tag, errors)
        throw error
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
}
