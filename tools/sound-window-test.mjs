import assert from 'node:assert/strict'
import { readFileSync as file } from 'node:fs'
import { createServer } from 'node:http'
import { chromium, webkit } from 'playwright-core'
import { numericFile } from '../tests/sound-window-data.mjs'

const html = file('docs/d/sound/index.html')
const type = process.argv.includes('--webkit') ? webkit : chromium
const server = createServer((req, res) => {
  if (req.url?.split('?')[0] !== '/d/sound/') {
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
      isMobile: mobile,
      permissions: [],
      acceptDownloads: true,
    })
    await context.route(/^https?:/, request => {
      const url = new URL(request.request().url())
      if (url.origin === origin && url.pathname === '/d/sound/') return request.continue()
      problems.push('Unexpected request')
      return request.abort()
    })
    await context.addInitScript(() => {
      // This suite validates bytes and interactions without a playback path.
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: class {
          constructor() {
            window.attemptedAudio = true
            throw Error('Playback disabled by numerical test')
          }
        },
      })
    })
    await context.addInitScript({ content: file('node_modules/axe-core/axe.min.js', 'utf8') })
    const page = await context.newPage()
    page.on('pageerror', e => problems.push(e.message))
    const at = id => page.locator('#' + id)
    const click = id => (mobile ? at(id).tap() : at(id).click())
    const touch = async (x, y) => (mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
    const read = id => at(id).textContent()
    const screenshot = label =>
      page.screenshot({
        path:
          '.tmp/sound-' + type.name() + '-' + (mobile ? 'phone' : 'desk') + '-' + label + '.png',
      })
    const check = async () => {
      const result = await page.evaluate(async () => {
        const issues = (
          await axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations
        const names = [
          '#restorer',
          '#windowStart',
          '#graphDeck',
          '#waveWindow',
          '#timePlot',
          '#bounds',
          '#readLevel',
          '#monitor',
          '#listenRow',
          '#brushHint',
          '#restorer button',
          '#tools button',
          '#tools label',
        ]
        const overflow = Array.from(document.querySelectorAll(names.join(',')))
          .filter(
            e =>
              e.clientWidth &&
              !e.closest('dialog:not([open])') &&
              e.scrollWidth - e.clientWidth > 2 &&
              e.id !== 'windowStart',
          )
          .map(e => [e.id, e.scrollWidth, e.clientWidth])
        return {
          overflow,
          violations: issues.map(i => [i.id, i.nodes.slice(0, 4).map(n => n.target)]),
        }
      })
      if (result.violations.length || result.overflow.length) problems.push(result)
    }
    async function input(bytes, name) {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('track')])
      await chooser.setFiles({ name, buffer: bytes, mimeType: 'audio/wav' })
      await page.waitForFunction(
        name =>
          document.getElementById('clipName').textContent === name &&
          !document.getElementById('save').disabled,
        name,
      )
    }
    async function grab(mode, name) {
      await at('audition').selectOption(mode)
      const [download] = await Promise.all([page.waitForEvent('download'), click('save')])
      assert.equal(download.suggestedFilename(), name + '.wav')
      const bytes = file(await download.path())
      await download.delete()
      return bytes
    }
    await page.goto(origin + '/d/sound/?test=1&lang=' + (mobile ? 'ru' : 'en'))
    await page.waitForFunction(() => window.sample)
    const sample = numericFile()
    const { sr, frames, offset, bits, align, bytes, value } = sample
    await input(bytes, 'two-channels.wav')
    assert.match(await read('recordFormat'), /44100/)
    assert.match(await read('bounds'), /0\.00–12\.00/)
    await at('windowStart').fill('1.25')
    await at('windowStart').blur()
    await page.waitForFunction(() =>
      document.querySelector('#bounds').textContent.startsWith('1.25'),
    )
    await click('windowEnd')
    await page.waitForFunction(() =>
      document.querySelector('#bounds').textContent.startsWith('3.00'),
    )
    assert.match(await read('timeTicks'), /15/)
    await at('previewChannel').selectOption('left')
    const signal = () => page.evaluate(() => window.sample.app.a.input[0])
    assert.equal(await signal(), 0.25)
    await at('previewChannel').selectOption('right')
    assert.equal(await signal(), -0.125)
    const plot = await at('timePlot').boundingBox()
    for (const time of [8, 10.5])
      await touch(plot.x + (plot.width * time) / 12, plot.y + (plot.height * (360 - 60)) / 340)
    const [first, last] = await page.evaluate(() =>
      ['first', 'last'].map(k => window.sample.app.get(k)),
    )
    const lo = frames - 12 * sr + Math.round((first * sr) / 24000)
    const hi = frames - 12 * sr + Math.round((last * sr) / 24000)
    assert.ok(lo < 12 * sr && lo > 10 * sr && hi > 13 * sr)
    await screenshot('window')
    await check()
    await click('exportInfo')
    assert.match(await read('fileData'), new RegExp('PCM ' + bits))
    await screenshot('details')
    await check()
    await click('closeAudioInfo')
    const original = await grab('input', 'original')
    const filtered = await grab('clean', 'filtered')
    const removed = await grab('removed', 'removed')
    assert.ok(bytes.equals(original))
    assert.equal(filtered.length, bytes.length)
    assert.equal(removed.length, bytes.length)
    assert.ok(
      filtered.subarray(0, offset + lo * align).equals(bytes.subarray(0, offset + lo * align)),
    )
    assert.ok(filtered.subarray(offset + hi * align).equals(bytes.subarray(offset + hi * align)))
    assert.ok(removed.subarray(offset, offset + lo * align).every(v => v === 0))
    assert.ok(removed.subarray(offset + hi * align, offset + frames * align).every(v => v === 0))
    for (let ch = 0; ch < 2; ch++) {
      let changes = 0
      for (let i = lo; i < hi; i++) {
        const before = value(bytes, i, ch),
          after = value(filtered, i, ch)
        assert.equal(before, after + value(removed, i, ch))
        changes += Number(before !== after)
      }
      assert.ok(changes > 1000, 'Verify each channel separately')
    }
    await at('previewChannel').selectOption('mix')
    assert.deepEqual(
      await page.evaluate(() => ['first', 'last'].map(k => window.sample.app.get(k))),
      [first, last],
    )
    assert.ok(
      filtered.equals(await grab('clean', 'filtered')),
      'Previewing a different channel must not change rendered channels',
    )
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 650 })
      await page.waitForTimeout(100)
      await screenshot('small')
      await check()
    }
    const short = numericFile({ channels: 1, sr: 24000, bits: 16, duration: 3 })
    await input(short.bytes, 'short.wav')
    assert.equal(await at('previewChannel').isVisible(), false)
    assert.equal(await at('windowSeek').isVisible(), false)
    assert.ok((await grab('input', 'original')).equals(short.bytes))
    assert.equal(await page.evaluate(() => window.attemptedAudio), undefined)
    await context.close()
    console.log(
      type.name(),
      mobile ? 'touch' : 'mouse',
      sr,
      bits,
      'frames',
      frames,
      'changed interval',
      [lo, hi],
      'integer reconstruction exact',
    )
  }
  assert.deepEqual(problems, [])
} finally {
  await browser?.close()
  server.closeAllConnections()
  await new Promise(ok => server.close(ok))
}
