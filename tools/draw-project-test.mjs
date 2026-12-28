import assert from 'node:assert/strict'
import { readFileSync as file } from 'node:fs'
import { createServer } from 'node:http'
import { chromium, webkit, firefox } from 'playwright-core'

const html = file('docs/d/draw/index.html')
const type = process.argv.includes('--webkit')
  ? webkit
  : process.argv.includes('--firefox')
    ? firefox
    : chromium
const server = createServer((req, res) => {
  if (req.url?.split('?')[0] !== '/d/draw/') {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, { 'content-type': 'text/html;charset=UTF-8', 'cache-control': 'no-store' })
  res.end(html)
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const origin = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await type.launch({ headless: true })
  const problems = []
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 820 } : { width: 1320, height: 840 },
      hasTouch: mobile,
      isMobile: mobile && type !== firefox,
      permissions: [],
      acceptDownloads: true,
    })
    await context.route(/^https?:/, request => {
      const url = new URL(request.request().url())
      if (url.origin === origin && url.pathname === '/d/draw/') return request.continue()
      problems.push('Unexpected request')
      return request.abort()
    })
    await context.addInitScript({ content: file('node_modules/axe-core/axe.min.js', 'utf8') })
    const page = await context.newPage()
    page.on('pageerror', e => problems.push(e.message))
    page.on('console', message => {
      if (message.type() === 'error') problems.push(message.text().slice(0, 200))
    })
    page.setDefaultTimeout(7500)
    const at = id => page.locator('#' + id)
    const tap = id => (mobile ? at(id).tap() : at(id).click())
    const shot = async label => {
      await page.evaluate(() => window.sample.draw(0))
      return page.screenshot({
        path: '.tmp/draw-' + type.name() + '-' + (mobile ? 'phone' : 'desk') + '-' + label + '.png',
      })
    }
    const total = () => page.locator('#path-summary dd').allTextContents()
    const labels = () => page.evaluate(() => window.sample.scene.items.map(row => row.label))
    const checks = async () => {
      const result = await page.evaluate(async () => {
        const issues = (
          await axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations
        const names = [
          'header',
          '#tools',
          'dialog[open]',
          'dialog[open] button',
          '.page-actions',
          '.path-filters',
          '.path-view',
          '#tools button',
        ]
        const overflow = Array.from(document.querySelectorAll(names.join(',')))
          .filter(
            e =>
              e.clientWidth &&
              !e.closest('dialog:not([open])') &&
              e.scrollWidth - e.clientWidth > 3,
          )
          .map(e => [e.id, e.scrollWidth, e.clientWidth])
        return {
          overflow,
          violations: issues.map(i => [i.id, i.nodes.slice(0, 4).map(n => n.target)]),
        }
      })
      if (result.violations.length || result.overflow.length) problems.push(result)
    }
    async function grab(id, name) {
      const [download] = await Promise.all([page.waitForEvent('download'), tap(id)])
      assert.equal(download.suggestedFilename(), name)
      const bytes = file(await download.path())
      await download.delete()
      return bytes
    }
    async function image(id) {
      try {
        await page.waitForFunction(id => {
          const el = document.getElementById(id)
          return !!el.currentSrc && el.complete && el.naturalWidth > 0 && el.naturalHeight > 0
        }, id)
        // WebKit can report the fitted size as the natural size of an SVG.
        // Verify the source dimensions, then sample the actual raster.
        const drawing = await at(id).evaluate(el => {
          const root = new DOMParser().parseFromString(
            decodeURIComponent(el.currentSrc.split(',')[1]),
            'image/svg+xml',
          ).documentElement
          const pad = document.createElement('canvas')
          pad.width = 360
          pad.height = 246
          const g = pad.getContext('2d')
          g.drawImage(el, 0, 0, pad.width, pad.height)
          const data = g.getImageData(0, 0, pad.width, pad.height).data
          let ink = 0
          for (let i = 3; i < data.length; i += 4) ink += Number(data[i] > 0)
          return { width: root.getAttribute('width'), height: root.getAttribute('height'), ink }
        })
        assert.equal(drawing.width, '1200')
        assert.equal(drawing.height, '820')
        assert.ok(drawing.ink > 600, 'The actual diagram preview should contain geometry')
      } catch (error) {
        console.error(
          id,
          await at(id).evaluate(el => ({
            source: el.currentSrc.slice(0, 140),
            width: el.naturalWidth,
            height: el.naturalHeight,
            complete: el.complete,
            open: el.closest('dialog').open,
          })),
          problems,
        )
        await shot('image-error')
        throw error
      }
    }
    async function upload(bytes) {
      const [dialog] = await Promise.all([page.waitForEvent('filechooser'), tap('open-sheet')])
      await dialog.setFiles({
        name: 'shape-project.json',
        mimeType: 'application/json',
        buffer: bytes,
      })
    }
    async function project() {
      await tap('sheet-file')
      return grab('save-sheet', 'shape-project.json')
    }
    const go = async () => {
      await page.goto(origin + '/d/draw/?test=1&lang=' + (mobile ? 'ru' : 'en'))
      await page.waitForFunction(() => window.sample)
      await page.evaluate(() => document.fonts.ready)
    }
    await go()
    await shot('initial')
    await checks()
    await tap('paths')
    await image('path-preview')
    assert.deepEqual(await total(), ['4 / 4', '3', '4', '0'])
    assert.equal(await at('exit-source').inputValue(), '2')
    await shot('before')
    await checks()
    await tap('add-exit')
    await image('path-preview')
    assert.deepEqual(await total(), ['5 / 5', '3', '0', '1'])
    assert.equal(await at('path-end').inputValue(), '4')
    assert.equal(await page.locator('#ordered-steps li').count(), 4)
    await shot('after')
    await checks()
    await at('path-start').selectOption('4')
    await at('path-end').selectOption('0')
    assert.deepEqual(await total(), ['1 / 5', '3', '0', '1'])
    assert.equal(await at('ordered-steps').isVisible(), false)
    await at('path-start').selectOption('0')
    await at('path-end').selectOption('-1')
    const marked = await grab('save-route', 'marked-path.svg')
    const marks = await page.evaluate(text => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
      if (doc.querySelector('parsererror')) throw Error('Malformed SVG')
      return {
        badges: doc.querySelectorAll('circle').length,
        cycles: doc.querySelectorAll('polyline[stroke-dasharray]').length,
        route: [...doc.querySelectorAll('polyline[stroke="#06715b"]')].map(e => [
          e.dataset.from,
          e.dataset.to,
        ]),
      }
    }, String(marked))
    assert.deepEqual(marks, {
      badges: 4,
      cycles: 3,
      route: [
        ['shape0', 'shape1'],
        ['shape1', 'shape2'],
        ['shape2', 'shape4'],
      ],
    })
    await tap('show-route')
    await shot('marked')
    const onBoard = await page.evaluate(() => {
      const { app } = window.sample
      const pixels = app.g.getImageData(0, 0, app.c.width, app.c.height).data
      let green = 0
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] === 6 && pixels[i + 1] === 113 && pixels[i + 2] === 91) green++
      return green
    })
    assert.ok(onBoard > 50, 'The selected route must be visible on the actual canvas')
    await tap('shape1')
    await tap('rename')
    const label = 'Export <Review> & Save'
    await at('label').fill(label)
    await tap('apply')
    await tap('sketch')
    const saved = await project()
    const obj = JSON.parse(saved)
    assert.equal(obj.items[0].label, label)
    assert.equal(obj.items[0].k, 1)
    assert.equal(obj.items.length, 5)
    assert.equal(obj.links.length, 5)
    assert.equal(obj.model.corrections, 1)
    assert.equal(obj.show, false)
    const svg = await grab('export', 'shape-school.svg')
    assert.match(String(svg), /Export &lt;Review&gt; &amp; Save/)
    await tap('shape3')
    const next = await grab('weights', 'shapes.vyn')
    await go()
    const baseline = await project()
    assert.equal((await labels()).length, 4)
    await tap('sheet-file')
    await checks()
    const bad = structuredClone(obj)
    bad.links[0] = [0, 0]
    await upload(Buffer.from(JSON.stringify(bad)))
    await page.waitForSelector('#file-error:not([hidden])')
    assert.equal((await labels()).length, 4)
    await upload(saved)
    await image('file-preview')
    await shot('file')
    await checks()
    assert.equal((await labels()).length, 4)
    await tap('cancel-sheet')
    await upload(saved)
    await image('file-preview')
    await tap('accept-sheet')
    assert.equal((await labels())[0], label)
    assert.ok((await project()).equals(saved))
    assert.ok((await grab('export', 'shape-school.svg')).equals(svg))
    await tap('shape3')
    assert.ok((await grab('weights', 'shapes.vyn')).equals(next))
    await tap('undo')
    assert.ok((await project()).equals(saved))
    await tap('undo')
    assert.ok((await project()).equals(baseline))
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 650 })
      await tap('paths')
      await shot('small')
      await checks()
      await page.keyboard.press('Escape')
      await page.setViewportSize({ width: 844, height: 390 })
      await tap('sheet-file')
      await shot('landscape')
      await checks()
    }
    await context.close()
    console.log(
      type.name(),
      mobile ? 'touch' : 'mouse',
      saved.length,
      'bytes · graph, highlighted SVG, editable project, model continuation and undo',
    )
  }
  assert.deepEqual(problems, [])
} finally {
  await browser?.close()
  server.closeAllConnections()
  await new Promise(ok => server.close(ok))
}
