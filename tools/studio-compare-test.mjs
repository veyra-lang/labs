import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { compile, instantiate } from '../src/index.mjs'

const home = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/studio-compare'
mkdirSync(out, { recursive: true })
const issues = []
const widths = [
  [1440, 900],
  [390, 844],
  [320, 568],
  [844, 390],
  [568, 320],
  [932, 430],
]
const filter = process.argv
  .slice(2)
  .filter(s => /^[0-9]+$/.test(s))
  .map(Number)
for (const engine of [chromium, webkit]) {
  const b = await engine.launch({
    headless: true,
    ...(engine === chromium && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  try {
    for (const [width, height] of widths) {
      if (filter.length && !filter.includes(width)) continue
      const mobile = width < 1000
      const lang = mobile ? 'ru' : 'en'
      const tag = engine.name() + width
      const p = await b.newPage({
        viewport: { width, height },
        hasTouch: mobile,
        isMobile: mobile,
        acceptDownloads: true,
      })
      p.on('pageerror', err => issues.push(tag + ' ' + err))
      p.on('console', m => {
        if (m.type() === 'error') console.log(m.text().slice(-270))
      })
      p.setDefaultTimeout(7500)
      const act = sel => (mobile ? p.locator(sel).tap() : p.locator(sel).click())
      const text = id => p.locator('#' + id).textContent()
      const photo = name => p.screenshot({ path: out + '/' + tag + '-' + name + '.png' })
      const nav = id => act('button[data-pane=' + id + ']:visible')
      const layout = async key => {
        const errors = await p.evaluate(() => {
          const bad = []
          for (const selector of [
            '#app',
            '#workspace',
            '#viewport',
            '#properties',
            '#script',
            '#tree',
            '#rules',
            '#mobileTabs',
            '#takeDialog',
          ]) {
            const el = document.querySelector(selector)
            if (!el?.clientWidth) continue
            const rect = el.getBoundingClientRect()
            if (
              rect.x < -1 ||
              rect.right > innerWidth + 1 ||
              rect.bottom > innerHeight + 1 ||
              !rect.height ||
              el.scrollWidth > el.clientWidth + 2
            )
              bad.push([selector, rect.x, rect.y, rect.width, rect.height, el.scrollWidth])
          }
          return bad
        })
        if (errors.length) issues.push([tag, key, errors])
        const header = await p.locator('header.mainbar').boundingBox()
        assert.ok(header && header.y <= 1, 'transport should stay at the top')
      }
      try {
        await p.goto(home + 'studio/index.html#orchard/' + lang)
        await p.locator('#demo').waitFor()
        await p.waitForFunction(() => document.querySelector('#canvas canvas')?.width > 8)
        await photo('edit')
        await layout('edit')
        if (mobile) {
          await nav('tree')
          await p.locator('#add').waitFor()
          await layout('tree')
          await nav('rules')
          await p.locator('#rules').waitFor()
          await layout('rules')
          await nav('properties')
        }
        await nav('script')
        await layout('script')
        const script = await p.inputValue('#editor')
        assert.match(script, /score \+= 100/)
        await act('#compareRules')
        await p.locator('#firstChange').waitFor()
        const first = +(await text('firstChange')).match(/\d+/)?.[0]
        assert.ok(first > 0 && first < 366)
        assert.equal(await p.inputValue('#changeField'), 'score')
        await photo('compare')
        await layout('compare')
        const values = () => p.locator('.take-readout strong').allTextContents()
        assert.deepEqual(await values(), ['100', '250'])
        await act('#priorTick')
        assert.deepEqual(await values(), ['0', '0'])
        await act('#goFirst')
        assert.deepEqual(await values(), ['100', '250'])
        await p.locator('#compareSeek').press('End')
        assert.deepEqual(await values(), ['500', '950'])
        await act('#goFirst')
        const [download] = await Promise.all([p.waitForEvent('download'), act('#takeTest')])
        const file = read(await download.path(), 'utf8')
        assert.match(file, /score \+= 250/)
        for (const settings of [{}, { optimize: false, simd: false }]) {
          const run = source => {
            const mod = compile(source, { ...settings, tests: true, debug: true })
            instantiate(mod).call(mod.manifest.tests.at(-1).name)
          }
          assert.throws(
            () => run(file),
            err => err.actual === 250 && err.expected === 100,
          )
          run(file.replace('score += 250', 'score += 100'))
        }
        await act('#closeTake')
        assert.equal(await p.inputValue('#editor'), script)
        await act('#pinTake')
        await p.fill('#editor', script.replace('score += 100', 'score += 140'))
        await act('#compareRules')
        await p.locator('#firstChange').waitFor()
        assert.deepEqual(await values(), ['100', '140'])
        await act('#closeTake')
        await act('#restore')
        await act('#pinTake')
        await nav('properties')
        await act('#demo')
        await p.locator('#finish').waitFor({ timeout: 22000 })
        assert.match(
          await text('result'),
          mobile ? /500 очков · 3\.05 с · Падений 0/ : /500 pts · 3\.05 s · Falls 0/,
        )
        await layout('end')
        await photo('finish')
        if (mobile) {
          await nav('script')
          await p.locator('#editor').waitFor()
          await layout('end-editor')
          await nav('script')
        }
        await act('#stop')
        console.log(
          tag,
          'first different tick',
          first,
          'checked failing + corrected downloads, pinned changes and recorded play',
        )
      } catch (error) {
        issues.push([
          tag,
          error.message.slice(0, 480),
          await p
            .locator('#takeDialog')
            .allTextContents()
            .catch(() => []),
        ])
        await photo('issue')
      } finally {
        await p.close()
      }
    }
  } finally {
    await b.close()
  }
}
console.log(JSON.stringify(issues).slice(0, 3500))
if (issues.length) process.exitCode = 1
