// Check the controls against unmodified measurements. Preserve unavailable
// readings and every checkpoint when the visitor changes the scale.
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { chromium, webkit } from 'playwright-core'

const base = process.argv.find(s => s.startsWith('http')) ?? 'http://127.0.0.1:42173/'
assert.match(base, /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/$/)
const url = base + 'benchmarks/pools.html'
const study = JSON.parse(read('bench/memory-lab/history/pools-0.2.1.json'))
const design = JSON.parse(read('bench/memory-lab/decisions.json'))
const result = '.tmp/visual-review/pools'
mkdirSync(result, { recursive: true })
const decimals = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
  roundingMode: 'halfEven',
})
const units = ['bytes', 'mib']
function text(n, unit) {
  if (!Number.isFinite(n)) return '—'
  return unit === 'bytes'
    ? n.toLocaleString('en-US') + ' B'
    : decimals.format(n / (1024 * 1024)) + ' MiB'
}
for (const driver of [chromium, webkit]) {
  const browser = await driver.launch({ headless: true })
  const errors = []
  try {
    for (const [width, height] of [
      [1440, 940],
      [390, 844],
      [320, 568],
      [768, 1024],
    ]) {
      const touch = width < 1000
      const tag = driver.name() + '-' + width
      const page = await browser.newPage({
        viewport: { width, height },
        isMobile: touch,
        hasTouch: touch,
        reducedMotion: 'reduce',
      })
      page.on('pageerror', e => errors.push(e.message))
      page.setDefaultTimeout(7500)
      const $ = selector => page.locator(selector)
      const choose = (selector, value) => $(selector).selectOption(value)
      const hit = s => (touch ? $(s).tap() : $(s).click())
      const shot = what => page.screenshot({ path: result + '/' + tag + '-' + what + '.png' })
      await page.goto(url)
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await $('#fixed').innerText(), '4,194,400 B')
      assert.equal(await $('#grow').innerText(), '32,768 B')
      const noOverflow = async () =>
        assert.deepEqual(
          await page.evaluate(() => {
            const bad = []
            if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('page')
            for (const node of document.querySelectorAll(
              'button,select,.pool-focus,.model-context,.pairwise dd,.plot,.spark-example pre',
            )) {
              if (!node.getBoundingClientRect().width || node.closest('.table-wrap')) continue
              if (node.scrollWidth > node.clientWidth + 1)
                bad.push(node.id || node.textContent.slice(0, 55))
            }
            return bad
          }),
          [],
          tag,
        )
      await noOverflow()
      await shot('start')
      await hit('[data-index="26"]')
      assert.equal(await $('#event-name').textContent(), 'Reject')
      assert.match(await $('#difference').innerText(), /No particles/)
      await hit('[data-lane="veyra-wasm"]')
      await choose('#measure', 'linearBytes')
      await choose('#unit', 'mib')
      await shot('wasm')
      await hit('[data-lane="rust"]')
      assert.equal(await $('#measure').inputValue(), 'capacityBytes')
      assert.equal(await $('#lane').inputValue(), 'rust')
      assert.ok(
        await $('#measure option[value=linearBytes]').evaluate(
          e => e.disabled && e.matches(':disabled'),
        ),
      )
      if (width === 1440) {
        const measurements = ['capacityBytes', 'liveBytes', 'rssBytes', 'linearBytes']
        let compared = 0
        for (const key of measurements) {
          if (key === 'linearBytes') await choose('#lane', 'rust-wasm')
          await choose('#measure', key)
          for (const unit of units) {
            await choose('#unit', unit)
            const actual = await page.evaluate(() => {
              const seek = document.getElementById('seek')
              return Array.from({ length: Number(seek.max) + 1 }, (_, i) => {
                seek.value = i
                seek.dispatchEvent(new Event('input'))
                if (/NaN|undefined|Infinity/.test(document.querySelector('#step-plot').innerHTML))
                  throw Error('Invalid path')
                return [...document.querySelectorAll('#pool-table td')].map(e => e.textContent)
              })
            })
            assert.equal(actual.length, 44)
            for (const [i, row] of actual.entries()) {
              const expected = study.lanes
                .flatMap(r => {
                  const policies = [r.profiles.fixed, r.profiles.grow]
                  return [
                    ...policies.map(p => p.frames[i][key]),
                    ...policies.map(p => p.peakProcessBytes.median),
                  ]
                })
                .map(n => text(n, unit))
              assert.deepEqual(row, expected, key + '/' + unit + '/' + i)
              compared += expected.length
            }
          }
        }
        console.log(tag, compared, 'cells checked across all 44 checkpoints')
        for (const row of design.rows) {
          await choose('#side-0', row.id)
          assert.equal(await $('#context-0').innerText(), row.context)
          for (const section of design.sections) {
            await hit('[data-section="' + section.id + '"]')
            const answers = await $(
              '.pairwise [data-sheet]:visible dd[data-owner="' + row.id + '"]:visible',
            ).allTextContents()
            assert.deepEqual(
              answers,
              section.columns.map(key => row.name + row[key]),
            )
          }
        }
      }
      await choose('#side-0', 'rust')
      await choose('#side-1', 'rust')
      assert.equal(await $('#side-0').inputValue(), 'veyra')
      await choose('#side-0', 'cpp')
      await choose('#side-1', 'veyra-wasm')
      await hit('[data-section="runtime"]')
      await noOverflow()
      await $('#choices').evaluate(e => e.scrollIntoView())
      await shot('models')
      await page.waitForFunction(
        () =>
          new URL(location.href).searchParams.get('topic') === 'runtime' &&
          new URL(location.href).searchParams.get('first') === 'cpp' &&
          new URL(location.href).searchParams.get('second') === 'veyra-wasm',
      )
      await page.reload()
      assert.equal(await $('#side-0').inputValue(), 'cpp')
      assert.equal(await $('#side-1').inputValue(), 'veyra-wasm')
      assert.ok(await $('[data-sheet="runtime"]').isVisible())
      for (const id of ['reuse', 'relocate']) {
        await hit('#' + id + ' > summary')
        await $('#' + id).evaluate(e => e.scrollIntoView())
        await noOverflow()
        assert.ok(await $('#' + id + ' a[download]').isVisible())
        await shot(id)
      }
      await page.goto(
        url + '?first=constructor&second=__proto__&lane=x&topic=a&measure=linearBytes&step=9999',
      )
      assert.equal(await $('#lane').inputValue(), 'veyra')
      assert.equal(await $('#side-0').inputValue(), 'veyra')
      assert.equal(await $('#side-1').inputValue(), 'rust')
      assert.equal(await $('#seek').inputValue(), '43')
      assert.equal(await $('#measure').inputValue(), 'capacityBytes')
      console.log(tag, 'mobile layout, profiles and saved URL checked')
      await page.close()
    }
  } finally {
    await browser.close()
  }
  assert.deepEqual(errors, [])
}
