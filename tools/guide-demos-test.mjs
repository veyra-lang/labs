import { chromium, webkit } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { existsSync, mkdirSync, readFileSync as read } from 'node:fs'
import { demos } from '../web/guide/demos.mjs'
import { chapters } from '../web/guide/catalog.mjs'
const out = '.tmp/visual-review/guide'
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
mkdirSync(out, { recursive: true })
const ids = Object.keys(demos)
const all = ids.flatMap(id => demos[id].map(([label, url]) => ({ id, label, url })))
for (const { id, url } of all) {
  assert(chapters.find(c => c[0] === id))
  assert(existsSync('docs/' + url.split(/[?#]/)[0]), url)
  const content = read('docs/guide/' + id + '.html', 'utf8')
  assert(content.includes('href="../' + url + '"') && content.includes("frame-src 'self'"))
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({
    headless: true,
    ...(engine === chromium && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  try {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [320, 568],
    ]) {
      const touch = w < 600
      const p = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: touch,
        hasTouch: touch,
      })
      const errors = []
      p.on('pageerror', e => errors.push(e.message.slice(0, 200)))
      p.setDefaultTimeout(13000)
      const click = el => (touch ? el.tap() : el.click())
      const check = process.argv.includes('--all')
        ? all
        : all.filter(d =>
            [
              'volume',
              'builder',
              'voxels',
              'typescript',
              'trace',
              'relay',
              'voice',
              'offsets',
            ].includes(d.id),
          )
      const pages = process.argv.includes('--all')
        ? check
        : check.filter(d => w !== 320 || ['volume', 'builder'].includes(d.id))
      for (const { id, label, url } of pages) {
        const tag = engine.name() + '-' + w + '-' + id + '-' + url.split('/')[0]
        await p.goto(base + 'guide/' + id + '.html')
        const link = p.locator('.guide-demos').getByRole('link', { name: label, exact: true })
        if (id === 'volume') await p.locator('#sculpt[aria-busy=false]').waitFor()
        await click(link)
        const frame = p.frameLocator('#preview-host iframe')
        await frame.locator('body').waitFor({ state: 'attached' })
        await p.waitForFunction(
          () =>
            document.querySelector('#preview-host iframe')?.contentDocument?.body?.textContent
              .length > 50,
        )
        assert.equal(await p.locator('#preview-link').getAttribute('href'), base + url)
        const camera = /^(d\/voice|meet)\/index\.html$/.test(url)
        assert.equal(
          await p.locator('#preview-link').innerText(),
          camera ? 'Open for camera' : 'Open in a new tab',
        )
        if (id === 'volume') {
          await frame.locator('#coast-cut').waitFor()
          await click(frame.locator('#coast-cut'))
          assert.equal(await frame.locator('#coast-cut').getAttribute('aria-pressed'), 'true')
          await p.screenshot({ path: out + '/' + tag + '.png' })
        }
        await click(p.locator('#preview-close'))
        await p.locator('#preview-host iframe').waitFor({ state: 'detached' })
        assert.equal(await p.locator('#guide-preview').isVisible(), false)
        assert.equal(p.url(), base + 'guide/' + id + '.html')
        assert.deepEqual(errors, [], tag)
      }
      console.log(engine.name(), w, pages.length, 'frames launched and released')
      await p.close()
    }
  } finally {
    await browser.close()
  }
}
console.log(ids.length, 'chapters', all.length, 'destinations')
