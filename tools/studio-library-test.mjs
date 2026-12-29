// Author-facing contract. A new template, a refresh or an edit in another tab cannot
// discard a saved project. A broken code draft stays separate from executable rules.
import { chromium, webkit } from 'playwright-core'
import { testDeparture } from './lib/studio-departures.mjs'
import { mkdirSync, readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
const home = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const narrow = process.argv.includes('--departures-only')
const out = narrow ? '.tmp/studio-library-guard' : '.tmp/studio-library'
mkdirSync(out, { recursive: true })
const bugs = []
for (const engine of [chromium, webkit]) {
  if (narrow && process.argv.includes('--chromium') && engine !== chromium) continue
  if (narrow && process.argv.includes('--webkit') && engine !== webkit) continue
  const browser = await engine.launch({ headless: true })
  try {
    for (const stage of [true, false]) {
      for (const width of [1440, 320]) {
        if (narrow && process.argv.includes('--desktop') && width === 320) continue
        if (narrow && process.argv.includes('--mobile') && width === 1440) continue
        await testDeparture(browser, home, out, { stage, width, legacy: width === 320 })
        if (width === 320)
          await testDeparture(browser, home, out, { stage, width, denied: true, legacy: true })
      }
    }
    if (narrow) continue
    for (const width of [1440, 390, 320]) {
      const mobile = width < 500
      const label = engine.name() + width
      const ctx = await browser.newContext({
        viewport: { width, height: mobile ? 850 : 900 },
        hasTouch: mobile,
        isMobile: mobile,
        acceptDownloads: true,
      })
      ctx.setDefaultTimeout(7500)
      const act = async (p, selector) => {
        const btn = p.locator(selector)
        return mobile ? btn.tap() : btn.click()
      }
      const open = async url => {
        const tab = await ctx.newPage()
        tab.on('pageerror', err => bugs.push(label + ' ' + err))
        await tab.goto(url)
        await tab.locator('#canvas canvas').waitFor()
        return tab
      }
      const saved = async p => {
        await p.locator('#app[data-storage=saved]').waitFor()
        await p.waitForURL(/#draft\/[0-9a-f]{32}$/)
        return p.url()
      }
      const name = async (p, v) => {
        await p.fill('#prop-name', v)
        await p.locator('#prop-name').press('Tab')
        return saved(p)
      }
      const snapshot = async p => {
        await act(p, '#export')
        const [d] = await Promise.all([p.waitForEvent('download'), act(p, '#saveScene')])
        return JSON.parse(read(await d.path(), 'utf8'))
      }
      let p
      try {
        p = await open(home + 'studio/index.html#empty/en')
        const own = await name(p, 'Amber ferry ✧')
        const original = await snapshot(p)
        assert.equal(original.nodes.find(n => n.kind === 'player').name, 'Amber ferry ✧')
        const template = await open(home + 'studio/index.html#orchard/en')
        assert.equal(await template.locator('#app').getAttribute('data-storage'), 'template')
        await template.close()
        await p.reload()
        await p.locator('#canvas canvas').waitFor()
        assert.deepEqual(await snapshot(p), original)
        // Bookmarks saved by earlier editors may include one trailing tag.
        const second = await open(own + '/en')
        assert.deepEqual(await snapshot(second), original)
        await name(p, 'Tide guide')
        const branch = await name(second, 'Garden guide')
        assert.notEqual(own, branch)
        await p.reload()
        await p.locator('#canvas canvas').waitFor()
        assert.equal(await p.inputValue('#prop-name'), 'Tide guide')
        await second.reload()
        await second.locator('#canvas canvas').waitFor()
        assert.equal(await second.inputValue('#prop-name'), 'Garden guide')
        await second.close()
        await act(p, 'button[data-pane=script]:visible')
        const draft = original.script + '\nfn unfinished('
        await p.fill('#editor', draft)
        await saved(p)
        await p.reload()
        await p.locator('#editor').waitFor()
        assert.equal(await p.inputValue('#editor'), draft)
        assert.equal((await snapshot(p)).script, original.script)
        await act(p, '#restore')
        await saved(p)
        await act(p, '#projects')
        await p.locator('.project-open').first().waitFor()
        assert.equal(await p.locator('.project-open').count(), 2)
        await p.screenshot({ path: out + '/' + label + '-projects.png' })
        await act(p, '#duplicateProject')
        const copy = await saved(p)
        assert.notEqual(copy, own)
        assert.notEqual(copy, branch)
        await act(p, '#projects')
        await p.locator('.project-open').first().waitFor()
        assert.equal(await p.locator('.project-open').count(), 3)
        const id = own.split('/').at(-1)
        await act(p, '[data-local="' + id + '"]')
        await p.waitForURL(own)
        assert.equal(await p.inputValue('#editor'), original.script)
        await act(p, '#projects')
        const del = '[data-local="' + copy.split('/').at(-1) + '"] + button'
        await act(p, del)
        assert.equal(await p.locator('.project-open').count(), 3)
        await act(p, del)
        await p.locator(del).waitFor({ state: 'detached' })
        assert.equal(await p.locator('.project-open').count(), 2)
        console.log(
          label,
          'template preview, refresh, conflicting saves, unsaved code, duplication and removal passed',
        )
      } catch (error) {
        bugs.push([label, error.message.slice(0, 380), p?.url()])
        if (p) await p.screenshot({ path: out + '/' + label + '-issue.png' })
      } finally {
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
  }
}
console.log(JSON.stringify(bugs))
if (bugs.length) process.exitCode = 1
