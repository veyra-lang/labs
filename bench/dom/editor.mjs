import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { cpus, arch, platform, release } from 'node:os'
import assert from 'node:assert/strict'
import { domBundle, prev, priorCore, version } from './bundle.mjs'
const source = await domBundle('bench/dom/edit-client.mjs')
const quick = process.argv.includes('--quick')
const rounds = quick ? 4 : 36,
  batch = 96
const report = {
  when: new Date().toISOString(),
  cpu: cpus()[0]?.model,
  os: [platform(), arch(), release()].join(' '),
  baseline: prev.integrity,
  previous: prev.version,
  previousCore: priorCore.integrity,
  veyra: version,
  react: JSON.parse(read('node_modules/react-dom/package.json')).version,
  rounds,
  batch,
  warmups: 4,
  rotation: [0, 1, 3, 2],
  unit: 'ms',
  definitions:
    'A batch contains 96 updates to one mounted fare calculator next to an independently interactive 14-bar chart. Passengers replaces the text selection and dispatches input. Meals activates a toggle. Commit includes synthetic event delivery, scheduling and a promise resumed from the layout effect or direct callback. The layout interval also reads the host height. Each recorded sample is the mean per edit. Setup, verification, painting, keyboard checks and disposal are outside those intervals.',
  engines: [],
}
const median = values => {
  const v = values.slice().sort((a, b) => a - b)
  return (v[v.length >> 1] + v[(v.length - 1) >> 1]) / 2
}
const keys = ['Veyra', 'React', 'TypeScript', 'Previous']
for (const type of [chromium, webkit]) {
  const browser = await type.launch({ headless: true })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(5000)
    page.on('pageerror', err => errors.push(err.message))
    await page.setContent(
      '<!doctype html><html lang="en"><meta charset="utf-8"><title>Fare check</title><style>body{margin:0;font:14px/20px sans-serif}main{width:760px}article{display:grid;grid-template-columns:1fr 1fr;gap:12px}section,figure{padding:10px;margin:0}svg{display:block;width:100%}input,button{display:block}output,dt,dd{line-height:20px}</style><main></main></html>',
    )
    await page.addScriptTag({ content: source })
    // Real keyboard checks outside the synthetic event timer.
    const keyboard = {}
    async function tabTo(selector) {
      await page.keyboard.press('Tab')
      const byTab = await page.locator(selector).evaluate(el => el === document.activeElement)
      // Some Mac WebKit settings tab through text inputs only. Record the
      // native Tab result before focusing the button for activation checks.
      if (!byTab) await page.locator(selector).focus()
      return byTab
    }
    for (const key of keys) {
      await page.evaluate(key => {
        window.editor = window.showVeyraEditor(document.querySelector('main'), key)
      }, key)
      const input = page.locator('input')
      await input.focus()
      await page.keyboard.press('End')
      await page.keyboard.press('Backspace')
      await page.keyboard.type('12')
      await page.waitForFunction(
        () => document.querySelector('output').textContent === 'Total $192',
      )
      const mealByTab = await tabTo('section button')
      await page.keyboard.press('Space')
      await page.waitForFunction(
        () => document.querySelector('output').textContent === 'Total $240',
      )
      const chartByTab = await tabTo('figure button')
      keyboard[key] = { mealByTab, chartByTab }
      await page.keyboard.press('Enter')
      await page.waitForFunction(() =>
        document.querySelector('figcaption').textContent.endsWith('week 2'),
      )
      await page.evaluate(() => window.editor.unmount())
    }
    await page.evaluate(() => {
      document.querySelector('main').remove()
    })
    const data = await page.evaluate(
      ([rounds, batch]) =>
        Promise.race([
          window.runVeyraEditor(rounds, batch),
          new Promise((_, reject) => setTimeout(() => reject(Error('Editor timed out')), 90000)),
        ]),
      [rounds, batch],
    )
    assert.deepEqual(errors, [])
    for (const row of data.results) {
      assert.deepEqual(Object.keys(row.versions), keys)
      for (const [key, v] of Object.entries(row.versions)) {
        assert.equal(v.ms.length, rounds)
        assert.ok(v.chartRenders.every(n => n === (key === 'Previous' ? batch : 0)))
        assert.ok(v.ms.every((t, i) => Number.isFinite(t) && t >= v.commit[i] && v.commit[i] >= 0))
      }
      console.log(
        type.name(),
        row.name,
        'layout ms, commit ms, extra chart renders per batch',
        Object.fromEntries(
          Object.entries(row.versions).map(([key, v]) => [
            key,
            [median(v.ms), median(v.commit), median(v.chartRenders)],
          ]),
        ),
      )
    }
    report.engines.push({ name: type.name(), version: browser.version(), keyboard, ...data })
  } catch (error) {
    if (errors.length) console.error(errors)
    throw error
  } finally {
    await browser.close()
  }
}
if (!quick) {
  assert.equal(version, '0.2.0')
  write('results/dom-editor-0.2.0.json', JSON.stringify(report, null, 2) + '\n')
}
