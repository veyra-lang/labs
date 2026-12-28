import { chromium, webkit, firefox } from 'playwright-core'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { readFileSync as read } from 'node:fs'
import { bundle } from './build.mjs'
import { Showcase, model } from './dom-showcase.mjs'
import assert from 'node:assert/strict'
const script = await bundle('tools/lib/dom-fixture.mjs')
const extra = await bundle('tools/dom-compat.mjs', { 'process.env.NODE_ENV': '"production"' })
const server = renderToString(createElement(Showcase, { data: model() }))

async function hydration(page) {
  await page.setContent(
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>Samples</title><body><div id="server">' +
      server +
      '</div></body></html>',
  )
  assert.equal(await page.locator('#total').textContent(), '4')
  assert.equal(await page.locator('tbody tr').count(), 3)
  await page.addScriptTag({ content: read('node_modules/axe-core/axe.min.js', 'utf8') })
  await page.addScriptTag({ content: extra })
  await page.evaluate(() => {
    let count = 0
    const base = CanvasRenderingContext2D.prototype.fillRect
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      count++
      return base.apply(this, args)
    }
    window.draws = () => count
    window.hydrateDemo()
  })
  await page.waitForFunction(
    () =>
      window.ready && document.getElementById('total').textContent === '5' && window.draws() === 9,
  )
  await page.locator('#increment').click()
  assert.equal(await page.locator('#total').textContent(), '6')
  const rows = page.getByRole('listbox', { name: 'Jobs' })
  const selected = async list =>
    list.evaluate(el => {
      const active = document.getElementById(el.getAttribute('aria-activedescendant'))
      const rect = active?.getBoundingClientRect(),
        box = el.getBoundingClientRect()
      const ids = Array.from(el.querySelectorAll('[role=option]'), x =>
        Number(x.getAttribute('aria-posinset')),
      )
      return {
        selected: Number(active?.getAttribute('aria-posinset')),
        inside: rect && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1,
        match: active?.getAttribute('aria-selected'),
        ordered: ids.every((x, i) => !i || x > ids[i - 1]),
        count: ids.length,
      }
    })
  async function check(list, index) {
    const status = await selected(list)
    assert.equal(status.selected, index)
    assert.equal(status.match, 'true')
    assert.ok(status.ordered && status.inside && status.count < 20, JSON.stringify(status))
  }
  await rows.focus()
  await page.keyboard.press('End')
  await check(rows, 1000000)
  await page.keyboard.press('ArrowUp')
  await check(rows, 999999)
  await page.keyboard.press('PageUp')
  await check(rows, 999995)
  await page.keyboard.press('Home')
  await check(rows, 1)
  await rows.evaluate(el => (el.scrollTop = el.scrollHeight * 0.5))
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('[aria-label=Jobs] [role=option]')).some(
      e => +e.getAttribute('aria-posinset') > 400000,
    ),
  )
  assert.ok((await selected(rows)).ordered)
  await page.keyboard.press('ArrowDown')
  await check(rows, 2)
  const sections = page.getByRole('listbox', { name: 'Sections' })
  await sections.focus()
  await page.keyboard.press('PageDown')
  await check(sections, 4)
  await page.keyboard.press('PageUp')
  await check(sections, 1)
  const first = page.locator('tbody button').first()
  await first.focus()
  const checkPoint = async i => {
    await page.waitForFunction(
      i =>
        document.activeElement?.textContent === String(i) &&
        document.activeElement?.getAttribute('aria-pressed') === 'true',
      i,
    )
  }
  await page.keyboard.press('End')
  await checkPoint(9)
  await page.keyboard.press('PageUp')
  await checkPoint(6)
  await page.keyboard.press('ArrowDown')
  await checkPoint(7)
  await page.keyboard.press('Home')
  await checkPoint(1)
  assert.equal(await page.evaluate(() => window.draws()), 9)
  const canvas = await page.locator('canvas').boundingBox()
  await page
    .locator('canvas')
    .click({ position: { x: (canvas.width * 4) / 9, y: canvas.height * 0.3 } })
  assert.match(await page.locator('figure p').textContent(), /^5 \/ 9/)
  assert.equal(await page.evaluate(() => window.draws()), 9)
  await page.locator('#coordinates').click()
  await page.waitForFunction(() => window.draws() === 18)
  await page.locator('figure details > button').first().click()
  await page.waitForFunction(() => document.activeElement?.textContent === '1')
  assert.equal(await page.locator('tbody tr').first().locator('td').last().textContent(), '9')
  const problems = await page.evaluate(async () => {
    const report = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return report.violations.map(v => [v.id, v.nodes.slice(0, 5).map(n => n.target)])
  })
  assert.deepEqual(problems, [])
  assert.deepEqual(await page.evaluate(() => window.finishDemo()), [])
  return await page.evaluate(() => window.extendedDOM())
}
for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch({ headless: true })
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', e => {
      if (e.type() === 'error') errors.push(e.text().slice(0, 180))
    })
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>')
    await page.addScriptTag({ content: script })
    const report = await page.evaluate(() => window.checkDOM())
    const extraChecks = await hydration(page)
    assert.deepEqual(errors, [])
    console.log(
      engine.name(),
      report,
      extraChecks,
      'branch checks, SSR hydration, keyboard, chart and axe passed',
    )
  } finally {
    await browser.close()
  }
}
