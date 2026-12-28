import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
import { load } from '../src/index.mjs'
import { captureViews, viewsHTML } from '../src/views.mjs'
import { samples } from '../web/site/examples.mjs'
const out = '.tmp/visual-review/views'
mkdirSync(out, { recursive: true })
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const initial = read('examples/radar.vey', 'utf8')
const vm = load(initial, { fuel: 28000000 })
const score = vm.call('main')
const all = captureViews(vm)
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
      })
      const errors = []
      p.on('pageerror', err => errors.push(err.message.slice(-230)))
      p.on('console', m => {
        if (m.type() === 'error') errors.push(m.text().slice(-300))
      })
      p.setDefaultTimeout(10500)
      const click = el => (touch ? el.tap() : el.click())
      const $ = s => p.locator(s)
      const panel = $('#declared-views')
      const download = async b => {
        const d = p.waitForEvent('download')
        await click(b)
        return read(await (await d).path())
      }
      const shot = async label => {
        await p.evaluate(() => document.fonts.ready)
        await p.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
      }
      const run = async () => {
        await click($('#execute'))
        await p.waitForFunction(() => !document.querySelector('#execute').disabled)
        return $('#status').innerText()
      }
      try {
        await p.goto(base + 'lab/index.html#radar')
        assert((await run()).includes(String(score)))
        await panel.locator('canvas').waitFor()
        assert.equal(await panel.locator('#kind option').count(), 4)
        for (const [i, v] of all.views.entries()) {
          await panel.locator('#kind').selectOption(String(i))
          await panel.scrollIntoViewIfNeeded()
          await shot(v.kind)
          await panel.locator('#range').press('End')
          assert((await panel.locator('#readout').innerText()).includes('[' + (v.count - 1) + ']'))
          const text = (await download(panel.locator('#csv')))
            .toString()
            .trim()
            .split('\r\n')
            .slice(1)
          assert.equal(text.length, v.count)
          for (const [i, row] of text.entries()) {
            const nums = row.split(',').map(Number)
            assert.equal(nums.shift(), v.indices[i])
            if (v.grid) {
              assert.equal(nums.shift(), i % v.grid.width)
              assert.equal(nums.shift(), Math.floor(i / v.grid.width))
            }
            for (const a of v.values) assert.equal(nums.shift(), a[i])
          }
          const png = await download(panel.locator('#png'))
          assert.equal(png.readUInt32BE(0), 0x89504e47)
          assert(png.readUInt32BE(16) >= w)
        }
        const report = await download(panel.locator('#report'))
        const saved = resolve(out, tag + '-offline.html')
        write(saved, report)
        await p.goto(pathToFileURL(saved).href)
        await $('main canvas').waitFor()
        await $('main #kind').selectOption('2')
        await $('main #range').press('End')
        assert.match(await $('main #readout').innerText(), /probes.x\[95\]/)
        await shot('offline')
        await p.goto(base + 'guide/views.html')
        const lesson = $('[data-example="views-1"]')
        await click(lesson.locator('.run-program'))
        await lesson.locator('.listing-view canvas').waitFor()
        await shot('article')
        await click(lesson.locator('.run-program'))
        assert.equal(await lesson.locator('.listing-view canvas').count(), 1)
        await p.goto(base + 'lab/index.html#traffic')
        let samplesBefore
        for (const [limit, answer] of [
          [120, 38],
          [150, 23],
          [192, 4],
          [224, 0],
        ]) {
          await $('#args').fill(limit + ' 731')
          const status = await run()
          assert(status.includes(String(answer)), status)
          await panel.locator('canvas').waitFor()
          assert.equal(await panel.locator('#kind option').count(), 3)
          if (limit === 120) {
            await panel.scrollIntoViewIfNeeded()
            await shot('traffic')
          }
          if (limit !== 120 && limit !== 224) continue
          const sets = []
          for (let index = 0; index < 3; index++) {
            await panel.locator('#kind').selectOption(String(index))
            sets.push(
              (await download(panel.locator('#csv')))
                .toString()
                .trim()
                .split(/\r?\n/)
                .slice(1)
                .map(s => Number(s.split(',')[1])),
            )
          }
          const [recent, arrivals, excess] = sets
          assert.equal(recent.length, 256)
          if (samplesBefore) assert.deepEqual(arrivals, samplesBefore)
          samplesBefore = arrivals
          for (let i = 0; i < 256; i++) {
            const sum = arrivals.slice(Math.max(0, i - 15), i + 1).reduce((a, b) => a + b, 0)
            assert.equal(recent[i], sum)
            assert.equal(excess[i], Math.max(0, sum - limit))
          }
          assert.equal(excess.filter(v => v > 0).length, answer)
          assert.equal(Math.max(...recent), 194)
        }
        await p.goto(base + 'lab/index.html#current')
        await run()
        assert.equal(await panel.locator('#kind option').count(), 2)
        await shot('path')
        await $('#editor').fill(
          'buffer h: int[9] view "Mini" = heatmap(h,3,3) pub fn main()->int {h[4]=91 return 91}',
        )
        assert(await panel.isHidden())
        assert.match(await run(), /91/)
        assert.match(await panel.locator('#readout').innerText(), /h\[4\] = 91/)
        await $('#editor').fill('buffer h:int[9] view "Broken"=heatmap(h,3,4) pub fn main()->int=0')
        assert.equal(await run(), 'Stopped')
        assert.match(await $('#out').innerText(), /V2408/)
        assert(await panel.isHidden())
        for (const sample of samples) {
          await p.goto(base + 'lab/index.html#' + sample.id)
          const status = await run()
          assert(status.includes(String(sample.result)), sample.id + ' ' + status)
          await $('#program-picture canvas').waitFor()
          await click($('#show-ts'))
          assert(p.url().endsWith('#ts-tour-' + sample.id))
          assert(await $('#program-picture').isHidden())
          await click($('#show-vey'))
          assert(p.url().endsWith('#' + sample.id))
        }
        assert.deepEqual(errors, [])
        const attack = await viewsHTML(
          captureViews(load('buffer h:int[1] view "</script><aside>test" = bars(h)')),
        )
        const inert = resolve(out, tag + '-inert.html')
        write(inert, attack)
        await p.goto(pathToFileURL(inert).href)
        await $('main canvas').waitFor()
        assert.equal(await $('aside').count(), 0)
        assert.match(await $('#kind').textContent(), /<aside>/)
        assert.deepEqual(errors, [])
        console.log(
          tag,
          score,
          '5 charts, 4 CSV and PNG pairs, offline report, edits, 10 diagrams and language pairs',
        )
      } catch (err) {
        await shot('failed')
        console.error(errors)
        throw err
      }
      await p.close()
    }
  } finally {
    await browser.close()
  }
}
