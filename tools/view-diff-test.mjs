// Compare the values downloaded by a reader to independent direct VM runs.
// The report is reopened with the browser offline and no file access flags.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
import { load } from '../src/index.mjs'
import { captureViews, viewsHTML } from '../src/views.mjs'

const root = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = resolve('.tmp/visual-review/views')
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
mkdirSync(out, { recursive: true })
const examples = [
  ['traffic', [120, 731], [150, 731]],
  ['radar', [42], [67]],
  ['current', [0.035], [0.058]],
]
function sample(id, args) {
  const vm = load(read('examples/' + id + '.vey', 'utf8'), { fuel: 28000000 })
  const result = vm.call('main', ...args)
  return { report: captureViews(vm), result }
}
const fixtures = examples.map(([id, a, b]) => ({
  id,
  a,
  b,
  before: sample(id, a),
  after: sample(id, b),
}))

async function test(browser, engine, w, h) {
  const name = engine.name() + '-' + w,
    touch = w < 600
  const p = await browser.newPage({
    viewport: { width: w, height: h },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
  })
  const errors = []
  p.on('pageerror', err => errors.push(err.message))
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(-270))
  })
  p.setDefaultTimeout(11000)
  const host = p.locator('#declared-views')
  const get = id => p.locator('#' + id)
  const chart = id => host.locator('#' + id)
  const click = async locator => (touch ? locator.tap() : locator.click())
  const run = async args => {
    await get('args').fill(args.join(' '))
    await click(get('execute'))
    await host.locator('canvas').waitFor()
    if (!touch) await p.mouse.move(2, 2)
  }
  const download = async b => {
    // Pace user gestures. A rapid burst of automatic downloads can be
    // suppressed by the browser before the eleventh file reaches the disk.
    await p.waitForTimeout(565)
    const d = p.waitForEvent('download')
    await click(b)
    return read(await (await d).path())
  }
  let rows = 0,
    panels = 0
  async function shot(id, el = host) {
    await p.evaluate(() => document.fonts.ready)
    await el.screenshot({ path: join(out, name + '-diff-' + id + '.png') })
    const over = await el.evaluate(h => {
      const root = h.shadowRoot
      const visible = [
        ...root.querySelectorAll(
          'button:not([hidden]),.main,#measure,#transport,#actions,#view-title,#seek,#summary-row,#bar,#compare,#run-tools,#readout',
        ),
      ].filter(e => e.clientWidth > 0)
      return [document.documentElement, ...visible]
        .filter(el => el.scrollWidth > el.clientWidth + 1)
        .map(el => [el.id || el.nodeName, el.scrollWidth, el.clientWidth])
    })
    assert.deepEqual(over, [], name + ' ' + id + ' horizontal clipping ' + JSON.stringify(over))
  }
  const baselineFiles = []
  try {
    await p.addInitScript({ content: axe })
    for (const { id, a, b, before, after } of fixtures) {
      await p.goto(root + 'lab/#' + id)
      await run(a)
      assert.ok(await chart('layer').isHidden())
      await click(chart('pin'))
      assert.equal(await chart('pin').innerText(), 'Unpin')
      await get('args').fill('bad')
      assert(await get('run-reference').isVisible())
      await click(get('execute'))
      await p.waitForFunction(() => !document.getElementById('execute').disabled)
      assert.ok(await get('run-reference').isVisible())
      await run(b)
      assert.ok(await get('run-reference').isHidden())
      if (id === 'traffic') {
        assert.equal(await chart('kind').inputValue(), '2')
        assert.match(await chart('change-count').innerText(), /38 of 256/)
        assert.match(await chart('summary-note').innerText(), /index 57.+30 at index 61/)
        await click(chart('first'))
        assert.match(await chart('readout').innerText(), /excess\[57\]/)
        await click(chart('prev'))
        assert.equal(
          +(await chart('range').inputValue()),
          after.report.views[2].indices.findLastIndex(i => before.report.views[2].values[0][i] > 0),
        )
        await click(chart('next'))
        assert.equal(+(await chart('range').inputValue()), 57)
        await click(chart('peak'))
        assert.equal(+(await chart('range').inputValue()), 61)
        assert.match(await chart('readout').innerText(), /\(-30\)/)
        await shot('traffic-peak')
        const violations = await p.evaluate(async () =>
          (
            await window.axe.run('#declared-views', {
              runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
            })
          ).violations.map(v => [v.id, v.nodes.map(n => n.target)]),
        )
        assert.deepEqual(violations, [])
      }
      for (const [i, v] of after.report.views.entries()) {
        const old = before.report.views[i]
        await chart('kind').selectOption(String(i))
        const data = (await download(chart('csv'))).toString('utf8').trim().split('\r\n')
        const labels = data.shift().split(',')
        assert.equal(labels.length, 1 + (v.grid ? 2 : 0) + v.values.length * 3)
        assert.equal(data.length, v.indices.length)
        for (const [k, line] of data.entries()) {
          const actual = line.split(',').map(Number)
          const index = v.indices[k],
            expected = [index]
          if (v.grid) expected.push(index % v.grid.width, Math.floor(index / v.grid.width))
          for (const values of v.values) expected.push(values[k])
          for (const values of old.values) expected.push(values[k])
          for (const [j, values] of v.values.entries()) expected.push(values[k] - old.values[j][k])
          assert.deepEqual(actual, expected)
          rows++
        }
        const modes = v.grid
          ? ['previous', 'current', 'difference']
          : ['previous', 'current', 'difference', 'overlay']
        let renders = new Set()
        for (const mode of modes) {
          await chart('layer').selectOption(mode)
          assert.equal(await chart('layer').inputValue(), mode)
          const pixels = await host.locator('canvas').evaluate(c => c.toDataURL())
          renders.add(pixels)
          panels++
        }
        if (v.values.some((a, j) => a.some((x, k) => x !== old.values[j][k])))
          assert.equal(renders.size, modes.length)
        if (
          (id === 'traffic' && i === 2) ||
          (id === 'radar' && i === 0) ||
          (id === 'current' && i === 0)
        ) {
          await click(chart('peak'))
          const png = await download(chart('png'))
          const pixels = await host.locator('canvas').evaluate(c => c.toDataURL().split(',')[1])
          assert.deepEqual(png, Buffer.from(pixels, 'base64'))
          await shot(id + '-' + i)
          if (id === 'radar') {
            await chart('layer').selectOption('crossings')
            assert.match(await chart('change-count').innerText(), /774 of 6,400 pairs crossed 0.5/)
            assert.match(
              await chart('summary-note').innerText(),
              /583 crossed up and 191 crossed down/,
            )
            assert.equal(+(await chart('range').inputValue()), 674)
            await shot('decisions')
            await chart('threshold').fill('0.76')
            await click(chart('apply'))
            const cells = (await download(chart('csv'))).toString('utf8').trim().split('\r\n')
            assert.match(cells.shift(), /threshold,crossing$/)
            assert.equal(cells.length, 6400)
            for (const [k, line] of cells.entries()) {
              const parts = line.split(',').map(Number)
              assert.equal(parts.at(-2), 0.76)
              assert.equal(
                parts.at(-1),
                Number(v.values[0][k] >= 0.76) - Number(old.values[0][k] >= 0.76),
              )
              rows++
            }
            await click(chart('next'))
            panels++
          }
          const selected = await chart('readout').textContent()
          const snapshot = await download(chart('report'))
          const path = join(out, name + '-' + id + '.html')
          write(path, snapshot)
          baselineFiles.push({
            path,
            selected,
            mode: id === 'radar' ? 'crossings' : modes.at(-1),
            i,
          })
        }
      }
      if (id === 'current') {
        const source = await get('editor').inputValue()
        await get('editor').fill(source.replaceAll('900', '800'))
        await run(b)
        assert.match(await chart('change-count').innerText(), /Cannot compare/)
        assert.match(await chart('summary-note').innerText(), /length changed/)
        assert.ok(await chart('seek').isHidden())
        await get('editor').fill('pub fn main() -> int = 11')
        await click(get('execute'))
        await p.waitForFunction(() => !document.getElementById('execute').disabled)
        assert.ok(await get('run-reference').isVisible())
        await click(get('unpin'))
        assert.ok(await get('run-reference').isHidden())
      } else if (id === 'radar') {
        await click(chart('pin'))
        assert.ok(await chart('layer').isHidden())
        await click(chart('pin'))
        await p.goto(root + 'lab/#current')
        await p.waitForFunction(() => document.querySelector('#editor').value.includes('dotPath'))
        assert.ok(await get('run-reference').isHidden())
      }
    }
    const before = fixtures[0].before.report
    const strange = structuredClone(before)
    strange.views[0].title = '</script><div id="leak">'
    strange.views[2].values[0][3] = null
    strange.views[2].values[0][4] = -0
    const html = await viewsHTML(strange, {
      baseline: before,
      focus: { title: strange.views[2].title, index: 4, layer: 'difference' },
    })
    const file = join(out, name + '-edge.html')
    write(file, html)
    // WebKit's offline emulation also rejects the local file: navigation.
    // Block and record all HTTP(S) requests in both engines instead.
    await p.route(/^https?:\/\//i, route => {
      errors.push('Report requested ' + route.request().url().slice(0, 100))
      return route.abort()
    })
    if (engine === chromium) await p.context().setOffline(true)
    for (const { path, selected, mode, i } of baselineFiles) {
      await p.goto(pathToFileURL(path).href)
      await p.locator('main canvas').waitFor()
      assert.equal(await get('kind').inputValue(), String(i))
      assert.equal(await get('layer').inputValue(), mode)
      if (mode === 'crossings') assert.equal(await get('threshold').inputValue(), '0.76')
      assert.equal(await get('readout').textContent(), selected)
      assert.equal(await get('pin').count(), 0)
      assert.equal(await get('report').count(), 0)
      await click(get('first'))
      await click(get('next'))
    }
    await p.goto(pathToFileURL(file).href)
    await p.locator('main canvas').waitFor()
    assert.equal(await get('leak').count(), 0)
    assert.match(await get('readout').textContent(), /-0/)
    await click(get('first'))
    assert.match(await get('readout').textContent(), /gap/)
    assert.deepEqual(errors, [])
    console.log(
      name,
      rows,
      'paired CSV samples,',
      panels,
      'layers,',
      baselineFiles.length,
      'offline comparisons and chart navigation',
    )
  } catch (e) {
    await p.screenshot({ path: join(out, name + '-diff-failed.png') })
    console.log(name, errors)
    throw e
  } finally {
    await p.close()
  }
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
    ])
      await test(browser, engine, w, h)
  } finally {
    await browser.close()
  }
}
