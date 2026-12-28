import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { load } from '../src/index.mjs'
import assert from 'node:assert/strict'
const home = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/replays',
  errors = []
mkdirSync(out, { recursive: true })
for (const engine of [chromium, webkit]) {
  const b = await engine.launch({ headless: true })
  try {
    for (const width of [1410, 390, 320]) {
      const mobile = width < 500
      const tag = engine.name() + width
      const p = await b.newPage({
        viewport: { width, height: mobile ? 840 : 945 },
        isMobile: mobile,
        hasTouch: mobile,
        acceptDownloads: true,
      })
      p.on('pageerror', err => errors.push(tag + ' ' + err))
      p.setDefaultTimeout(7500)
      const act = id => (mobile ? p.locator('#' + id).tap() : p.locator('#' + id).click())
      const text = id => p.locator('#' + id).textContent()
      try {
        await p.goto(home + 'lab/index.html#properties/failure')
        await act('replay-jump')
        assert.match(await text('replay-summary'), /2147483647.*256/)
        const source = await p.inputValue('#editor')
        const snippet = await text('replay-source')
        assert.match(snippet, /let value: int = 256/)
        await p.screenshot({ path: out + '/' + tag + '.png' })
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        const [download] = await Promise.all([p.waitForEvent('download'), act('save-case')])
        assert.equal(read(await download.path(), 'utf8').trimEnd(), snippet.trimEnd())
        await act('run-case')
        await p.locator('#recording #fault').waitFor()
        assert.match(await text('fault'), /256 <= 255/)
        await act('close')
        assert.equal(await p.inputValue('#editor'), source)
        await p.locator('#replay-source [aria-current=location]').waitFor()
        assert.match(
          await p.locator('#replay-source [aria-current=location]').textContent(),
          /assert v <= 255/,
        )
        assert.match(await text('location'), /replay.vey/)
        const rows = snippet.split('\n')
        const index = rows.findIndex(row => row.includes('assert v <= 255'))
        assert.ok(index >= 0)
        assert.equal(
          await text('replay-position'),
          'replay.vey · Ln ' + (index + 1) + ', Col ' + (rows[index].indexOf('assert') + 1),
        )
        await act('append-case')
        const updated = await p.inputValue('#editor')
        assert.ok(updated.includes(snippet.trimEnd()))
        assert.equal(await p.locator('#replay-case').isVisible(), false)
        await p.fill('#editor', updated.replace('clamp(n, 0, 256)', 'clamp(n, 0, 255)'))
        await act('test')
        await p.locator('#status').filter({ hasText: '3 tests passed' }).waitFor()
        const stateful =
          'state seen=0 test "count" for n in samples(100, seed:33) {seen+=1 assert seen<7}'
        await p.fill('#editor', stateful)
        await act('test')
        await act('replay-jump')
        assert.match(await text('replay-summary'), /first 7 trials/)
        const replay = await text('replay-source')
        assert.match(replay, /samples\(7, seed: 33\)/)
        const v = load('state seen = 0\n' + replay, { tests: true, debug: true })
        assert.throws(
          () => v.call('$test0'),
          e => e.actual === 7,
        )
        console.log(tag, 'shrink, trace, add, save and stateful replay passed')
      } catch (error) {
        errors.push([tag, error.message.slice(0, 320), await text('status')])
        await p.screenshot({ path: out + '/' + tag + '-issue.png' })
      } finally {
        await p.close()
      }
    }
  } finally {
    await b.close()
  }
}
console.log(JSON.stringify(errors))
if (errors.length) process.exitCode = 1
