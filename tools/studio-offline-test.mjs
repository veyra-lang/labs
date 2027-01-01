// Real browser profiles, a loopback-only origin under a non-root prefix,
// and a server that drops every Studio request while offline.
// No shortcuts are installed in the operating system by this test.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync as read, writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { buildStudioOffline } from '../web/studio/offline/build.mjs'
import { validateInventory } from '../web/studio/offline/download.mjs'
import { pages, files, script, inventory, storage } from '../web/studio/offline/files.mjs'

const option = key => process.argv.find(arg => arg.startsWith('--' + key + '='))?.split('=')[1]
const docs = resolve(option('docs') ?? 'docs', 'studio')
const output = resolve('.tmp/studio-offline')
mkdirSync(output, { recursive: true })
const engine = option('engine')
const engines = [chromium, webkit].filter(e => !engine || engine === e.name())
assert.ok(engines.length, 'Use --engine=chromium or --engine=webkit')
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')

async function release(dir) {
  const resources = new Map(
    [...files, inventory, script].map(name => [name, read(join(dir, name))]),
  )
  const info = await validateInventory(JSON.parse(resources.get(inventory)))
  for (const entry of info.files) {
    const data = resources.get(entry.name)
    assert.equal(data.length, entry.bytes, entry.name)
    assert.equal(createHash('sha256').update(data).digest('hex'), entry.sha256, entry.name)
  }
  return { resources, info }
}
async function updated() {
  const dir = mkdtempSync(join(output, 'release-'))
  try {
    for (const name of pages) {
      const next = read(join(docs, name), 'utf8').replace('<html ', '<html data-new-build="yes" ')
      assert.ok(next.includes('data-new-build='))
      writeFileSync(join(dir, name), next)
    }
    await buildStudioOffline(dir)
    return await release(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const original = await release(docs)
const next = await updated()
assert.notEqual(original.info.revision, next.info.revision)

const observerPath = '/offline-test-observer'

function site() {
  const state = {
    active: original,
    requests: [],
    delivered: 0,
    offline: false,
    watch: false,
    broken: false,
    hold: false,
  }
  const prefix = '/veyra/studio/'
  const server = createServer((req, res) => {
    // Only the one-shot observer outside Studio's scope may load offline.
    // WebKit can check studio-worker.js for updates during this navigation.
    if (state.watch && state.offline && req.url === observerPath && req.method === 'GET') {
      state.watch = false
      return res
        .writeHead(200, {
          'Content-Type': 'text/html',
          'Cache-Control': 'no-store',
        })
        .end('<!doctype html><title>Worker observer</title>')
    }
    if (req.url === '/favicon.ico')
      return state.offline ? req.socket.destroy() : res.writeHead(204).end()
    const name = req.url.slice(prefix.length)
    state.requests.push([req.method, req.url, req.headers['content-length']])
    if (state.offline) return req.socket.destroy()
    const body = state.active.resources.get(name)
    if (!body || !req.url.startsWith(prefix) || req.method !== 'GET')
      return res.writeHead(404).end()
    if (name === 'play.html' && state.hold) return
    const type = name.endsWith('.html')
      ? 'text/html; charset=utf-8'
      : name.endsWith('.png')
        ? 'image/png'
        : name.endsWith('.js')
          ? 'text/javascript'
          : 'application/json'
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    state.delivered++
    if (name === 'play.html' && state.broken) {
      const bad = Buffer.from(body)
      bad[bad.length - 1] ^= 1
      return res.end(bad)
    }
    res.end(body)
  })
  return {
    state,
    prefix,
    async open() {
      await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
      return 'http://127.0.0.1:' + server.address().port + prefix
    },
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}

async function check(browser) {
  const trace = (...v) => {
    if (process.argv.includes('--trace')) console.log(...v)
  }
  const name = browser.name(),
    mobile = browser === webkit
  const fixture = site(),
    { state } = fixture
  const base = await fixture.open(),
    start = base + 'start.html#tidepost/en'
  const own = storage(start)
  const dir = mkdtempSync(join(output, 'test-' + name + '-'))
  const phone = { width: 320, height: 568 },
    desktop = { width: 1440, height: 900 }
  const errors = []
  const observerURL = new URL(observerPath, base).href
  let context, page, lastDelivery, observer, oldWorker
  async function boot() {
    trace('boot', state.offline)
    await context?.close()
    context = await browser.launchPersistentContext(dir, {
      headless: true,
      viewport: mobile ? phone : desktop,
      isMobile: mobile,
      hasTouch: mobile,
      locale: 'en-GB',
      reducedMotion: 'reduce',
      ...(browser === chromium && process.platform === 'darwin'
        ? { channel: 'chromium', args: ['--use-angle=metal'] }
        : {}),
    })
    context.setDefaultTimeout(13000)
    const watch = p => p.on('pageerror', err => errors.push(String(err)))
    context.pages().forEach(watch)
    context.on('page', watch)
    context.on('request', req => {
      if (req.url() === observerURL && req.frame() === observer?.mainFrame()) return
      if (/^https?:/.test(req.url()) && !req.url().startsWith(base)) errors.push(req.url())
    })
    await context.addInitScript({ content: axe })
    if (state.offline && !mobile) await context.setOffline(true)
    page = context.pages()[0] ?? (await context.newPage())
    await page.goto(start)
    await page.locator('#view canvas').waitFor()
  }
  const goOffline = async () => {
    lastDelivery = state.delivered
    state.offline = true
    // WebKit's protocol-level network switch blocks its service worker
    // too. The loopback server rejects every connection for both engines.
    if (!mobile) await context.setOffline(true)
  }
  const reconnect = async () => {
    assert.equal(state.delivered, lastDelivery)
    state.offline = false
    if (!mobile) await context.setOffline(false)
  }
  const act = selector => (mobile ? page.tap(selector) : page.click(selector))
  const mode = async value => {
    trace('mode', value)
    try {
      await page.locator('#offline-state[data-mode="' + value + '"]').waitFor({ state: 'attached' })
    } catch (cause) {
      throw Error(
        name +
          ' expected ' +
          value +
          ', saw ' +
          (await page.getAttribute('#offline-state', 'data-mode')) +
          ' ' +
          (await page.textContent('#offline-state')),
        { cause },
      )
    }
  }
  const shot = id => page.screenshot({ path: join(output, name + '-' + id + '.png') })
  const regs = () =>
    page.evaluate(async () =>
      (await navigator.serviceWorker.getRegistrations()).map(r => [r.scope, r.active?.scriptURL]),
    )
  const revision = async info => {
    await page.locator('#offline[data-ready=true]').waitFor()
    assert.ok((await page.textContent('#offline-size')).includes(info.revision.slice(0, 8)))
    assert.deepEqual(await regs(), [[base, base + script]])
  }
  const audit = async id => {
    trace('audit', id)
    assert.equal(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth > innerWidth ||
          ['offline-dialog', 'offline-action', 'offline-install', 'offline-remove'].some(id => {
            const el = document.getElementById(id)
            return el.scrollWidth > el.clientWidth + 1
          }),
      ),
      false,
      name + ' overflow ' + id,
    )
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run('#offline-dialog', {
          runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        })
      ).violations.map(v => [v.id, v.nodes.map(n => n.target)]),
    )
    assert.deepEqual(violations, [], id)
    await shot(id)
  }
  const updated = p => p.evaluate(() => document.documentElement.dataset.newBuild === 'yes')
  try {
    await boot()
    assert.deepEqual(await regs(), [])
    for (const size of [phone, desktop]) {
      await page.setViewportSize(size)
      for (const pass of ['first', 'repeat']) {
        assert.equal(await page.locator('#locale').count(), 0)
        await act('#offline')
        await mode('missing')
        assert.equal(await page.textContent('#offline-title'), 'Work offline')
        assert.equal(await page.getAttribute('.preview', 'data-running'), 'false')
        await act('#offline-help summary')
        assert.match(await page.textContent('#offline-help p:first-of-type'), /Safari/)
        await audit(pass + '-' + size.width)
        await act('#offline-help summary')
        await act('#offline-close')
      }
    }
    await page.setViewportSize(mobile ? phone : desktop)
    assert.deepEqual(await regs(), [])
    assert.ok(!state.requests.some(([, url]) => url.endsWith(inventory) || url.endsWith(script)))
    state.broken = true
    await act('#offline')
    await act('#offline-action')
    await mode('integrity')
    assert.deepEqual(await regs(), [])
    state.broken = false
    await act('#offline-action')
    await mode('saved')
    await revision(original.info)
    await audit('ready')
    if (!mobile) {
      const devtools = await context.newCDPSession(page)
      const manifest = await devtools.send('Page.getAppManifest')
      assert.equal(manifest.url, base + 'manifest.json')
      assert.deepEqual(manifest.errors, [])
      assert.deepEqual(
        (await devtools.send('Page.getInstallabilityErrors')).installabilityErrors,
        [],
      )
      await page.locator('#offline-install').waitFor()
      // The real beforeinstallprompt event enabled the button. Exercise
      // dismissal with a test event, without displaying a native installer.
      await page.evaluate(() => {
        const e = new Event('beforeinstallprompt', { cancelable: true })
        e.prompt = async () => {}
        e.userChoice = Promise.resolve({ outcome: 'dismissed' })
        window.dispatchEvent(e)
      })
      await act('#offline-install')
      await mode('dismissed')
      await revision(original.info)
    } else assert.ok(await page.isHidden('#offline-install'))
    await act('#offline-close')
    await goOffline()
    await act('#edit')
    await page.waitForURL(/play\.html#tidepost$/)
    await act('#play')
    await page.locator('#workspace[data-mode=run]').waitFor()
    await act('#stop')
    await act('.wordmark')
    await page.locator('#view canvas').waitFor()
    assert.equal(await page.getAttribute('#rollback', 'href'), 'rollback.html')
    await act('#rollback')
    await page.waitForURL(/rollback\.html$/)
    await act('#start')
    await page.locator('#steer:visible').waitFor()
    await act('#switch')
    await act('#dash')
    await shot('offline-lantern')
    await act('#studio')
    await page.locator('#view canvas').waitFor()
    await act('#blank3')
    await page.locator('#canvas canvas').waitFor()
    await act('button[data-pane=script]:visible')
    const draft = (await page.inputValue('#editor')) + '\nfn unfinished('
    await page.fill('#editor', draft)
    await page.locator('#app[data-storage=saved]').waitFor()
    await page.waitForURL(/#draft\/[0-9a-f]{32}$/)
    const edit = page,
      draftUrl = page.url()
    const input = await edit.locator('#editor').elementHandle()
    page = await context.newPage()
    await page.goto(start)
    await act('#offline')
    await mode('saved')
    await act('#offline-action')
    await mode('connection')
    await revision(original.info)
    await reconnect()
    await act('#offline-action')
    await mode('current')
    state.active = next
    await act('#offline-action')
    await mode('newer')
    state.broken = true
    await act('#offline-action')
    await mode('integrity')
    await revision(original.info)
    state.broken = false
    // Fail an actual transaction after its first write. The exception is
    // injected so this test does not have to exhaust the host's storage.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'shell' && key === 'index.html') {
          IDBObjectStore.prototype.put = put
          throw new DOMException('No space left', 'QuotaExceededError')
        }
        return put.apply(this, arguments)
      }
    })
    await act('#offline-action')
    await mode('quota')
    await revision(original.info)
    state.hold = true
    await act('#offline-action')
    await page.waitForFunction(() => document.querySelector('#offline-progress').value > 0)
    await act('#offline-close')
    await mode('cancelled')
    state.hold = false
    await goOffline()
    await page.reload()
    await page.locator('#view canvas').waitFor()
    assert.ok(!(await updated(page)))
    await revision(original.info)
    await reconnect()
    await act('#offline')
    await act('#offline-action')
    await mode('newer')
    await act('#offline-action')
    await mode('updated')
    await revision(next.info)
    assert.ok(!(await updated(page)))
    assert.ok(!(await updated(edit)))
    assert.equal(edit.url(), draftUrl)
    assert.equal(await input.inputValue(), draft)
    await goOffline()
    await boot()
    assert.ok(await updated(page))
    await revision(next.info)
    await act('#recent')
    await act('#saved a')
    await page.waitForURL(draftUrl)
    assert.ok(await updated(page))
    await page.locator('#editor').waitFor()
    assert.equal(await page.inputValue('#editor'), draft)
    await act('.brand')
    await page.locator('#view canvas').waitFor()
    if (browser === webkit) {
      // Unregister can resolve while a client still owns the worker. Observe
      // it from the same origin, outside its scope, before closing WebKit.
      assert.equal(state.offline, true)
      assert.equal(state.delivered, lastDelivery)
      observer = await context.newPage()
      state.watch = true
      await observer.goto(observerURL)
      assert.equal(state.watch, false)
      assert.equal(state.delivered, lastDelivery)
      oldWorker = await observer.evaluateHandle(async url => {
        if (navigator.serviceWorker.controller) throw Error('Observer must be uncontrolled')
        return (await navigator.serviceWorker.getRegistration(url)).active
      }, base)
      assert.equal(await oldWorker.evaluate(worker => worker.state), 'activated')
      await page.bringToFront()
    }
    await act('#offline')
    await mode('saved')
    await act('#offline-remove')
    await mode('deleting')
    await act('#offline-remove')
    await mode('saved')
    await revision(next.info)
    await act('#offline-remove')
    await act('#offline-action')
    await mode('removed')
    assert.deepEqual(await regs(), [])
    assert.equal(
      await page.evaluate(
        async key => (await indexedDB.databases()).some(db => db.name === key),
        own.database,
      ),
      false,
    )
    if (observer) {
      await page.close()
      await observer.waitForFunction(worker => worker.state === 'redundant', oldWorker)
      assert.equal(
        await observer.evaluate(
          async () => (await navigator.serviceWorker.getRegistrations()).length,
        ),
        0,
      )
    }
    await reconnect()
    await boot()
    assert.deepEqual(await regs(), [])
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller === null), true)
    await act('#recent')
    await act('#saved a')
    await page.waitForURL(draftUrl)
    await page.locator('#editor').waitFor()
    assert.equal(await page.inputValue('#editor'), draft)
    for (const [method, url, body] of state.requests) {
      assert.equal(method, 'GET')
      assert.ok(
        url.startsWith(fixture.prefix) && original.resources.has(url.slice(fixture.prefix.length)),
        url,
      )
      assert.ok(!body || body === '0')
    }
    assert.deepEqual(errors, [])
    console.log(
      name,
      'passed online choice, first and repeated open at 320/1440, offline 2D and 3D, draft, cancellation, recovery, update, offline restart, removal and project recovery',
    )
  } catch (error) {
    if (page && !page.isClosed()) await shot('issue').catch(() => {})
    throw error
  } finally {
    await context?.close()
    fixture.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
for (const browser of engines) await check(browser)
