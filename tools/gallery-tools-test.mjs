import { chromium, firefox, webkit } from 'playwright-core'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { readFileSync as read, existsSync, mkdirSync, writeFileSync as write } from 'node:fs'
import assert from 'node:assert/strict'
import { compile, instantiate } from '../src/index.mjs'
import { replay } from '../web/network/link.mjs'
import { transcript } from '../gallery/link/log.mjs'
import { readCSV } from '../gallery/rows/csv.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const flags = process.argv.slice(2)
const option = key => flags.find(x => x.startsWith('--' + key + '='))?.split('=')[1]
const docs = resolve(option('docs') ?? 'docs')
const output = resolve('.tmp/gallery-tools-checks')
mkdirSync(output, { recursive: true })
const ids = ['rows', 'routes', 'attention', 'draw', 'loom', 'link', 'network']
const selected = (option('only') ?? ids.join(',')).split(',')
for (const id of selected) assert.ok(ids.includes(id), 'Unknown demo ' + id)
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (
    /^\/(?:network\/index\.html|assets\/[a-zA-Z0-9._-]+)$/.test(path) &&
    existsSync(join(docs, path))
  ) {
    const ext = path.split('.').at(-1)
    const type = {
      js: 'text/javascript',
      css: 'text/css',
      html: 'text/html; charset=utf-8',
      svg: 'image/svg+xml',
      woff2: 'font/woff2',
    }
    return res
      .writeHead(200, { 'Content-Type': type[ext] ?? 'application/octet-stream' })
      .end(read(join(docs, path)))
  }
  const allowed = /^\/d\/([a-z]+)\/(index\.html|probe\.bin)$/.exec(path)
  if (path === '/favicon.ico') return res.writeHead(204).end()
  if (!allowed || !ids.includes(allowed[1]) || !existsSync(join(docs, path)))
    return res.writeHead(404).end()
  res.writeHead(200, {
    'Content-Type': path.endsWith('.html')
      ? 'text/html; charset=utf-8'
      : 'application/octet-stream',
  })
  res.end(read(join(docs, path)))
})
await new Promise((ok, fail) => {
  server.once('error', fail)
  server.listen(0, '127.0.0.1', ok)
})
const origin = 'http://127.0.0.1:' + server.address().port
const results = [],
  problems = []
const near = (x, y, tolerance = 1e-5) =>
  assert.ok(Number.isFinite(x) && Math.abs(x - y) <= tolerance, x + ' differs from ' + y)

async function run(browser, platform, id) {
  const mobile = platform.endsWith('touch')
  const label = id + '-' + platform
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1350, height: 855 },
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: 1,
    acceptDownloads: true,
  })
  const page = await context.newPage()
  const errors = []
  let files = 0,
    gestures = 0,
    taps = 0
  let transports
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.setDefaultTimeout(7500)
  const session =
    mobile && platform.startsWith('chromium') ? await context.newCDPSession(page) : null
  const $ = s => page.locator(s)
  async function tap(s) {
    taps++
    if (mobile) await $(s).tap()
    else await $(s).click()
  }
  async function save(s, name) {
    const waiting = page.waitForEvent('download')
    await tap(s)
    const file = await waiting
    if (name) assert.equal(file.suggestedFilename(), name)
    const data = read(await file.path())
    assert.ok(data.length)
    files++
    return data
  }
  const get = name => page.evaluate(n => sample.app.get(n), name)
  const vals = name => page.evaluate(n => Array.from(sample.app.a[n]), name)
  async function paint() {
    if (id === 'network') return
    await page.evaluate(() => sample.draw(0))
  }
  async function gesture(list) {
    const pts = await page.evaluate(list => {
      const { app } = sample,
        r = app.c.getBoundingClientRect()
      return list.map(([x, y]) => [r.left + (x * r.width) / app.w, r.top + (y * r.height) / app.h])
    }, list)
    gestures++
    if (pts.length === 1) {
      if (mobile) await page.touchscreen.tap(...pts[0])
      else await page.mouse.click(...pts[0])
    } else if (session) {
      const touch = (type, p) =>
        session.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [],
        })
      await touch('touchStart', pts[0])
      for (const p of pts.slice(1)) await touch('touchMove', p)
      await touch('touchEnd', null)
    } else {
      await page.mouse.move(...pts[0])
      await page.mouse.down()
      for (const xy of pts.slice(1)) await page.mouse.move(...xy)
      await page.mouse.up()
    }
    await paint()
  }
  async function upload(s, name, buffer, mimeType) {
    const pending = page.waitForEvent('filechooser')
    await tap(s)
    await (await pending).setFiles({ name, buffer: Buffer.from(buffer), mimeType })
  }
  async function shot(stage) {
    await paint()
    const colours = await page.evaluate(() => {
      const plane = document.querySelector('#flight')
      const { g, c } = plane ? { c: plane, g: plane.getContext('2d') } : sample.app
      if (g.isContextLost?.()) return -1
      const pixels = g.getImageData(0, 0, c.width, c.height).data
      const seen = new Set()
      for (let i = 0; i < pixels.length; i += 4 * 137)
        seen.add(pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2])
      return seen.size
    })
    assert.ok(colours > 2, 'Canvas failed to paint in ' + stage + ' (' + colours + ' colours)')
    await page.screenshot({
      path: join(output, label + '-' + stage + '.png'),
      animations: 'disabled',
    })
  }
  async function attentionChecks() {
    const initial = await vals('weights')
    const links = await page.evaluate(() => sample.scene.links)
    const [x, y, w, h] = links[5]
    await gesture([[x + w / 2, y + h / 2]])
    assert.equal(await $('#position').inputValue(), '5')
    await $('#token').selectOption('1')
    assert.deepEqual(await vals('weights'), initial)
    assert.equal(await page.evaluate(() => sample.scene.comparison), 5)
    await shot('comparison')
    await tap('#temperature')
    await $('#temperature').press('ArrowRight')
    assert.equal(await page.evaluate(() => sample.scene.comparison), null)
    await tap('#features')
    await tap('#pair')
    const output = async expected => {
      near((await vals('output'))[3], expected)
      assert.ok((await $('#sum').innerText()).includes('[ ' + expected + ' '))
    }
    await output(4)
    await tap('#source-1')
    await output(6)
    assert.equal((await vals('weights'))[8], 0)
    await tap('#source-2')
    await output(3)
    assert.equal((await vals('weights'))[8], 0.5)
    await shot('pair')
    await tap('#source-0')
    await $('#v0').fill('10')
    await output(8)
    await $('#q0').fill('2')
    await $('#k0').fill('1')
    const expected = 6 + 4 / (1 + Math.exp(-1))
    near((await vals('output'))[3], expected)
    await $('#head-temperature').fill('2')
    await tap('#head-causal')
    near((await vals('output'))[3], 6 + 4 / (1 + Math.exp(-0.5)))
    const data = JSON.parse(await save('#head-export', 'attention-head.json'))
    assert.equal(data.tokens[1], 'B')
    assert.equal(data.causal, true)
    assert.equal(data.temperature, 2)
    assert.equal(data.query[4], 2)
    assert.equal(data.key[0], 1)
    assert.equal(data.value[0], 10)
    near(data.output[3], 6 + 4 / (1 + Math.exp(-0.5)))
    await tap('#head-close')
    assert.equal(await $('#temperature').inputValue(), '2')
    const csv = readCSV(String(await save('#save', 'attention-weights.csv')))
    assert.equal(csv.rows.length, 8)
    assert.deepEqual(
      csv.rows.flatMap(row => row.slice(1).map(Number)),
      data.weights,
    )
    await tap('#features')
    await tap('#words')
    await tap('#head-close')
    assert.deepEqual(await vals('weights'), initial)
  }
  async function loomChecks() {
    const initial = await vals('warp')
    await $('#pattern').selectOption('4')
    assert.equal(await get('required'), 2)
    const plain = await vals('warp')
    await tap('#undo')
    assert.equal(await $('#pattern').inputValue(), '0')
    assert.deepEqual(await vals('warp'), initial)
    await $('#pattern').selectOption('4')
    await paint()
    const { x, y, size } = await page.evaluate(() => sample.scene.grid)
    await gesture([[x + size * 0.5, y + size * 0.5]])
    assert.equal(await $('#pattern').inputValue(), '-1')
    assert.equal(await get('required'), 3)
    await tap('#draft-open')
    await $('#shafts').selectOption('2')
    assert.equal(await get('clashes'), 1)
    assert.equal(await get('edits'), 1)
    assert.equal(await $('#wif').isDisabled(), true)
    await shot('conflict')
    await tap('#repair')
    assert.equal(await get('clashes'), 0)
    assert.deepEqual(await vals('warp'), plain)
    await $('#end-0').selectOption({ value: '1' })
    assert.equal(await get('clashes'), 16)
    await tap('#regroup')
    await tap('#pick-next')
    assert.equal(await $('#lift-grid .chosen-pick button').textContent(), '2')
    await shot('plan')
    const body = String(await save('#wif', 'handloom.wif'))
    const sections = {}
    let current
    for (const line of body.trimEnd().split('\r\n')) {
      if (!line) continue
      if (line.startsWith('[')) current = sections[line.slice(1, -1)] = {}
      else {
        const [key, value] = line.split('=')
        current[key] = value
      }
    }
    assert.equal(sections.WIF.Version, '1.1')
    assert.equal(sections.WEAVING.Shafts, '2')
    assert.equal(sections.WEAVING['Rising Shed'], 'true')
    assert.equal(sections['COLOR TABLE'][1], '164,35,58')
    assert.equal(sections['COLOR TABLE'][2], '250,230,184')
    await tap('#draft-close')
    const csv = String(await save('#csv', 'drawdown.csv'))
      .trimEnd()
      .split('\r\n')
      .map(row => row.split(',').map(Number))
    assert.equal(csv.length, 16)
    const png = await save('#png', 'handloom.png')
    const repeated = await page.evaluate(async data => {
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0))
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const c = document.createElement('canvas')
      c.width = image.width
      c.height = image.height
      const g = c.getContext('2d')
      g.drawImage(image, 0, 0)
      image.close()
      const pixels = g.getImageData(0, 0, c.width, c.height).data
      const centers = Array.from({ length: 64 * 64 }, (_, i) => {
        const k = 4 * ((i % 64) * 24 + 12 + c.width * ((i >> 6) * 24 + 12))
        return [pixels[k], pixels[k + 1], pixels[k + 2], pixels[k + 3]]
      })
      return { width: c.width, height: c.height, centers }
    }, png.toString('base64'))
    assert.equal(repeated.width, 1536)
    assert.equal(repeated.height, 1536)
    for (let j = 0; j < 64; j++) {
      const raised = sections.LIFTPLAN[1 + (j % 16)].split(',')
      for (let i = 0; i < 64; i++) {
        const up = +raised.includes(sections.THREADING[1 + (i % 16)])
        assert.equal(csv[j % 16][i % 16], up)
        assert.equal(up, +((i + j) % 2 === 0))
        const [, green, , alpha] = repeated.centers[64 * j + i]
        assert.equal(alpha, 255)
        assert.equal(green < 100, !!up)
      }
    }
  }
  async function routeChecks() {
    const report = async () => readCSV(String(await save('#export', 'riders.csv')))
    const trace = async () => readCSV(String(await save('#track', 'rider-trace.csv')))
    assert.equal(await get('served'), 9)
    await tap('#bridge1')
    assert.equal(await get('served'), 8)
    await tap('#bridge1')
    for (const s of ['#jump', '#jump', '#minute', '#minute']) await tap(s)
    assert.equal(await get('now'), 12)
    assert.equal(await get('delivered'), 4)
    const before = await report()
    const history = await trace()
    assert.deepEqual(before.header, [
      'id',
      'x',
      'y',
      'deadline',
      'rider',
      'order',
      'arrival',
      'completion',
      'status',
      'as_of',
    ])
    assert.equal(before.rows.filter(row => row[8] === 'delivered').length, 4)
    const area = await page.evaluate(() => sample.scene.area)
    const point = (x, y) => [(x + 1) * area.w, (y + 1) * area.h]
    await gesture([point(4, 4), point(5, 5)])
    assert.equal(await $('#due').isDisabled(), true)
    await gesture([point(7, 6)])
    await tap('#bridge0')
    assert.equal(await get('served'), 8)
    assert.equal(await get('now'), 12)
    await shot('replan')
    const after = await report()
    const route = await trace()
    const prefix = trace => trace.rows.filter(row => row[4] === 'actual')
    assert.deepEqual(prefix(route), prefix(history))
    assert.deepEqual(prefix(route).slice(-2), [
      ['12', '1', '3', '2', 'actual'],
      ['12', '2', '13', '6', 'actual'],
    ])
    assert.equal(after.rows.filter(row => row[8] === 'unassigned').length, 1)
    for (const [i, row] of after.rows.entries()) {
      if (before.rows[i][8] === 'delivered') assert.deepEqual(row, before.rows[i])
      if (row[8] === 'unassigned') continue
      const [, x, y, due, r, , arrival, complete] = row
      assert.equal(+arrival + 1, +complete)
      assert.ok(+complete <= +due)
      for (const minute of [arrival, complete]) {
        const record = route.rows.find(([t, rider]) => t === minute && r === rider)
        assert.deepEqual(record.slice(2, 4), [x, y])
      }
    }
    await gesture([point(1, 7), point(2, 8)])
    assert.equal((await vals('stop.x'))[1], 2)
    assert.equal((await vals('stop.y'))[1], 8)
    await tap('#dispatch')
    await page.waitForFunction(() => sample.app.get('now') > 12)
    await tap('#dispatch')
    assert.equal(await $('#dispatch').getAttribute('aria-pressed'), 'false')
    await tap('#day')
    assert.equal(await get('now'), 0)
    assert.equal(await get('bridges'), 4)
    assert.equal((await vals('stop.x'))[1], 2)
  }
  async function drawChecks() {
    const view = page.viewportSize()
    await tap('#blank')
    const frame = await page.evaluate(() => sample.scene.frame)
    const coords = (x, y) => [frame.x + (x / 1200) * frame.w, frame.y + (y / 820) * frame.h]
    const oval = (x, y, w, h) =>
      Array.from({ length: 47 }, (_, j) => {
        const t = (2 * Math.PI * j) / 46
        return coords(x + w * Math.cos(t), y + h * Math.sin(t))
      })
    await gesture(oval(150, 340, 76, 74))
    assert.equal(await page.evaluate(() => sample.scene.items[0]?.k), 0)
    await tap('#shape1')
    assert.equal(await get('corrections'), 1)
    const model = await save('#weights', 'shapes.vyn')
    assert.equal(model.subarray(0, 4).toString(), 'VYN1')
    assert.equal(model.readUInt32LE(8), 14)
    await tap('#rename')
    await $('#label').fill('A < B & C')
    await tap('#apply')
    await gesture(oval(1040, 340, 82, 72))
    await gesture(oval(570, 340, 120, 198))
    await tap('#shape2')
    await tap('#connect')
    await gesture([coords(150, 340)])
    await gesture([coords(1040, 340)])
    const path = () => page.evaluate(() => sample.scene.links[0]?.path)
    const original = await path()
    assert.ok(original.length >= 4)
    assert.ok(original.some(([, y]) => y < 145 || y > 530))
    await shot('detour')
    await tap('#edit')
    await gesture([coords(570, 340), coords(570, 456), coords(570, 600)])
    const clear = await path()
    assert.ok(clear.every(([, y]) => y >= 250 && y <= 430))
    await gesture([coords(1040, 340), coords(1040, 250), coords(1040, 168)])
    const moved = await path()
    assert.notDeepEqual(moved.at(-1), clear.at(-1))
    await shot('moved')
    const svg = await save('#export', 'shape-school.svg')
    const data = await page.evaluate(text => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
      if (doc.querySelector('parsererror')) throw Error('SVG parse failure')
      const wire = doc.querySelector('polyline')
      return {
        box: doc.documentElement.getAttribute('viewBox'),
        items: doc.querySelectorAll('[id^="shape"]').length,
        label: doc.querySelector('text').textContent,
        src: wire.dataset.from,
        dst: wire.dataset.to,
        points: wire
          .getAttribute('points')
          .split(' ')
          .map(p => p.split(',').map(Number)),
      }
    }, String(svg))
    assert.deepEqual(data, {
      box: '0 0 1200 820',
      items: 3,
      label: 'A < B & C',
      src: 'shape0',
      dst: 'shape1',
      points: moved,
    })
    await page.setViewportSize(mobile ? { width: 844, height: 390 } : { width: 435, height: 835 })
    await page.evaluate(
      () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
    )
    assert.ok(svg.equals(await save('#export', 'shape-school.svg')))
    await page.setViewportSize(view)
    await tap('#erase')
    assert.equal(await page.evaluate(() => sample.scene.links.length), 0)
    await tap('#undo')
    assert.ok(svg.equals(await save('#export', 'shape-school.svg')))
    await tap('#restart')
    const originalWeights = await save('#weights')
    assert.ok(!model.equals(originalWeights))
    await upload('#loadModel', 'shapes.vyn', model, 'application/octet-stream')
    await page.waitForFunction(() =>
      /loaded|загружена/.test(document.querySelector('#message').textContent),
    )
    assert.ok(model.equals(await save('#weights')))
    await tap('#undo')
    assert.ok(originalWeights.equals(await save('#weights')))
  }
  async function networkChecks() {
    const binary = compile(read('examples/prediction.vey', 'utf8')).bytes
    assert.match(await $('#next-input').textContent(), /#4$/)
    assert.match(await $('#held-inputs').textContent(), /^4 /)
    assert.ok(await $('#retry').isEnabled())
    await tap('#retry')
    assert.match(await $('#next-input').textContent(), /#9$/)
    await tap('#skip')
    assert.equal(await $('#stale').textContent(), '1')
    assert.equal(await $('#error').textContent(), '0.00%')
    await shot('recovered')
    const data = await save('#save-trace', 'kite-run.json')
    const saved = JSON.parse(data)
    assert.equal(saved.state.tick, 24)
    assert.equal(saved.events[4].status, 'stale')
    assert.equal(saved.events[4].retry, 9)
    assert.equal(saved.events[4].packet.length, 36)
    assert.equal(replay(binary, saved).model.read().gap, 0)
    await tap('#check-trace')
    assert.match(await $('#trace-state').textContent(), /Verified/)
    await $('#cursor').press('Home')
    assert.match(await $('#tick').textContent(), /^Tick 0 /)
    await $('#cursor').press('ArrowRight')
    assert.match(await $('#tick').textContent(), /^Tick 1 /)
    await tap('#once')
    assert.equal(await $('#tick').textContent(), 'Tick 2')
    const invalid = structuredClone(saved)
    invalid.events[4].retry = 1
    await upload('#import-trace', 'invalid.json', JSON.stringify(invalid), 'application/json')
    await page.waitForFunction(() =>
      /Could not open/.test(document.querySelector('#trace-state').textContent),
    )
    assert.equal(await $('#tick').textContent(), 'Tick 2')
    await upload('#import-trace', 'kite-run.json', data, 'application/json')
    await page.waitForFunction(() =>
      /Verified/.test(document.querySelector('#trace-state').textContent),
    )
    assert.ok((await save('#save-trace')).equals(data))
    await tap('#new-trace')
    await $('#delay').press('Home')
    await tap('#jitter')
    await tap('#gust')
    assert.match(await $('#note').textContent(), /Immediate reply/)
    assert.equal(await $('#error').textContent(), '0.00%')
    await tap('#drop')
    await tap('#skip')
    assert.match(await $('#retries').textContent(), /1 lost · 1 resent/)
    await tap('#hold')
    for (let i = 0; i < 6; i++) await tap('#skip')
    assert.equal(await $('#pending').textContent(), '90 / 90')
    await tap('#hold')
    assert.equal(await $('#pending').textContent(), '0 / 90')
    await tap('#reset')
    await tap('#gust')
    await tap('#once')
    assert.notEqual(await $('#error').textContent(), '0.00%')
    for (let i = 0; i < 3; i++) await tap('#skip')
    assert.equal(await $('#error').textContent(), '0.00%')
    assert.match(await $('#note').textContent(), /Caught up/)
    await $('#flight').press('ArrowDown')
    await tap('#check-trace')
    await tap('#example-loss')
  }
  async function linkChecks() {
    const vm = instantiate(compile(read('gallery/link/sim.vey', 'utf8')))
    await tap('#timeline')
    assert.match(await $('#medium').textContent(), /Simulation|Модель/)
    assert.equal(await $('#echo-log .stale').count(), 2)
    assert.equal(await $('#echo-log .accepted').count(), 10)
    await shot('reorder')
    const trace = await save('#echo-save', 'pulse-trace.json')
    assert.equal(transcript(vm.module, JSON.parse(trace)).stale, 2)
    await tap('#echo-order')
    assert.equal(await $('#echo-log .stale').count(), 0)
    assert.match(await $('#echo-summary').textContent(), /No reordering|Перестановок нет/)
    await tap('#echo-start')
    await tap('#echo-next')
    assert.equal(await $('#echo-index').textContent(), '1 / 12')
    await upload('#echo-import', 'trace.json', trace, 'application/json')
    await page.waitForFunction(() =>
      /From file|Из файла/.test(document.querySelector('#medium').textContent),
    )
    assert.equal(await $('#echo-log .stale').count(), 2)
    await tap('#echo-close')
    assert.equal(await get('sent'), 0)
    await tap('#probe')
    await page.waitForFunction(() => document.querySelector('#message').textContent.includes('#41'))
    await tap('#connect')
    await page.waitForFunction(() => !document.querySelector('#connect').disabled)
    transports = { webrtc: null, messageChannel: 0 }
    const rtc = await page.evaluate(() => sample.scene.rtc)
    if (rtc) {
      await page.waitForFunction(() => sample.app.get('arrived') >= 4)
      const ordered = await get('arrived')
      await $('#policy').selectOption({ value: '0' })
      await page.waitForFunction(() => !document.querySelector('#connect').disabled)
      const unordered = await page.evaluate(() => sample.scene.rtc)
      if (unordered) await page.waitForFunction(() => sample.app.get('arrived') >= 4)
      transports.webrtc = { ordered, unordered: unordered ? await get('arrived') : null }
      if (unordered) await tap('#connect')
    } else {
      assert.equal(await $('#transport').inputValue(), 'tab')
      assert.equal(await page.evaluate(() => sample.scene.active), false)
      transports.reason = await $('#canvas').getAttribute('data-transport-error')
    }
    await $('#transport').selectOption('tab')
    await tap('#connect')
    await page.waitForFunction(() => sample.scene.active && sample.app.get('arrived') > 6)
    assert.equal(await page.evaluate(() => sample.scene.rtc), false)
    const [w, h] = await page.evaluate(() => [sample.app.w, sample.app.h])
    await gesture([
      [w * 0.4, h * 0.3],
      [w * 0.45, h * 0.4],
      [w * 0.52, h * 0.5],
      [w * 0.56, h * 0.47],
    ])
    await tap('#connect')
    transports.messageChannel = await get('arrived')
    await tap('#timeline')
    assert.match(await $('#medium').textContent(), /MessageChannel/)
    const local = JSON.parse(await save('#echo-save'))
    assert.equal(local.transport, 'MessageChannel')
    assert.equal(local.ordered, null)
    assert.equal(transcript(vm.module, local).accepted, transports.messageChannel)
    await tap('#echo-close')
  }
  async function rowChecks() {
    assert.equal(await get('selected'), 1048576)
    await tap('#inspect')
    await tap('#next')
    assert.equal(await $('#details tbody td').first().textContent(), '31')
    await tap('#close-rows')
    await upload(
      '#open',
      'records.csv',
      'x,y,note\r\n0,0,start\r\n49,50,"A,\nB"\r\n49.99,50.2,=formula()\r\n100,100,end\r\n,9,missing',
      'text/csv',
    )
    await page.waitForFunction(() => sample.app.get('rows') === 5)
    assert.equal(await get('selected'), 4)
    await paint()
    // Both middle records fall in the same histogram and density bins.
    assert.equal(
      await page.evaluate(
        () =>
          sample.app.a.xBin[1] === sample.app.a.xBin[2] &&
          sample.app.a.yBin[1] === sample.app.a.yBin[2],
      ),
      true,
    )
    const plot = await page.evaluate(() => sample.scene.plot)
    await gesture(
      [
        [0.36, 0.34],
        [0.495, 0.34],
        [0.495, 0.67],
        [0.36, 0.67],
        [0.36, 0.34],
      ].map(([x, y]) => [plot.x + plot.size * x, plot.y + plot.size * (1 - y)]),
    )
    assert.equal(await get('selected'), 1)
    await shot('lasso')
    await tap('#inspect')
    assert.deepEqual(await $('#details tbody td').allTextContents(), ['2', '49', '50', 'A,\nB'])
    const chosen = readCSV(String(await save('#save-rows', 'filtered.csv')))
    assert.deepEqual(chosen.rows, [['49', '50', 'A,\nB']])
    await tap('#close-rows')
    await tap('#erase')
    assert.equal(await get('selected'), 4)
    const all = readCSV(String(await save('#export', 'filtered.csv')))
    assert.equal(all.rows[2][2], "'=formula()")
    await upload('#open', 'constant.csv', 'x,y\n7,5\n7,6\n7,7', 'text/csv')
    await page.waitForFunction(() => sample.app.get('rows') === 3)
    await paint()
    const c = await page.evaluate(() => sample.scene.charts[0])
    assert.equal(c.rangeText, '= 7')
    await gesture([
      [c.x + 10, c.y + 15],
      [c.x + 25, c.y + 15],
    ])
    assert.equal(await get('selected'), 0)
    assert.ok(
      ['Empty', 'Пусто'].includes(await page.evaluate(() => sample.scene.charts[0].rangeText)),
    )
    assert.equal(String(await save('#export')), 'x,y\r\n')
    await tap('#clear')
    assert.equal(await get('selected'), 3)
  }
  try {
    await page.goto(
      id === 'network'
        ? origin + '/network/index.html?loss=1'
        : origin + '/d/' + id + '/index.html?test&lang=' + (mobile ? 'ru' : 'en'),
    )
    await page.waitForFunction(
      () => window.sample || document.querySelector('#next-input')?.textContent,
    )
    if (id === 'network') await page.evaluate(() => document.fonts.ready)
    await shot('initial')
    const checks = {
      attention: attentionChecks,
      rows: rowChecks,
      loom: loomChecks,
      routes: routeChecks,
      draw: drawChecks,
      link: linkChecks,
      network: networkChecks,
    }
    await checks[id]()
    await shot('finished')
    for (const viewport of [
      { width: 320, height: 627 },
      { width: 1150, height: 708 },
    ]) {
      await page.setViewportSize(viewport)
      await page.evaluate(
        () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
      )
      await shot(viewport.width)
      const over = await page.evaluate(() =>
        ['header', '#tools', 'body']
          .filter(s => document.querySelector(s))
          .filter(s => {
            const el = document.querySelector(s)
            return el.scrollWidth > el.clientWidth + 1
          }),
      )
      assert.deepEqual(over, [])
    }
    assert.deepEqual(errors, [])
    const entry = {
      id,
      platform,
      files,
      taps,
      gestures,
      drag: session ? 'touch' : 'mouse',
      transports,
    }
    console.log(entry)
    results.push(entry)
  } catch (err) {
    await page.screenshot({ path: join(output, label + '-error.png') }).catch(() => {})
    console.error(label, err, errors)
    problems.push(label)
  } finally {
    await context.close()
  }
}

try {
  const variants = {
    'chromium-mouse': chromium,
    'chromium-touch': chromium,
    'webkit-touch': webkit,
    'firefox-mouse': firefox,
  }
  for (const name of option('platform')?.split(',') ?? Object.keys(variants)) {
    const browser = await variants[name].launch({
      headless: true,
      ...(variants[name] === chromium ? { args: ['--disable-gpu'] } : {}),
    })
    try {
      for (const id of selected) await run(browser, name, id)
    } finally {
      await browser.close()
    }
  }
  write(join(output, 'results.json'), JSON.stringify({ results, problems }, null, 2) + '\n')
  assert.deepEqual(problems, [])
} finally {
  server.close()
}
