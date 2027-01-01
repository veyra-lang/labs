// node tools/rover-editor-test.mjs --from=site [--webkit] [--desktop] [--shots=folder]
// All operations use loopback, a fresh account and locally generated user routes.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { webkit, chromium } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'

const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const touch = !process.argv.includes('--desktop')
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const sizes = touch
  ? [
      [390, 844],
      [320, 568],
      [568, 320],
      [844, 390],
      [768, 1024],
      [1024, 768],
    ]
  : [
      [1366, 768],
      [1024, 600],
      [1920, 1080],
    ]
const server = await preview({ site: arg('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport: { width: sizes[0][0], height: sizes[0][1] },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: 1,
  })
  const errors = []
  p.setDefaultTimeout(7000)
  p.on('pageerror', e => {
    errors.push(e.message)
    console.error(e.message.slice(0, 140), e.stack?.slice(0, 260))
  })
  const tap = node => node[touch ? 'tap' : 'click']()
  const hit = (kind, name) => tap(p.locator('[data-' + kind + '="' + name + '"]:visible').first())
  const click = name => hit('desk', name)
  const wait = name => p.waitForFunction(s => window.rally?.screen === s, name)
  const frames = () =>
    p.evaluate(
      () =>
        new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  const fit = async ([width, height]) => {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    await frames()
  }
  const shot = async name => {
    await frames()
    if (shots)
      await p.screenshot({
        path: shots + '/' + name + '-' + p.viewportSize().width + '.jpg',
        quality: 92,
      })
  }
  const range = async (selector, v) => {
    await p.locator(selector).evaluate((el, v) => {
      el.value = v
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, v)
    await frames()
  }
  const state = () =>
    p.evaluate(() => {
      const d = rally.pack.editor.desk.state
      return {
        id: d.proof.track.id,
        name: d.name,
        points: d.now.sketch.points,
        width: d.now.sketch.width,
        half: d.proof.track.nodes.map(p => p.width),
        props: d.now.sketch.props,
        mode: d.mode,
        zone: d.zone,
        ready: !!d.draft.ready,
        pick: d.pick,
        tool: d.tool,
        history: d.past.length,
      }
    })
  const coord = (part = 0, off = 0) =>
    p.evaluate(
      ([f, off]) => {
        const d = rally.pack.editor.desk.state,
          road = d.now.line,
          i = Math.round(road.count * f)
        return [
          d.w / 2 + (road.x[i] + off * d.info.nx[i] - d.view.x) * d.view.scale,
          d.h / 2 + (road.z[i] + off * d.info.nz[i] - d.view.z) * d.view.scale,
        ]
      },
      [part, off],
    )
  const spot = ([x, y]) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y))
  const inside = async selection => {
    const issues = await p.evaluate(selection => {
      const issues = []
      for (const el of document.querySelectorAll(selection)) {
        const b = el.getBoundingClientRect()
        if (!b.width || !b.height) continue
        const top = document.elementFromPoint(b.x + 0.5 * b.width, b.y + 0.5 * b.height)
        if (
          b.x < -0.5 ||
          b.y < -0.5 ||
          b.right > innerWidth + 0.5 ||
          b.bottom > innerHeight + 0.5 ||
          !top ||
          !el.contains(top)
        )
          issues.push([
            el.getAttribute('data-desk') ?? el.className,
            [b.x, b.y, b.width, b.height].map(Math.round),
            top?.className,
          ])
      }
      return issues
    }, selection)
    assert.deepEqual(issues, [], 'layout ' + JSON.stringify([p.viewportSize(), issues]))
  }
  await p.goto(server.url)
  await firstDrive(p)
  await p.evaluate(() => {
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
  })
  await hit('act', 'workshop')
  await wait('workshop')
  await hit('act', 'build')
  await wait('editor')
  await frames()
  const initial = await state()
  console.log('Inspect map and road on', sizes.length, 'layouts')
  for (const [w, h] of sizes) {
    await fit([w, h])
    await click('tool:line')
    await shot('map')
    await inside('.desk-tool,.desk-key,.line-commands .desk-chip,.desk-go,.desk-name,.desk-keep')
    const blocked = await p.evaluate(() => {
      const d = rally.pack.editor.desk.state
      const quality = []
      const map = d.el.map
      for (const { x, z } of d.now.sketch.points) {
        const u = d.w * 0.5 + (x - d.view.x) * d.view.scale
        const v = d.h * 0.5 + (z - d.view.z) * d.view.scale
        const control = document.elementFromPoint(u, v)
        if (control !== map) quality.push([u, v, control?.className])
      }
      return quality
    })
    assert.deepEqual(blocked, [], 'points at ' + w + ' ' + JSON.stringify(blocked))
    await click('tool:road')
    await shot('width')
    await inside(
      '.desk-key,.desk-go,.road-control .desk-chip,.road-width .desk-chip,.road-width input',
    )
  }
  await fit(sizes[0])
  await click('tool:line')
  const pin = await p.evaluate(() => {
    const d = rally.pack.editor.desk.state
    const { x, z } = d.now.sketch.points[2]
    return [d.w / 2 + (x - d.view.x) * d.view.scale, d.h / 2 + (z - d.view.z) * d.view.scale]
  })
  await spot(pin)
  await shot('point')
  await click('point-next')
  assert.equal((await state()).points.length, initial.points.length + 1)
  await click('undo')
  assert.equal((await state()).id, initial.id)
  await p.mouse.move(...pin)
  await p.mouse.down()
  await p.mouse.move(pin[0] + 10, pin[1] + 16, { steps: 4 })
  await p.mouse.up()
  assert.notEqual((await state()).id, initial.id)
  await click('undo')
  assert.equal((await state()).id, initial.id)
  await click('tool:road')
  console.log('Drive width changes through the builder, then undo and redo')
  await range('[data-slider=width]', 7.6)
  await click('all-road')
  const broad = await state()
  assert.deepEqual(
    broad.width.map(k => k[1]),
    [3.8],
  )
  assert.notEqual(broad.id, initial.id)
  await click('undo')
  assert.equal((await state()).id, initial.id)
  await click('redo')
  assert.equal((await state()).id, broad.id)
  await spot(await coord(0.28))
  await range('[data-slider=width]', 4.4)
  const local = await state()
  assert.ok(local.width.length > 1)
  assert.ok(Math.abs(Math.min(...local.half) - 2.2) < 0.06)
  assert.ok(Math.abs(Math.max(...local.half) - 3.8) < 0.06)
  await shot('local')
  await click('tool:items')
  await shot('palette')
  await click('catalog')
  await shot('library')
  const library = p.locator('.desk-catalog')
  assert.equal(await library.locator('.desk-tile').count(), 55)
  await library.locator('input').fill('Pallet')
  await tap(library.locator('[data-thing="12"]'))
  await spot(await coord(0.11, 1))
  await shot('object')
  await range('[data-slider=angle]', 75)
  await range('[data-slider=size]', 120)
  const moved = await state()
  assert.deepEqual(moved.props[0].slice(-2), [75, 1.2])
  await click('another')
  assert.equal((await state()).props.length, 2)
  await click('mirror')
  await click('spin')
  await shot('spin')
  await click('zoom-in')
  await click('zoom-in')
  await shot('magnify')
  await click('fit')
  await click('done')
  await click('tool:line')
  await click('mode:draw')
  console.log('Freehand stroke, undo and redraw from individual dots')
  const waves = Array.from({ length: 46 }, (_, i) => {
    const a = (i * Math.PI * 2) / 45
    const size = Math.min(sizes[0][0] * 0.32, sizes[0][1] * 0.25)
    return [sizes[0][0] * 0.5 + size * Math.cos(a), sizes[0][1] * 0.38 + size * 0.6 * Math.sin(a)]
  })
  await p.mouse.move(...waves[0])
  await p.mouse.down()
  for (const pt of waves.slice(1)) await p.mouse.move(...pt)
  await p.mouse.up()
  await shot('freehand')
  assert.equal((await state()).ready, true)
  await click('undo')
  assert.equal((await state()).ready, false)
  console.log('Trace a closed lap using the map')
  for (const [x, y] of [
    [0.15, 0.3],
    [0.45, 0.25],
    [0.8, 0.3],
    [0.85, 0.47],
    [0.65, 0.53],
    [0.25, 0.49],
  ]) {
    await spot([x * sizes[0][0], y * sizes[0][1]])
  }
  await shot('draft')
  assert.equal((await state()).ready, true)
  await click('undo')
  await click('redo')
  await click('soft:10')
  await click('use-ink')
  assert.notEqual((await state()).id, initial.id)
  assert.equal((await state()).mode, 'move')
  await shot('drawn')
  await click('undo')
  assert.equal((await state()).props.length, 2)
  const saved = await state()
  await click('keep')
  await click('import')
  await shot('file')
  const download = async name => {
    const [f] = await Promise.all([p.waitForEvent('download'), hit('route', name)])
    return readFile(await f.path(), 'utf8')
  }
  const rover = JSON.parse(await download('save'))
  assert.equal(rover.type, 'Rover Rally')
  assert.deepEqual(Object.keys(rover).sort(), ['code', 'type'])
  const csv = await download('csv')
  assert.match(csv, /^x,z,height,width/)
  const roads = JSON.stringify({
    class: 'DecalRoad',
    name: 'Harbour Sprint',
    nodes: [
      [0, 0, 0, 4],
      [60, 0, 3, 7],
      [60, 40, 1, 8],
      [0, 40, 0, 5],
    ],
  })
  const read = async (name, text) => {
    await p
      .locator('[data-route-file]')
      .setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) })
    await p.locator('.route-preview').waitFor()
  }
  const back = () => hit('route', 'back')
  await read('saved.rally', JSON.stringify(rover))
  await shot('rally-file')
  await back()
  await read('lap.csv', csv)
  await back()
  await read(
    'designed.tmj',
    JSON.stringify({
      type: 'map',
      layers: [
        {
          type: 'objectgroup',
          objects: [
            {
              name: 'A',
              polyline: [
                { x: 5, y: 5 },
                { x: 60, y: 5 },
                { x: 55, y: 40 },
                { x: 0, y: 50 },
              ],
            },
            {
              name: 'B',
              polygon: [
                { x: 10, y: 50 },
                { x: 10, y: 0 },
                { x: 80, y: 0 },
                { x: 90, y: 35 },
              ],
            },
          ],
        },
      ],
    }),
  )
  await p.locator('[data-route-choice]').selectOption('1')
  assert.equal(await p.locator('.route-file input[type=text]').inputValue(), 'B')
  await shot('tiled')
  await back()
  const gpx =
    '<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Private name</name><trkseg>' +
    [
      [0.0001, 0.0001],
      [0.0013, 0.0001],
      [0.0013, 0.0007],
      [0.0001, 0.0007],
    ]
      .map(([lon, lat], i) => `<trkpt lon="${lon}" lat="${lat}"><ele>${160 + i}</ele></trkpt>`)
      .join('') +
    '</trkseg></trk></gpx>'
  await read('lap.gpx', gpx)
  assert.equal(await p.locator('.route-file input[type=text]').inputValue(), 'Imported lap')
  await back()
  const turn =
    '<section name="bend"><attstr name="type" val="rgt"/><attnum name="radius" val="22" unit="m"/><attnum name="arc" val="180" unit="deg"/></section>'
  const straight =
    '<section name="straight"><attstr name="type" val="str"/><attnum name="lg" val="65" unit="m"/></section>'
  await read(
    'lap.xml',
    '<!DOCTYPE params SYSTEM "params.dtd"><params><section name="Main Track"><attnum name="width" unit="m" val="8"/><section name="Track Segments">' +
      (straight + turn).repeat(2) +
      '</section></section></params>',
  )
  await shot('segment')
  assert.equal(await p.locator('[data-route=confirm]').isEnabled(), true)
  await back()
  await p.locator('summary').click()
  await p.locator('textarea').fill('bad')
  await hit('route', 'read')
  await p.locator('.route-file-status.bad').waitFor()
  assert.equal((await state()).id, saved.id)
  await hit('route', 'close')
  await click('import')
  await read('items.level.json', roads)
  await shot('preview')
  for (const dims of sizes.slice(1, 3)) {
    await fit(dims)
    await shot('preview')
    await inside('[data-route=close],[data-route=confirm],[data-route=back]')
  }
  await fit(sizes[0])
  const add = p.locator('[data-route=confirm]')
  await range('[data-opt=angle]', 45)
  await p.waitForFunction(() => !document.querySelector('[data-route=confirm]').disabled)
  await tap(add)
  await p.waitForFunction(() => rally.pack.editor.desk.state.name === 'Harbour Sprint')
  assert.ok((await state()).width.length > 1)
  await shot('new')
  await p.waitForFunction(() => rally.pack.editor.desk.state.bot?.time > 0, null, {
    timeout: 12000,
  })
  await shot('tested')
  await click('drive')
  await wait('race')
  await p.waitForFunction(() => rally.race?.countdown <= 0, null, { timeout: 15000 })
  await shot('drive')
  await hit('act', 'desk')
  await wait('editor')
  assert.equal((await state()).name, 'Harbour Sprint')
  await click('close')
  await p.reload()
  await wait('home')
  await hit('act', 'workshop')
  await wait('workshop')
  await shot('shelf')
  assert.equal(
    await p.evaluate(
      id => rally.pack.editor.shelf.list.some(r => rally.pack.editor.shelf.numberOf(r) === id),
      saved.id,
    ),
    true,
  )
  assert.deepEqual(errors, [])
  console.log('Studio checks passed')
} finally {
  await browser?.close()
  await server.close()
}
