// Static site verification. Build the site once, or pass --docs=PATH
// to point at a separate local rendering of web/compilation.
import { mkdirSync, existsSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { chromium, webkit, firefox } from 'playwright-core'
import assert from 'node:assert/strict'
import { review, viewport } from '../../tools/workshop-review.mjs'
import { readManifest } from '../../src/index.mjs'

process.chdir(fileURLToPath(new URL('../..', import.meta.url)))
const base = resolve(process.argv.find(arg => arg.startsWith('--docs='))?.slice(7) ?? 'docs')
const output = resolve('.tmp/compile-page-check')
mkdirSync(output, { recursive: true })
const report = JSON.parse(read(join(base, 'benchmarks/compiler-corpus.json')))
const timing = JSON.parse(read(join(base, 'benchmarks/compilation.json')))
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname
  if (path === '/favicon.ico') return response.writeHead(204).end()
  if (!/^\/(?:assets|benchmarks)\/[a-zA-Z0-9._-]+$/.test(path) || !existsSync(join(base, path)))
    return response.writeHead(404).end()
  const type =
    {
      css: 'text/css',
      js: 'text/javascript',
      json: 'application/json',
      woff2: 'font/woff2',
      svg: 'image/svg+xml',
      html: 'text/html; charset=utf-8',
      wasm: 'application/wasm',
    }[path.split('.').at(-1)] || 'application/octet-stream'
  response.writeHead(200, { 'Content-Type': type })
  response.end(read(join(base, path)))
})
await new Promise((ok, fail) => {
  server.once('error', fail)
  server.listen(0, '127.0.0.1', ok)
})
server.unref()
const pageURL = new URL('http://127.0.0.1:' + server.address().port + '/benchmarks/compile.html')
const audit = read('node_modules/axe-core/axe.min.js', 'utf8')
const findings = []
for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch({ headless: true })
  try {
    const p = await browser.newPage({
      viewport: viewport(engine, { width: 1440, height: 940 }),
      acceptDownloads: true,
    })
    p.setDefaultTimeout(10000)
    p.on('pageerror', err => findings.push(engine.name() + ' ' + err.message))
    p.on('console', message => {
      if (message.type() === 'error')
        findings.push(engine.name() + ' ' + message.text().slice(0, 200))
    })
    p.on('request', req => {
      if (/^https?:/.test(req.url()) && !req.url().startsWith(pageURL.origin + '/'))
        findings.push('Unexpected request ' + req.url())
    })
    if (engine === chromium) await p.addInitScript({ content: audit })
    const $ = s => p.locator(s)
    await p.goto(pageURL.href)
    await p.evaluate(() => document.fonts.ready)
    assert.match(await $('#time').innerText(), /[\d]/)
    const shot = review(p, engine, 'compile')
    await shot('start')
    await shot('chart', '.ct-top', true)
    await $('#raw summary').click()
    await $('#corpus summary').click()
    assert.equal(await $('#corpus-table tbody tr').count(), report.rows.length)
    await $('#corpus-folder').selectOption('gallery')
    await $('#corpus-filter').fill('loom')
    assert.equal(await $('#corpus-table tbody tr:visible').count(), 1)
    assert.equal(await $('#corpus-count').textContent(), '1 program')
    if (engine === chromium) {
      await p.screenshot({ path: join(output, 'desktop.png'), fullPage: true })
      const violations = await p.evaluate(async () =>
        (await axe.run(document)).violations.map(v => [v.id, v.impact, v.nodes.map(n => n.target)]),
      )
      if (violations.length) findings.push(violations)
    }
    await shot('filter', '#corpus', true)
    await $('#corpus-filter').fill('')
    await $('#corpus-folder').selectOption('all')
    for (const width of [1440, 1024, 840, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 820 })
      for (const target of ['wasm', 'native', 'browser']) {
        await $('#target input[value="' + target + '"]').check()
        for (const id of ['price', 'route', 'atlas'])
          for (const phase of ['cold', 'warm', 'edit']) {
            await $('#phase').selectOption(phase)
            await $('#workload').selectOption(id)
            assert.equal(
              await $('#chart .ct-series').count(),
              target === 'native' ? 5 : target === 'wasm' ? 4 : 2,
            )
            const measure = await p.evaluate(() => ({
              page: document.documentElement.scrollWidth,
              readoutOverflow:
                document.querySelector('.ct-readout>strong').scrollWidth -
                document.querySelector('.ct-readout>strong').clientWidth,
            }))
            if (measure.page > width + 1 || measure.readoutOverflow > 12)
              findings.push({ width, target, id, phase, ...measure })
          }
      }
      if (width === 390 && engine === chromium)
        await p.screenshot({ path: join(output, 'mobile.png'), fullPage: true })
    }
    await p.setViewportSize({ width: 980, height: 850 })
    for (const id of ['chromium', 'webkit', 'firefox']) {
      await $('#browser').selectOption(id)
      const rows = timing.browser.samples
        .filter(
          row =>
            row.browser === id &&
            row.id === 'atlas' &&
            row.phase === 'edit' &&
            row.compiler === 'veyrac',
        )
        .sort((a, b) => a.round - b.round)
      const cells = await $('#samples tbody td:first-of-type').allTextContents()
      assert.deepEqual(
        cells.slice(0, -1),
        rows.map(r => r.ms.toFixed(3)),
      )
      assert.ok((await $('#commands').innerText()).includes(timing.browser.versions[id]))
    }
    await shot('browser', '.ct-top', true)
    await $('#target input[value="wasm"]').check()
    await $('#workload').selectOption('price')
    await $('#phase').selectOption('cold')
    const direct = timing.local.samples
      .filter(
        row =>
          row.target === 'wasm' &&
          row.id === 'price' &&
          row.phase === 'cold' &&
          row.compiler === 'veyrac',
      )
      .map(row => row.ms)
    const spread = await $('#spread').innerText()
    assert.ok(
      spread.includes(
        (direct.reduce((a, b) => a + b) / direct.length).toLocaleString('en-US', {
          maximumFractionDigits: 2,
        }),
      ),
    )
    assert.ok(
      spread.includes(Math.max(...direct).toLocaleString('en-US', { maximumFractionDigits: 2 })),
    )
    for (const [name, expected] of Object.entries({
      squares: 385,
      sequence: 144,
      dice: null,
      mask: 6,
      packet: 75,
      factorial: 2568,
      curve: 1,
      terrain: 123,
      tensor: 4,
    })) {
      await $('#example').selectOption(name)
      const metadata = name !== 'squares'
      await $('#metadata').setChecked(metadata)
      assert.equal(await $('#download').isVisible(), false)
      if (name === 'sequence') await $('#source').press('Control+Enter')
      else await $('#compile').click()
      await p.waitForFunction(
        () =>
          document.querySelector('#result').textContent.includes('→') ||
          document.querySelector('#result').classList.contains('invalid'),
      )
      const message = await $('#result').innerText()
      assert.match(message, /→/, name + ' ' + message)
      const downloading = p.waitForEvent('download')
      await $('#download').click()
      const module = new WebAssembly.Module(read(await (await downloading).path()))
      assert.equal(!!readManifest(module), metadata)
      const value = new WebAssembly.Instance(module, { math: Math }).exports.main(
        Number(await $('#argument').inputValue()),
      )
      assert.ok(message.includes('→ ' + value))
      if (expected === null) assert.ok(value >= 2 && value <= 12)
      else assert.equal(value, expected, name)
    }
    const waiting = p.waitForEvent('download')
    await $('a[download][href="compiler-corpus.json"]').click()
    assert.deepEqual(JSON.parse(read(await (await waiting).path())), report)
    await $('#source').fill('pub fn main(n:int)->int=n*7')
    await $('#argument').fill('6')
    assert.equal(await $('#download').isVisible(), false)
    await $('#compile').click()
    await p.waitForFunction(() => document.querySelector('#result').textContent.includes('→ 42'))
    assert.ok(await $('#edited').isVisible())
    await shot('compiled', '#try', true)
    await $('#source').fill('pub fn main(n:int)->int=missing')
    await $('#compile').click()
    await p.waitForFunction(() => document.querySelector('#result').textContent.includes('V8006'))
    assert.match(await $('#result').textContent(), /spelling of "missing"/)
    await shot('error', '#try', true)
    await $('#source').fill('pub fn main(n:int)->int {while true {} return 0}')
    await $('#compile').click()
    await p.waitForFunction(() => document.querySelector('#result').textContent.includes('Stopped'))
    await $('#restore').click()
    assert.match(await $('#result').innerText(), /Ready/)
    assert.ok(await $('#edited').isHidden())
    console.log(engine.name(), 'checked 162 combinations, 9 downloaded modules and the corpus')
  } finally {
    await browser.close()
  }
}
server.close()
write(join(output, 'findings.json'), JSON.stringify(findings, null, 2))
assert.deepEqual(findings, [])
