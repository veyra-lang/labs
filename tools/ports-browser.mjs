// Test the packed site from a subpath, then take the server out of reach.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { readFileSync as read } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { examples } from './ports-fixtures.mjs'

const directory = resolve(process.argv[2])
const types = {
  'index.html': 'text/html; charset=utf-8',
  'game.webmanifest': 'application/manifest+json',
  'sw.js': 'text/javascript',
  'icon-192.png': 'image/png',
  'icon-512.png': 'image/png',
}
const allowed = new Map()
for (const name of examples)
  for (const file of Object.keys(types))
    allowed.set('/store/' + name + '/' + file, {
      mime: types[file],
      data: read(join(directory, name, 'web', file)),
    })
const unavailable = new Set()
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1/').pathname
  if (unavailable.has(path.split('/')[2])) {
    res.writeHead(503)
    res.end('Origin unavailable')
    return
  }
  const item = allowed.get(path.endsWith('/') ? path + 'index.html' : path)
  if (!item) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, { 'Content-Type': item.mime, 'Cache-Control': 'no-store' })
  res.end(item.data)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
const engine = process.argv.includes('--webkit') ? webkit : chromium
let browser
try {
  browser = await engine.launch({
    headless: true,
    ...(engine === chromium && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  for (const id of examples) {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 393, height: 852 },
      locale: 'en-US',
      serviceWorkers: 'allow',
    })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('request', req => {
      if (/^https?:/.test(req.url()) && !req.url().startsWith(origin + '/'))
        errors.push('External request')
    })
    try {
      await page.goto(origin + '/store/' + id + '/')
      const profile = JSON.parse(read(join(directory, id, 'input.json')))
      const manifest = JSON.parse(read(join(directory, id, 'web/game.webmanifest')))
      async function ready() {
        await page.waitForFunction(
          () =>
            document.querySelector('canvas')?.width > 8 &&
            document.querySelector('#name')?.textContent.length,
        )
        assert.equal(await page.title(), manifest.name)
        assert.equal(await page.locator('[role="alert"]:visible').count(), 0)
        assert.equal(await page.locator('[data-control]').count(), profile.touch.length)
      }
      async function touchTargets() {
        const errors = await page.evaluate(() => {
          const problems = []
          const buttons = Array.from(document.querySelectorAll('button')).filter(
            b => b.getClientRects().length,
          )
          for (const b of buttons) {
            const r = b.getBoundingClientRect()
            const key = b.id || b.dataset.control
            if (r.width < 47.9 || r.height < 47.9) problems.push(key + ' too small')
            if (
              r.left < -0.1 ||
              r.top < -0.1 ||
              r.right > innerWidth + 0.1 ||
              r.bottom > innerHeight + 0.1
            )
              problems.push(key + ' outside')
            const focused = document.elementFromPoint(
              (r.left + r.right) / 2,
              (r.top + r.bottom) / 2,
            )
            if (!b.contains(focused)) problems.push(key + ' obscured')
          }
          return problems
        })
        assert.deepEqual(errors, [], id + ' touch layout ' + JSON.stringify(errors))
      }
      await ready()
      await page.waitForFunction(() => !!navigator.serviceWorker.controller)
      // A fresh URL avoids HTTP memory cache hits. The server refuses every
      // request for this project, even in engines that bypass service workers
      // when the browser automation protocol simulates an offline network.
      unavailable.add(id)
      if (engine === chromium) await context.setOffline(true)
      const response = await page.goto(origin + '/store/' + id + '/?reopen=offline')
      assert.equal(response.status(), 200)
      if (engine === chromium) assert.ok(response.fromServiceWorker())
      await ready()
      if (profile.kind === 'board') {
        await page.locator('#play').tap()
        await page.locator('#pause').waitFor({ state: 'visible' })
        await touchTargets()
        if (id === 'sparks') {
          const box = await page.locator('canvas').boundingBox()
          const scale = Math.min(box.width / 640, box.height / 380)
          await page.touchscreen.tap(
            box.x + box.width / 2 + (94 - 320) * scale,
            box.y + box.height / 2 + (242 - 190) * scale,
          )
          await page.waitForFunction(
            () => document.querySelector('#meters strong')?.textContent === '1',
          )
        } else await page.locator('[data-control]').last().tap()
        await page.locator('#pause').tap()
        await page.locator('#restart').tap()
      } else {
        await touchTargets()
        await page.locator('[data-control=jump]').tap()
        await page.locator('#restart').tap()
      }
      await page.setViewportSize({ width: 852, height: 393 })
      await page.waitForFunction(() => innerWidth > innerHeight)
      await ready()
      await touchTargets()
      await page.setViewportSize({ width: 320, height: 680 })
      await page.waitForFunction(() => innerWidth === 320)
      await touchTargets()
      assert.deepEqual(errors, [])
      console.log(engine.name(), id, 'offline restart, portrait, landscape and touch verified')
    } finally {
      await context.close()
    }
  }
} finally {
  if (browser) await browser.close()
  server.close()
}
