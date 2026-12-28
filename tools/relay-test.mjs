import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright-core'
import { startServer } from '../packages/relay/server.mjs'
import assert from 'node:assert/strict'

const host = '127.0.0.1'
const root = fileURLToPath(new URL('../', import.meta.url))
const has = key => process.argv.includes('--' + key)
export const cover = has('cover')
const viewport = { width: 1120, height: 710 }
const axe = read(root + 'node_modules/axe-core/axe.min.js', 'utf8')

export async function audit(page) {
  const issues = await page.evaluate(async script => {
    if (!globalThis.axe) {
      const node = document.createElement('script')
      node.textContent = script
      document.head.append(node)
    }
    const result = await globalThis.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return result.violations.map(v => [v.id, v.nodes.slice(0, 5).map(n => n.target.join(','))])
  }, axe)
  assert.deepEqual(issues, [])
}

export async function layout(page) {
  const result = await page.evaluate(() => ({
    viewport: window.innerWidth,
    content: document.documentElement.scrollWidth,
    cropped: [...document.querySelectorAll('button,label span,h1,h2')]
      .filter(el => el.offsetWidth > 0 && el.scrollWidth > el.clientWidth + 2)
      .map(el => el.id || el.textContent.slice(0, 32)),
  }))
  assert.ok(result.content <= result.viewport + 1, JSON.stringify(result))
  assert.deepEqual(result.cropped, [])
}

export async function fixture(fn) {
  process.chdir(root)
  mkdirSync('.tmp', { recursive: true })
  const engine = has('webkit') ? webkit : chromium
  const browser = await engine.launch({ headless: true })
  const problems = []
  const pages = createServer((req, res) => {
    const match = /^\/veyra\/(rpc|meet)\/(?:index\.html)?(?:\?.*)?$/.exec(req.url)
    if (!match) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(read('docs/' + match[1] + '/index.html'))
  })
  let local, turn, closed
  try {
    pages.listen(0, host)
    await once(pages, 'listening')
    const origin = 'http://' + host + ':' + pages.address().port
    if (!has('static-only')) local = await startServer({ port: 0 })
    const offline = has('no-rtc')
    if (!offline && !existsSync('.tmp/loopback-turn'))
      throw Error('Build the test-only tools/rtc loopback relay first or use --no-rtc')
    let config = null
    if (!offline) {
      turn = spawn('.tmp/loopback-turn', [], { stdio: ['pipe', 'pipe', 'inherit'] })
      closed = once(turn, 'close')
      const credential = randomBytes(32).toString('hex')
      const listening = once(createInterface({ input: turn.stdout }), 'line', {
        signal: AbortSignal.timeout(6000),
      })
      turn.stdin.write(credential + '\n')
      const [port] = await listening
      assert.match(port, /^\d+$/)
      config = {
        iceTransportPolicy: 'relay',
        iceServers: [
          { urls: 'turn:127.0.0.1:' + port + '?transport=udp', username: 'test', credential },
        ],
      }
    }
    async function context({ locale = 'en', ...options } = {}) {
      const ctx = await browser.newContext({ locale, viewport, permissions: [], ...options })
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url())
        if (
          url.protocol === 'data:' ||
          url.protocol === 'blob:' ||
          url.origin === origin ||
          url.origin === local?.origin
        )
          return route.continue()
        problems.push('Unexpected request outside the fixture')
        return route.abort()
      })
      // Playwright's init script runs before the page policy is parsed.
      // No TURN credentials or test switches are present in site code.
      await ctx.addInitScript(
        ({ config, axe }) => {
          if (config) {
            const Peer = window.RTCPeerConnection
            window.RTCPeerConnection = class extends Peer {
              constructor(options) {
                super({ ...options, ...config })
              }
            }
          }
          Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: {
              getUserMedia() {
                throw Error('Physical capture is forbidden in this fixture')
              },
              getDisplayMedia() {
                throw Error('Physical capture is forbidden in this fixture')
              },
            },
          })
          window.addEventListener(
            'securitypolicyviolation',
            () => (window.__policyViolation = true),
          )
        },
        { config },
      )
      await ctx.addInitScript({ content: axe })
      ctx.on('page', page => {
        page.on('pageerror', error =>
          problems.push(error.name + ': ' + error.message.slice(0, 120)),
        )
        page.on('console', msg => {
          if (msg.type() === 'error') problems.push('Browser error: ' + msg.text().slice(0, 100))
        })
      })
      return ctx
    }
    await fn({
      browser,
      context,
      origin: origin + '/veyra',
      server: local?.origin,
      local,
      rtc: !offline,
      engine: engine.name(),
    })
    assert.deepEqual(problems, [])
    console.log(engine.name(), 'loopback pages passed')
  } catch (error) {
    if (problems.length) console.error('Fixture diagnostics', problems)
    for (const ctx of browser.contexts())
      for (const tab of ctx.pages()) {
        console.error(
          await tab
            .evaluate(() => ({
              page: location.pathname,
              phase: document.body?.dataset.step ?? document.body?.dataset.phase,
              issue: document.getElementById('entry-error')?.textContent,
              csp: !!window.__policyViolation,
            }))
            .catch(() => ({ page: 'unloaded' })),
        )
      }
    throw error
  } finally {
    await browser.close()
    if (turn) {
      turn.stdin.end()
      await closed
    }
    if (local) await local.close()
    pages.closeAllConnections()
    await new Promise(resolve => pages.close(resolve))
  }
}

async function testRPC({ context, origin, server, rtc }) {
  const ctx = await context()
  const page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  async function visit(url) {
    await page.goto(url + '/rpc/')
    await page.waitForSelector('body[data-phase="ready"]')
    await page.evaluate(() => document.fonts.ready)
    await layout(page)
  }
  async function run(transport) {
    await page.selectOption('#transport', transport)
    await page.click('#run')
    await page.waitForFunction(() => ['verified', 'failed'].includes(document.body.dataset.phase))
    assert.equal(
      await page.getAttribute('body', 'data-phase'),
      'verified',
      await page.textContent('#error'),
    )
    assert.equal(await page.locator('.result-row').count(), 2)
    assert.equal(await page.evaluate(() => window.__policyViolation), undefined)
    console.log(transport, await page.textContent('#summary'))
    await layout(page)
  }
  await visit(origin)
  assert.ok(await page.locator('option[value=socket]').evaluate(option => option.disabled))
  await page.screenshot({ path: '.tmp/relay-rpc-before.png', fullPage: true })
  await run('worker')
  await page.mouse.move(0, 0)
  await page.waitForTimeout(210)
  if (cover) await page.screenshot({ path: '.tmp/relay-rpc.jpg', quality: 94 })
  await page.screenshot({ path: '.tmp/relay-rpc-ready.png', fullPage: true })
  await audit(page)
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')])
  const report = JSON.parse(read(await download.path(), 'utf8'))
  assert.equal(report.rows.length, 2)
  for (const entry of report.rows) {
    assert.equal(entry.verified, 3 * report.config.calls * report.config.count)
    assert.equal(entry.services.length, 3)
    assert.ok(entry.p50 <= entry.p95 && entry.p95 <= entry.p99)
  }
  await page.click('#language')
  assert.equal(await page.getAttribute('html', 'lang'), 'ru')
  await page.click('#help')
  await page.waitForSelector('#guide[open]')
  await page.keyboard.press('Escape')
  await page.selectOption('#batch', '8')
  await page.selectOption('#width', '4096')
  await page.selectOption('#volume', '16384')
  await page.evaluate(() => {
    const run = document.getElementById('run')
    run.click()
    run.click()
  })
  await page.waitForSelector('body[data-phase=stopped]')
  await page.selectOption('#batch', '1024')
  assert.equal(await page.inputValue('#width'), '32')
  await page.selectOption('#volume', '256')
  await run('worker')
  for (const width of [320, 375, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 840 })
    await layout(page)
    if (width === 375) await page.screenshot({ path: '.tmp/relay-rpc-phone.png', fullPage: true })
  }
  await page.selectOption('#batch', '8')
  await page.selectOption('#width', '32')
  if (rtc) await run('rtc')
  if (server) {
    await visit(server)
    await page.selectOption('#volume', '256')
    await run('socket')
  }
  await ctx.close()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await fixture(testRPC)
