// Check the public controls and exported bytes against the scalar program
// and an independent correlation. No private hooks or injected timers.
import { chromium, webkit, firefox } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { instantiate, load } from '../src/index.mjs'
const out = '.tmp/visual-review/offsets'
mkdirSync(out, { recursive: true })
const root = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const source = read('examples/offsets.vey', 'utf8')
const vm = load(source, { optimize: false, simd: false })
const median = a => (a.sort((x, y) => x - y)[7] + a[8]) / 2
const local = path => read('docs/guide/programs/offsets/' + path)
const modes = ['grouped', 'scalar']
const builds = ['offsets', 'scalar'].map(name => instantiate(local(name + '.wasm')))
assert.equal(local('offsets.vey').toString().trim(), source.trim())
assert(builds[0].manifest.optimizations.some(o => o.kind === 'f64x2-offsets'))
assert(!builds[1].manifest.optimizations.some(o => o.kind === 'f64x2-offsets'))

for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
    ]) {
      const touch = w < 500
      const page = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: touch && engine !== firefox,
        hasTouch: touch,
        acceptDownloads: true,
        reducedMotion: 'reduce',
      })
      const tag = engine.name() + '-' + w
      const collector = []
      page.on('pageerror', e => collector.push(e.message))
      const el = name => page.locator('#lag-' + name)
      const panel = page.locator('#detector')
      const click = key => (touch ? el(key).tap() : el(key).click())
      const shot = async label => panel.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
      let files = 0,
        comparisons = 0
      const verify = async (delay, signal, seed, measured = false) => {
        const p = page.waitForEvent('download')
        await click('save')
        const d = await p
        const record = JSON.parse(read(await d.path()))
        assert.equal(d.suggestedFilename(), 'rover-' + seed + '.json')
        files++
        assert.deepEqual(record.input, { delay, signalPercent: signal, seed, tickMs: 10 })
        const peak = vm.call('main', delay, signal, seed)
        assert.equal(record.estimatedTicks, peak)
        assert.equal(record.probeTicks, +(await el('probe').inputValue()))
        assert.equal(
          await el('result').innerText(),
          peak + (peak === 1 ? ' tick' : ' ticks') + ' · ' + peak * 10 + ' ms',
        )
        assert.equal(await el('graph').locator('rect title').count(), 64)
        const { axle, cabin, scores } = record
        for (const [k, a] of Object.entries(vm.arrays)) assert.deepEqual(record[k], [...a], k)
        for (const [i, b] of builds.entries()) {
          assert.equal(b.call('main', delay, signal, seed), peak)
          assert.equal(
            record.moduleBytes[modes[i]],
            local(i ? 'scalar.wasm' : 'offsets.wasm').length,
          )
        }
        for (let k = 0; k < 64; k++) {
          let score = 0
          for (let i = 0; i < 1024 - k; i++) score += axle[i] * cabin[k + i]
          assert.equal(score, scores[k])
          comparisons++
        }
        if (!measured) assert.equal(record.timing, null)
        else {
          const { count, rounds, fastUs, plainUs, bytesChecked, expected } = record.timing
          assert.equal(expected, peak)
          assert.equal(bytesChecked, vm.exports.memory.buffer.byteLength)
          assert.equal(rounds.length, 16)
          assert(count >= 16 && count <= 4096)
          for (const [i, s] of rounds.entries()) assert.equal(s.first, modes[i % 2])
          for (const [id, key, time] of [
            ['fast', 'groupedMs', fastUs],
            ['plain', 'scalarMs', plainUs],
          ]) {
            assert.equal((median(rounds.map(r => r[key])) * 1000) / count, time)
            assert.equal(await el(id).innerText(), time.toFixed(2) + ' µs')
          }
          console.log(tag, 'µs', fastUs.toFixed(3), plainUs.toFixed(3))
        }
        return peak
      }
      page.setDefaultTimeout(15000)
      await page.goto(root + 'guide/offsets.html#detector')
      await page.locator('#detector[aria-busy=false]').waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await page.evaluate(() => document.body.scrollWidth), w)
      assert.equal(await verify(17, 70, 41), 17)
      await shot('aligned')
      await click('weak')
      assert.equal(await verify(17, 5, 41), 28)
      const width = await el('graph').evaluate(e => e.clientWidth)
      const options = { position: { x: (width * 17.5) / 64, y: 32 } }
      if (touch) await el('graph').tap(options)
      else await el('graph').click(options)
      assert.equal(await el('probe').inputValue(), '17')
      await shot('weak')
      await click('best')
      assert.equal(await el('probe').inputValue(), '28')
      await el('probe').press('ArrowRight')
      assert.equal(await el('probe').inputValue(), '29')
      await click('measure')
      await el('comparison').waitFor()
      assert.equal(await verify(17, 5, 41, true), 28)
      await shot('timed')
      await click('sample')
      await verify(17, 5, 42)
      assert(await el('comparison').isHidden())
      await el('gap').press('End')
      await el('weight').press('End')
      assert.equal(await verify(63, 100, 42), 63)
      await click('measure')
      await click('reset')
      assert.equal(await verify(17, 70, 41), 17)
      assert(await el('comparison').isHidden())
      assert.deepEqual(collector, [])
      console.log(tag, files, 'downloads and', comparisons, 'scores')
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
