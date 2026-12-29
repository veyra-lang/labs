import { chromium, webkit, firefox } from 'playwright-core'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { resolve, join, extname } from 'node:path'
import { readFileSync as read, existsSync, mkdirSync, writeFileSync as write } from 'node:fs'
import assert from 'node:assert/strict'
import { review, viewport } from './workshop-review.mjs'
import { entries, route } from '../web/workshop/entries.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const flags = process.argv.slice(2)
const option = key => flags.find(x => x.startsWith('--' + key + '='))?.split('=')[1]
const base = resolve(option('docs') ?? 'docs')
const only = option('only')?.split(',')
const selected = entries.filter(([id]) => !only || only.includes(id))
const output = resolve('.tmp/workshop-checks')
mkdirSync(output, { recursive: true })
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (
    !/^\/(?:assets|workshop|benchmarks)\/[a-zA-Z0-9._-]+$/.test(path) ||
    !existsSync(join(base, path))
  ) {
    res.writeHead(404).end()
    return
  }
  const type = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
  }[extname(path)]
  res.writeHead(200, { 'Content-Type': type ?? 'application/octet-stream' })
  res.end(read(join(base, path)))
})
await new Promise((ok, fail) => {
  server.once('error', fail)
  server.listen(0, '127.0.0.1', ok)
})
const origin = 'http://127.0.0.1:' + server.address().port
const csv = bytes =>
  bytes
    .toString()
    .trimEnd()
    .split(/\r?\n/)
    .map(line => line.split(','))
const approx = (a, b, tolerance = 1e-5) =>
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tolerance, a + ' expected ' + b)
const evidence = []
const problems = []

function verifyPose(data) {
  const world = []
  assert.equal(data.parents.length, data.matrices.length)
  for (const [i, p] of data.parents.entries()) {
    const k = 3 * i
    const mix = j => data.from[k + j] + (data.to[k + j] - data.from[k + j]) * data.blend
    const x = mix(0),
      y = mix(1)
    const delta = data.to[k + 2] - data.from[k + 2]
    const theta = data.from[k + 2] + data.blend * Math.atan2(Math.sin(delta), Math.cos(delta))
    const [angle, ox, oy] = p === -1 ? [0, 0, 0] : world[p]
    const px = ox + Math.cos(angle) * x - Math.sin(angle) * y
    const py = oy + Math.sin(angle) * x + Math.cos(angle) * y
    const rotation = angle + theta
    world.push([rotation, px, py])
    const c = Math.cos(rotation),
      s = Math.sin(rotation)
    const actual = data.matrices[i].transform
    assert.equal(actual.length, 6)
    for (const [j, n] of [c, s, -s, c, px, py].entries()) approx(actual[j], n, 0.0001)
  }
}
async function pixels(page, width, height, fill) {
  const raw = await page.evaluate(
    ({ width, height, fill }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const g = canvas.getContext('2d')
      g.fillStyle = fill
      g.fillRect(0, 0, width, height)
      return canvas.toDataURL('image/png').split(',')[1]
    },
    { width, height, fill },
  )
  return Buffer.from(raw, 'base64')
}
async function verifyAtlas(page, png, meta, colors) {
  assert.equal(png.readUInt32BE(0), 0x89504e47)
  assert.equal(png.readUInt32BE(16), meta.width)
  assert.equal(png.readUInt32BE(20), meta.height)
  for (const [i, a] of meta.sprites.entries()) {
    assert.ok(
      a.x >= meta.padding &&
        a.y >= meta.padding &&
        a.x + a.width + meta.padding <= meta.width &&
        a.y + a.height + meta.padding <= meta.height,
    )
    for (const b of meta.sprites.slice(0, i)) {
      const pad = 2 * meta.padding
      assert.ok(
        a.x + a.width + pad <= b.x ||
          b.x + b.width + pad <= a.x ||
          a.y + a.height + pad <= b.y ||
          b.y + b.height + pad <= a.y,
      )
    }
  }
  const image = await page.evaluate(
    async ({ base64, meta }) => {
      const bitmap = await createImageBitmap(
        new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: 'image/png' }),
      )
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const g = canvas.getContext('2d')
      g.drawImage(bitmap, 0, 0)
      const data = g.getImageData(0, 0, canvas.width, canvas.height).data
      const inside = new Uint8Array(canvas.width * canvas.height)
      const sprites = meta.sprites.map(s => {
        let filled = 0
        const palette = new Set()
        for (let y = s.y; y < s.y + s.height; ++y)
          for (let x = s.x; x < s.x + s.width; ++x) {
            const i = y * canvas.width + x
            inside[i] = 1
            if (data[4 * i + 3]) {
              filled++
              palette.add(Array.from(data.slice(4 * i, 4 * i + 4)).join(','))
            }
          }
        return { filled, colors: [...palette].slice(0, 4) }
      })
      let overflow = 0
      for (let i = 0; i < inside.length; i++) if (!inside[i] && data[i * 4 + 3]) overflow++
      bitmap.close()
      return { sprites, overflow }
    },
    { base64: png.toString('base64'), meta },
  )
  assert.equal(image.overflow, 0, 'No painted pixels outside the exported rectangles')
  for (const [i, s] of image.sprites.entries()) {
    assert.ok(s.filled > 0)
    if (colors) {
      assert.deepEqual(s.colors, [colors[i]])
      assert.equal(s.filled, meta.sprites[i].width * meta.sprites[i].height)
    }
  }
}

async function exercise(browser, engine, id) {
  const touch = engine === webkit
  const p = await browser.newPage({
    viewport: viewport(engine, { width: touch ? 390 : 1420, height: touch ? 844 : 1024 }),
    hasTouch: touch,
    acceptDownloads: true,
  })
  const errors = [],
    exports = []
  const result = { engine: engine.name(), input: touch ? 'touch' : 'mouse', id, exports }
  p.setDefaultTimeout(7500)
  p.on('pageerror', error => errors.push(String(error)))
  p.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  p.on('request', req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(origin + '/')) errors.push(req.url())
  })
  if (engine === chromium) await p.addInitScript({ content: axe })
  const shot = review(p, engine, id)
  const sample = p.locator('#sample')
  const byLabel = name => sample.getByLabel(name, { exact: true })
  const button = name => sample.getByRole('button', { name, exact: true })
  const click = locator => (touch ? locator.tap() : locator.click())
  const run = name => click(button(name))
  const metric = name => sample.locator('[data-metric="' + name + '"] strong').textContent()
  const expand = name => click(sample.locator('summary').filter({ hasText: name }).first())
  const save = async (name, expected) => {
    const done = p.waitForEvent('download')
    await run(name)
    const download = await done
    assert.equal(download.suggestedFilename(), expected)
    const bytes = read(await download.path())
    exports.push({ file: expected, bytes: bytes.length })
    return bytes
  }
  const json = async (name, file) => JSON.parse(await save(name, file))
  const upload = (name, buffer, mimeType = 'text/plain') => ({
    name,
    mimeType,
    buffer: Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer),
  })
  try {
    await p.goto(origin + '/workshop/' + route(id))
    await p.evaluate(() => document.fonts.ready)
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
    if (flags.includes('--screenshots'))
      await p.screenshot({ path: join(output, id + '-' + engine.name() + '.png') })
    assert.equal(await sample.getAttribute('data-view'), id)
    assert.equal(await p.locator('a[href*="0.1.3"]').count(), 0)
    if (engine === chromium) {
      const issues = await p.evaluate(async () =>
        (await window.axe.run(document)).violations.map(item => [
          item.id,
          item.nodes.map(n => n.target),
        ]),
      )
      if (issues.length) errors.push(issues)
    }
    await shot('start')
    switch (id) {
      case 'sheet': {
        assert.equal(await metric('Batch total'), '$5,760')
        await byLabel('Quantity').press('ArrowRight')
        assert.match(await sample.textContent(), /10 \/ 65,536 cells/)
        await run('Raise batch price by $1')
        assert.equal(await metric('Products updated'), '128')
        assert.match(await sample.textContent(), /384 \/ 65,536 cells/)
        await shot('changed', '#sample', true)
        const rows = csv(await save('Save batch CSV', 'quotes.csv'))
        assert.deepEqual(rows[0], ['item', 'unit_price', 'quantity', 'subtotal', 'quote'])
        assert.equal(rows.length, 129)
        let total = 0
        for (const [i, raw] of rows.slice(1).entries()) {
          const n = i === 0 ? 4 : 3 + (i % 8)
          assert.deepEqual(raw.map(Number), [i + 1, 7, n, 7 * n, 7 * (n + 1)])
          total += 7 * (n + 1)
        }
        assert.equal(await metric('Batch total'), '$' + total.toLocaleString('en-US'))
        await run('Undo')
        assert.equal(await byLabel('Shared price').inputValue(), '6')
        const list = sample.getByRole('listbox')
        await click(list.getByRole('option').nth(1))
        assert.equal(await sample.locator('h2').textContent(), 'Item 2')
        await list.press('End')
        assert.equal(await sample.locator('h2').textContent(), 'Item 16384')
        assert.ok((await list.getByRole('option').count()) <= 18)
        await list.press('Home')
        await run('Reset batch')
        assert.equal(await metric('Batch total'), '$5,760')
        break
      }
      case 'series': {
        await run('Go to peak')
        assert.equal(await metric('Worst frame'), '173.8 ms')
        await shot('peak', '#sample', true)
        await run('Earlier')
        assert.notEqual(await metric('Index'), '610,791')
        await run('Entire trace')
        await expand('Use your own frame times')
        await sample.locator('textarea').fill('12, 49, -, 4, 49, 1')
        await run('Load trace')
        assert.equal(await metric('Index'), '1')
        assert.equal(await metric('Missing'), '1')
        assert.equal(await sample.locator('[data-peak]').getAttribute('data-peak'), '1')
        const rows = csv(await save('Save visible bins', 'frame-bins.csv'))
        assert.equal(rows.length, 7)
        assert.deepEqual(rows[2].map(Number), [1, 2, 1, 49, 1, 49, 0])
        assert.deepEqual(rows[3], ['2', '3', '', '', '', '', '1'])
        await run('Go to peak')
        assert.equal(await metric('Index'), '1')
        await sample.locator('textarea').fill('-,-,-')
        await run('Load trace')
        assert.equal(await metric('Worst frame'), 'No data')
        assert.ok(await button('Go to peak').isDisabled())
        await sample.locator('textarea').fill('-13')
        await run('Load trace')
        assert.match(await sample.getByRole('alert').textContent(), /nonnegative/)
        await shot('error', '#sample [role=alert]')
        break
      }
      case 'graph': {
        await run('Remove cycle')
        assert.equal(await metric('Cyclic modules'), '0')
        await run('Introduce cycle')
        await expand('Map your own imports')
        await sample.locator('textarea').fill('A -> B\nB -> C\nC -> B\nC -> D')
        await run('Apply links')
        assert.equal(await metric('Cyclic modules'), '2')
        // Compact charts include the upstream count in the accessible name.
        const moduleB = sample.getByRole('button', { name: /^B(?: \d+ upstream)?, select module$/ })
        assert.equal(await moduleB.getAttribute('aria-pressed'), 'false')
        await click(moduleB)
        assert.equal(await moduleB.getAttribute('aria-pressed'), 'true')
        assert.equal(await metric('Downstream'), '2')
        await shot('cycle', '#sample', true)
        const graph = await json('Save graph JSON', 'modules.json')
        assert.equal(graph.changed, 1)
        assert.equal(graph.nodes[graph.changed].name, 'B')
        assert.equal(
          await moduleB.getAttribute('aria-label'),
          graph.portrait ? 'B 1 upstream, select module' : 'B, select module',
        )
        assert.deepEqual(graph.affected, [2, 3])
        assert.deepEqual(graph.cycles, [['B', 'C']])
        const axis = graph.portrait ? 'y' : 'x'
        const cross = graph.portrait ? 'x' : 'y'
        assert.equal(graph.nodes[1][axis], graph.nodes[2][axis])
        assert.notEqual(graph.nodes[1][cross], graph.nodes[2][cross])
        assert.ok(
          graph.nodes[0][axis] < graph.nodes[1][axis] &&
            graph.nodes[3][axis] > graph.nodes[2][axis],
        )
        await sample.locator('textarea').fill('not a link')
        await run('Apply links')
        assert.match(await sample.getByRole('alert').textContent(), /arrow/)
        await shot('error', '#sample [role=alert]')
        break
      }
      case 'vectors': {
        const list = sample.locator('.ranked')
        const before = await list.textContent()
        await run('Double all features')
        assert.equal(await list.textContent(), before)
        assert.match(await sample.textContent(), /Every score and rank stayed/)
        await byLabel('Warmth').press('End')
        assert.notEqual(await list.textContent(), before)
        await shot('adjusted', '#sample', true)
        const rows = csv(await save('Save ranking CSV', 'biomes.csv'))
        assert.equal(rows.length, 11)
        let prior = Infinity
        for (const row of rows.slice(1)) {
          const n = Number(row[2]),
            a = row.slice(3, 7).map(Number),
            b = row.slice(7).map(Number)
          const cosine =
            a.reduce((sum, v, i) => sum + v * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b))
          approx(n, cosine, 1e-6)
          assert.ok(n <= prior)
          prior = n
        }
        await byLabel('Start with').selectOption('1')
        assert.match(await list.textContent(), /all-zero/)
        assert.ok(await button('Save ranking CSV').isDisabled())
        await run('Reset terrain')
        break
      }
      case 'text': {
        const search = sample.locator('input[type=search]')
        await search.fill('gravity')
        if ((await sample.locator('.results li').count()) === 0) {
          assert.match(await sample.textContent(), /No exact word matched/)
          // The live gallery may describe Tidal Arms using stars rather
          // than orbit. Only an indexed suggestion can return a document.
          const suggestions = await sample.locator('.word-choice').allTextContents()
          const topic = suggestions.find(word =>
            ['orbit', 'stars', 'tidal', 'gravitational', 'galactic'].includes(word),
          )
          assert.ok(topic, 'Expected an indexed astronomy term')
          await run(topic)
          assert.equal(await search.inputValue(), topic)
          assert.ok((await sample.locator('.results li').count()) > 0)
          assert.equal(await sample.locator('.results a[href*="/d/orbit/"]').count(), 1)
        }
        await shot('suggestions', '#sample', true)
        await expand('Replace the corpus')
        await sample.locator('textarea').fill('moon orbit\nstars and sky\norbit orbit\n')
        await run('Index documents')
        await search.fill('gravity')
        assert.equal(await sample.locator('.results li').count(), 0)
        await run('orbit')
        assert.equal(await sample.locator('.results li').count(), 2)
        const result = await json('Save matches JSON', 'matches.json')
        assert.equal(result.query, 'orbit')
        assert.equal(result.documents, 3)
        assert.deepEqual(
          result.matches.map(hit => hit.document),
          [3, 1],
        )
        assert.equal(result.matches[0].text, 'orbit orbit')
        assert.ok(result.matches[0].score > result.matches[1].score)
        await sample.locator('textarea').fill('')
        await run('Index documents')
        assert.equal(await metric('Documents'), '0')
        await run('Reset documents')
        break
      }
      case 'join': {
        assert.equal(await metric('Joined rows'), '8')
        await run('Keep first payment per ID')
        assert.equal(await metric('Joined rows'), '4')
        await run('Undo')
        assert.equal(await metric('Joined rows'), '8')
        await shot('duplicates', '#sample', true)
        const data = await json('Save join audit', 'join-audit.json')
        assert.deepEqual(data.groups[0], { key: 'A12', orders: 2, payments: 3, rows: 6 })
        assert.equal(data.pairs.length, 8)
        assert.deepEqual(
          data.pairs.slice(0, 6).map(p => [p.order, p.payment]),
          [
            [1, 1],
            [1, 2],
            [1, 3],
            [2, 1],
            [2, 2],
            [2, 3],
          ],
        )
        await byLabel('Order IDs').fill('')
        assert.equal(await metric('Orders left out'), '0')
        assert.equal(await metric('Unlinked payments'), '6')
        await byLabel('Payment order IDs').fill('')
        assert.match(await sample.textContent(), /Both inputs are empty/)
        assert.equal(await metric('Joined rows'), '0')
        await shot('empty', '#sample', true)
        const empty = await json('Save join audit', 'join-audit.json')
        assert.equal(empty.orders, 0)
        assert.equal(empty.payments, 0)
        assert.deepEqual(empty.pairs, [])
        break
      }
      case 'diff': {
        const before = '\uFEFFΑβγδε\r\nsecond\nthird\rlast'
        const after = '\uFEFFΑβγδε\r\nsecond\r\nthird\rlast\n'
        const inputs = sample.locator('input[type=file]')
        await inputs.first().setInputFiles(upload('old.txt', before))
        await inputs.last().setInputFiles(upload('new.txt', after))
        await p.waitForFunction(() =>
          [...document.querySelectorAll('#sample textarea')].every(x => x.value.includes('Αβγδε')),
        )
        assert.deepEqual(await save('Download original', 'before.vey'), Buffer.from(before))
        assert.deepEqual(await save('Download edited', 'after.vey'), Buffer.from(after))
        await shot('endings', '#sample', true)
        const edits = await json('Save edit script', 'line-edits.json')
        for (const [omit, text] of [
          ['insert', before],
          ['remove', after],
        ])
          assert.equal(
            edits
              .filter(e => e.op !== omit)
              .map(e => e.text)
              .join(''),
            text,
          )
        await byLabel('Edited line endings').selectOption('1')
        assert.deepEqual(
          await save('Download edited', 'after.vey'),
          Buffer.from(after.replace(/\r\n?|\n/g, '\r\n')),
        )
        await run('Swap sides')
        await run('Try mixed endings')
        await byLabel('Edited').fill('new')
        assert.match(await sample.locator('.changes').textContent(), /\+ new/)
        break
      }
      case 'atlas': {
        const input = sample.locator('input[type=file]')
        await byLabel('Padding').press('ArrowRight')
        await shot('sprites', '#sample', true)
        const generated = await json('Save JSON', 'atlas.json')
        assert.equal(generated.sprites.length, 46)
        await verifyAtlas(p, await save('Save PNG', 'atlas.png'), generated)
        const red = await pixels(p, 4, 3, 'red')
        const blue = await pixels(p, 2, 6, 'blue')
        await input.setInputFiles([
          upload('red.png', red, 'image/png'),
          upload('blue.png', blue, 'image/png'),
        ])
        await p.waitForFunction(() =>
          document
            .querySelector('#sample canvas')
            .getAttribute('aria-label')
            .startsWith('2 sprites'),
        )
        await byLabel('Selected sprite').selectOption('1')
        assert.equal(await metric('Sprite size'), '2 × 6')
        const meta = await json('Save JSON', 'atlas.json')
        assert.deepEqual(
          meta.sprites.map(s => [s.name, s.width, s.height]),
          [
            ['red.png', 4, 3],
            ['blue.png', 2, 6],
          ],
        )
        await verifyAtlas(p, await save('Save PNG', 'atlas.png'), meta, [
          '255,0,0,255',
          '0,0,255,255',
        ])
        await input.setInputFiles(upload('bad.png', 'bad', 'image/png'))
        await sample.getByRole('alert').waitFor()
        await shot('error', '#sample [role=alert]')
        await p.evaluate(() => {
          const decode = window.createImageBitmap
          window.createImageBitmap = async (...args) => {
            const bitmap = await decode(...args)
            if (args[0].name === 'slow.png') {
              await new Promise(resolve => {
                window.finishDecode = resolve
              })
              return {
                width: bitmap.width,
                height: bitmap.height,
                close() {
                  bitmap.close()
                  window.closedBitmap = true
                },
              }
            }
            return bitmap
          }
        })
        await input.setInputFiles(upload('slow.png', red, 'image/png'))
        await p.waitForFunction(() => !!window.finishDecode)
        await run('Reset')
        await p.evaluate(() => window.finishDecode())
        await p.waitForFunction(() => window.closedBitmap === true)
        const restored = await json('Save JSON', 'atlas.json')
        assert.equal(restored.sprites.length, 46)
        assert.equal(restored.padding, 3)
        assert.equal(restored.width, 512)
        break
      }
      case 'rig': {
        await run('Target pose')
        const blend = byLabel('Blend')
        assert.equal(await blend.inputValue(), '1')
        await run('Play')
        await p.waitForFunction(
          () => Number(document.querySelector('#sample input[type=range]').value) < 1,
        )
        await run('Pause')
        const at = Number(await blend.inputValue())
        assert.ok(at > 0.7, 'Playback should begin at the selected target.')
        await run('Play')
        await run('Pause')
        assert.ok(
          Math.abs(Number(await blend.inputValue()) - at) < 0.35,
          'Resume should keep the prior phase.',
        )
        await run('Target pose')
        const old = await metric('Hand position')
        await byLabel('Target angle (°)').press('Home')
        assert.notEqual(await metric('Hand position'), old)
        await run('Hide joints')
        await run('Show joints')
        await shot('pose', '#sample', true)
        const pose = await json('Save pose JSON', 'pose.json')
        assert.equal(pose.blend, 1)
        assert.equal(pose.parents.length, 15)
        verifyPose(pose)
        await run('Reset pose')
        verifyPose(await json('Save pose JSON', 'pose.json'))
        break
      }
      case 'profile': {
        const source = (a, b) =>
          JSON.stringify({
            nodes: [
              { id: 1, children: [2, 3], callFrame: { functionName: 'frame' } },
              {
                id: 2,
                callFrame: { functionName: 'tick', url: 'app.js', lineNumber: 4, columnNumber: 0 },
              },
              {
                id: 3,
                callFrame: { functionName: 'tick', url: 'app.js', lineNumber: 4, columnNumber: 8 },
              },
            ],
            samples: [2, 3],
            timeDeltas: [a, b],
          })
        const inputs = sample.locator('input[type=file]')
        await inputs
          .first()
          .setInputFiles(upload('a.cpuprofile', source(100, 300), 'application/json'))
        await inputs
          .last()
          .setInputFiles(upload('b.cpuprofile', source(200, 200), 'application/json'))
        await sample.locator('[title="app.js:5:9"]').waitFor()
        await p.waitForFunction(
          () =>
            document.querySelector('#sample').textContent.includes('a.cpuprofile') &&
            document.querySelector('#sample').textContent.includes('b.cpuprofile'),
        )
        await click(sample.locator('[title="app.js:5:9"]'))
        await byLabel('Show').selectOption('1')
        await byLabel('Sort').selectOption('1')
        assert.equal(await metric('Change'), '-25.000 pp')
        await shot('comparison', '#sample', true)
        const report = await json('Save comparison', 'profile-changes.json')
        assert.equal(report.locations.length, 3)
        assert.deepEqual(
          report.locations.filter(x => x.name === 'tick').map(x => [x.line, x.column, x.delta]),
          [
            [4, 8, -100],
            [4, 0, 100],
          ],
        )
        await byLabel('Function or location').fill(':5:1')
        assert.equal(await metric('Locations'), '1')
        await inputs.last().setInputFiles(upload('bad.json', '{}', 'application/json'))
        await sample.getByRole('alert').waitFor()
        await shot('error', '#sample [role=alert]')
        await run('Reset profiles')
        assert.equal(await sample.getByRole('alert').count(), 0)
        break
      }
      case 'renderer': {
        await click(sample.locator('.tag').first())
        await run('Rotate keys')
        assert.equal(await sample.locator('.tag').nth(1).textContent(), 'A · 1')
        const keyInfo = await sample.locator('#key-result').textContent()
        assert.match(keyInfo, /1 DOM move/)
        await expand('Data table')
        await run('Next')
        await run('13')
        assert.match(await sample.locator('figure [role=status]').textContent(), /13 \/ 320/)
        assert.equal(await sample.locator('#key-result').textContent(), keyInfo)
        await run('Reverse keys')
        assert.match(await sample.locator('figure [role=status]').textContent(), /13 \/ 320/)
        assert.equal(await button('A · 1').count(), 1)
        await byLabel('Second wave').press('Home')
        await shot('sorted', '#sample', true)
        const points = csv(await save('Save points CSV', 'waves.csv'))
        assert.equal(points.length, 321)
        for (const [i, point] of points.slice(1).entries())
          assert.deepEqual(point.map(Number), [i + 1, i, +Math.sin(i * 0.07).toFixed(3)])
        break
      }
      default:
        throw Error('Missing interaction test for ' + id)
    }
    const widths = engine === chromium ? [1440, 1024, 840, 768, 390, 320] : [touch ? 390 : 1250]
    for (const width of widths) {
      await p.setViewportSize({ width, height: 820 })
      const overflow = await p.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      assert.ok(overflow <= 1, 'Horizontal overflow ' + overflow + ' px at ' + width)
    }
    assert.ok(exports.length > 0)
    assert.deepEqual(errors, [])
    result.ok = true
    console.log(engine.name(), id, result.input, exports.length + ' exports verified')
  } catch (error) {
    problems.push({ engine: engine.name(), id, error: String(error), errors })
    console.error(engine.name(), id, String(error).slice(0, 500))
    await p
      .screenshot({ path: join(output, 'failure-' + engine.name() + '-' + id + '.png') })
      .catch(() => {})
  } finally {
    evidence.push(result)
    await p.close()
  }
}
try {
  assert.ok(selected.length)
  for (const engine of [chromium, webkit, firefox]) {
    if (option('engine') && option('engine') !== engine.name()) continue
    const browser = await engine.launch({ headless: true })
    try {
      for (const [id] of selected) await exercise(browser, engine, id)
    } finally {
      await browser.close()
    }
  }
} finally {
  await new Promise(done => {
    server.close(done)
    server.closeAllConnections()
  })
  write(join(output, 'report.json'), JSON.stringify({ evidence, problems }, null, 2))
}
assert.ok(evidence.length)
if (problems.length)
  throw Error(problems.length + ' workshop scenarios failed. See .tmp/workshop-checks/report.json.')
