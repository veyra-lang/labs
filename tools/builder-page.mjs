import { chromium, webkit, firefox } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { review, viewport } from './workshop-review.mjs'
import { build } from '../packages/build/index.mjs'
import { example } from '../packages/build/lib/template.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const base = resolve(process.argv[2] ?? 'docs')
const html = join(base, 'builder', 'index.html')
assert.ok(existsSync(html), 'Build the site first.')
mkdirSync('.tmp', { recursive: true })
const scratch = mkdtempSync(resolve('.tmp/builder-ui-'))
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (!/^\/(?:assets|builder)\/[a-zA-Z0-9._-]+$/.test(path) || !existsSync(join(base, path))) {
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
try {
  for (const engine of [chromium, webkit, firefox]) {
    const browser = await engine.launch({ headless: true })
    try {
      const touch = engine === webkit
      const page = await browser.newPage({
        viewport: viewport(engine, { width: touch ? 390 : 1440, height: touch ? 844 : 980 }),
        hasTouch: touch,
        acceptDownloads: true,
      })
      const errors = []
      page.setDefaultTimeout(7500)
      page.on('pageerror', error => errors.push(String(error)))
      page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text())
      })
      page.on('request', req => {
        if (/^https?:/.test(req.url()) && !req.url().startsWith(origin + '/'))
          errors.push(req.url())
      })
      if (engine === chromium) await page.addInitScript({ content: axe })
      await page.goto(origin + '/builder/index.html')
      await page.waitForFunction(() => !document.querySelector('#apply').disabled)
      const click = selector => (touch ? page.tap(selector) : page.click(selector))
      const wait = async () => {
        await page.waitForFunction(() => !document.querySelector('#apply').disabled)
        return page.textContent('#message')
      }
      if (errors.length) console.error(errors)
      assert.match(await wait(), /Ready/)
      await page.evaluate(() => document.fonts.ready)
      if (process.argv.includes('--screenshots')) {
        await page.screenshot({ path: '.tmp/builder-' + engine.name() + '.png', fullPage: true })
      }
      if (engine === chromium) {
        const issues = await page.evaluate(async () =>
          (await window.axe.run(document)).violations.map(item => [
            item.id,
            item.nodes.map(n => n.target),
          ]),
        )
        if (issues.length) errors.push(issues)
      }
      const shot = review(page, engine, 'builder')
      await shot('start')
      await shot('timing', '#times', true)
      for (let j = 0; j < 2; j++) {
        await click('#add')
        await wait()
      }
      assert.equal(await page.textContent('#score'), '6')
      assert.match(await page.textContent('#lesson'), /Replace 3 with 7/)
      const input = page.locator('#editor')
      const patch = async (name, changes) => {
        await click('[data-file="' + name + '"]')
        let text = await input.inputValue()
        for (const [a, b] of changes) {
          assert.ok(text.includes(a))
          text = text.replace(a, b)
        }
        await input.fill(text)
        if (touch) await click('#apply')
        else await input.press('Control+Enter')
        return wait()
      }
      assert.match(await patch('score.vey', [['* 3', '* 7']]), /saved/)
      assert.equal(await page.textContent('#score'), '6')
      assert.match(await page.textContent('#lesson'), /reach 13/)
      await click('#add')
      await wait()
      assert.equal(await page.textContent('#score'), '13')
      assert.match(
        await patch('settings.ts', [
          ['Practice round', 'Finals'],
          ['number = 1', 'number = 2'],
        ]),
        /saved/,
      )
      assert.equal(await page.textContent('#preview #title'), 'Finals')
      await click('#add')
      await wait()
      assert.equal(await page.textContent('#score'), '27')
      assert.match(await patch('style.css', [['#c53713', '#215489']]), /saved/)
      assert.equal(
        await page.locator('#score').evaluate(el => getComputedStyle(el).color),
        'rgb(33, 84, 137)',
      )
      assert.match(await page.textContent('#lesson'), /2 units/)
      assert.equal(await input.evaluate(el => el.scrollWidth > el.clientWidth + 1), false)
      await shot('updated', '.bd-work', true)
      assert.match(await patch('score.vey', [['* 7', '* missing']]), /V8006/)
      assert.match(await page.textContent('#message'), /spelling of "missing"/)
      assert.match(await page.textContent('#lesson'), /saved files/)
      await shot('error', '.bd-work', true)
      await click('#add')
      await wait()
      assert.equal(await page.textContent('#score'), '41')
      const completed = page.waitForEvent('download')
      await click('#download')
      const zip = await completed
      const files = unzipSync(read(await zip.path()))
      assert.deepEqual(
        Object.keys(files).sort(),
        Object.keys(example)
          .map(file => 'scorekeeper/' + file)
          .sort(),
      )
      const unpacked = join(scratch, engine.name())
      mkdirSync(unpacked)
      for (const name of Object.keys(example))
        write(join(unpacked, name), files['scorekeeper/' + name])
      assert.match(strFromU8(files['scorekeeper/score.vey']), /\* 7/)
      assert.match(strFromU8(files['scorekeeper/settings.ts']), /Finals/)
      assert.match(strFromU8(files['scorekeeper/style.css']), /#215489/)
      const built = await build({ root: unpacked })
      assert.ok(built.files.includes('index.html'))
      await click('#restart')
      await wait()
      assert.equal(await page.textContent('#score'), '0')
      await click('#reset-file')
      await wait()
      assert.match(await input.inputValue(), /\* 3/)
      for (const width of [1440, 1024, 840, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 820 })
        for (const phase of ['cold', 'warm', 'edit', 'context']) {
          await page.selectOption('#phase', phase)
          for (const id of ['counter', 'compiler', 'channels']) {
            await page.selectOption('#project', id)
            assert.equal(await page.locator('.bd-bar').count(), phase === 'context' ? 2 : 6)
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
          }
        }
      }
      await shot('repeat', '#times', true)
      assert.deepEqual(errors, [])
      console.log(
        engine.name(),
        touch ? 'touch' : 'mouse',
        'verified edits, import graph, download, rebuild and layout',
      )
    } finally {
      await browser.close()
    }
  }
} finally {
  await new Promise(done => {
    server.close(done)
    server.closeAllConnections()
  })
  rmSync(scratch, { recursive: true, force: true })
}
