import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { highlightFor } from '../gallery/highlights.mjs'
import { catalog } from '../gallery/catalog.mjs'
import assert from 'node:assert/strict'
import { displaySource } from './style.mjs'

const args = process.argv.slice(2)
const root = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:4173/'
const engine = args.includes('--webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : null),
})
const errors = []
mkdirSync('.tmp/code', { recursive: true })
try {
  const entries = catalog.slice(1).filter(t => t.id === 'islands' || args.includes('--all'))
  for (const entry of entries) {
    const id = entry.id
    const p = await browser.newPage({ viewport: { width: 1370, height: 922 }, hasTouch: true })
    await p.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async value => {
            window.copiedCode = value
          },
        },
      }),
    )
    p.setDefaultTimeout(11000)
    p.on('pageerror', msg => errors.push([id, msg.message]))
    const expected = read('gallery/' + id + '/sim.vey', 'utf8')
    assert.equal(displaySource(expected, id), expected)
    const goto = root + entry.url + 'index.html?capture=1'
    await p.goto(goto + (id === 'islands' ? '#fn-station' : ''))
    await p.waitForFunction(() => window.sample)
    await p.evaluate(() => document.fonts.ready)
    if (id === 'islands') {
      assert.equal(await p.locator('#source-jump').inputValue(), 'station')
      await p.click('#show-focus')
    } else await p.click('#code')
    const idea = highlightFor(id, expected)
    assert.equal(await p.locator('#key-lines').textContent(), idea.excerpt)
    assert.equal(await p.locator('#essence-title').textContent(), idea.title)
    assert.equal(await p.locator('#essence-why').textContent(), idea.explanation)
    assert.equal(await p.locator('#essence-try').textContent(), idea.experiment)
    assert.equal(await p.locator('#program').isVisible(), false)
    await p.click('#copy-lines')
    assert.equal(await p.evaluate(() => window.copiedCode), idea.excerpt)
    for (const [width, height] of [
      [1370, 922],
      [390, 844],
      [320, 568],
      [568, 320],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(35)
      const bad = await p.evaluate(() =>
        ['drawer', 'essence', 'code-switch', 'show-lines', 'copy-lines'].filter(id => {
          const el = document.getElementById(id)
          return (
            el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth + 1
          )
        }),
      )
      assert.deepEqual(bad, [], id + ' focus at ' + width)
      if (width !== 568 || id === 'voice')
        await p.screenshot({
          path: '.tmp/code/' + engine.name() + '-' + id + '-summary-' + width + '.png',
        })
    }
    await p.setViewportSize({ width: 390, height: 844 })
    await p.tap('#show-lines')
    const highlighted = p.locator('.origin-line')
    assert.equal(await highlighted.count(), idea.count)
    assert.equal(await highlighted.first().getAttribute('data-line'), String(idea.start + 1))
    assert.ok(
      await highlighted.first().evaluate(el => {
        const row = el.getBoundingClientRect(),
          host = el.parentNode.getBoundingClientRect()
        return row.bottom > host.top && row.top < host.bottom
      }),
    )
    await p.tap('#show-focus')
    await p.tap('#show-file')
    if (id === 'islands') await p.locator('#source-jump').selectOption('station')
    await p.tap('#copy-source')
    assert.equal(await p.evaluate(() => window.copiedCode), expected)
    await p.locator('#program').waitFor()
    await p.evaluate(() => document.fonts.ready)
    assert.equal(await p.locator('#program').textContent(), expected, id)
    if (id === 'islands') {
      assert.equal(await p.locator('#source-jump').inputValue(), 'station')
      assert.equal(
        await p.locator('.src-line.here').textContent(),
        'fn station(i: int, x: int, z: int) {',
      )
    }
    const [download] = await Promise.all([p.waitForEvent('download'), p.click('#saveSource')])
    assert.equal(read(await download.path(), 'utf8'), expected)
    for (const [w, h] of id === 'islands'
      ? [
          [1370, 922],
          [390, 844],
          [320, 568],
        ]
      : [
          [1370, 922],
          [390, 844],
        ]) {
      await p.setViewportSize({ width: w, height: h })
      await p.waitForTimeout(70)
      if (id === 'islands') {
        for (const target of ['station', 'bounds', 'addDevice']) {
          await p.locator('#source-jump').selectOption(target)
          await p.waitForTimeout(50)
          await p.screenshot({
            path: '.tmp/code/' + engine.name() + '-' + target + '-' + w + '.png',
          })
        }
      }
      const result = await p.evaluate(() => {
        const test = id => document.getElementById(id)
        const viewer = test('program'),
          drawer = test('drawer')
        return [
          viewer.scrollWidth - viewer.clientWidth,
          drawer.scrollWidth - drawer.clientWidth,
          test('source-tools').scrollWidth - test('source-tools').clientWidth,
          drawer.getBoundingClientRect().right - innerWidth,
        ]
      })
      if (result.some(k => k > 1)) errors.push([id, w, 'overflow', result])
      await p.click('#wrap-source')
      assert.equal(await p.locator('#wrap-source').getAttribute('aria-pressed'), 'false')
      await p.click('#wrap-source')
    }
    await p.click('#dismiss')
    await p.click('#study')
    assert.ok(await p.locator('#source-tools').isHidden())
    await p.click('#dismiss')
    await p.close()
    console.log(id, expected.split('\n').length - 1, 'lines · screen and download match')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
