// Play the public cookbook as a reader, with an isolated clipboard in
// the test page. This only uses a loopback copy of the static site.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { chromium, webkit } from 'playwright-core'
import { load } from '../src/index.mjs'

const args = process.argv.slice(2)
const driver = args.includes('--webkit') ? webkit : chromium
const root = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
assert.match(root, /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/$/)
const here = root + 'cookbook/'
const path = '.tmp/book/' + driver.name() + '/'
mkdirSync(path, { recursive: true })
const browser = await driver.launch({ headless: true })
const proof = []
const errors = []
const expected = JSON.parse(read('web/cookbook/recipes.json'))
const audit = async p =>
  p.evaluate(async () => {
    const results = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return results.violations.map(r => ({
      id: r.id,
      nodes: r.nodes.slice(0, 4).map(n => [n.target, n.failureSummary]),
    }))
  })
try {
  for (const w of [1440, 390, 320, 900]) {
    const context = await browser.newContext({
      viewport: { width: w, height: w < 380 ? 680 : w < 600 ? 844 : 920 },
      isMobile: w < 600,
      hasTouch: w < 600,
      acceptDownloads: true,
      reducedMotion: w === 320 ? 'reduce' : 'no-preference',
    })
    await context.addInitScript({ path: 'node_modules/axe-core/axe.min.js' })
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async s => {
            window.bookCopy = s
          },
        },
      })
      window.messages = []
      window.addEventListener('message', e => {
        if (e.origin === location.origin && e.data?.channel === 'veyra-island')
          window.messages.push(e.data)
      })
    })
    await context.route('**/*', route => {
      const u = route.request().url()
      if (u.startsWith(root) || u.startsWith('data:') || u.startsWith('blob:'))
        return route.continue()
      errors.push(u)
      return route.abort()
    })
    const p = await context.newPage()
    p.on('pageerror', err => errors.push(err.message))
    const $ = sel => p.locator(sel)
    const hit = sel => (w < 600 ? $(sel).tap() : $(sel).click())
    p.setDefaultTimeout(15000)
    const fits = async label => {
      await p.evaluate(() => document.fonts.ready)
      const width = await p.evaluate(() => document.body.scrollWidth)
      assert.ok(width <= w + 1, label + ' overflows at ' + w + ': ' + width)
      await p.screenshot({ path: path + w + '-' + label + '.jpg', quality: 92 })
    }
    await p.goto(here)
    await p.waitForFunction(() => document.querySelector('#island-view.ready'))
    await fits('start')
    const island = p.frames().find(f => f.url().includes('island/index.html'))
    assert.ok(island)
    assert.equal(await island.locator('button').count(), 0)
    assert.equal(await $('details.recipe').count(), expected.length)
    assert.equal(await $('details.recipe:visible').count(), 12)
    if (w !== 320) {
      await hit('#village-motion')
      await p.waitForFunction(() => window.messages.some(m => m.type === 'paused'))
      assert.equal(await $('#village-motion').innerText(), 'Resume')
      await hit('#village-motion')
    } else assert.equal(await $('#village-motion').isVisible(), false)
    for (const [id, homes, bridges] of [
      ['garden', 10, 2],
      ['terrace', 12, 2],
      ['canal', 11, 3],
    ]) {
      await hit('[data-village="' + id + '"]')
      const scene = '#edit-' + id
      const found = await p.waitForFunction(
        id => window.messages.filter(m => m.type === 'changed' && m.recipe === id).at(-1),
        id,
      )
      const actual = await found.jsonValue()
      assert.deepEqual([actual.homes, actual.bridges], [homes, bridges])
      assert.equal(await $(scene).isVisible(), true)
      const link = await $(scene + ' a.btn').getAttribute('href')
      assert.equal(new URL(link).searchParams.get('recipe'), id)
      if (w === 1440) {
        const src = await $(scene + ' .snippet pre code').textContent()
        const [download] = await Promise.all([
          p.waitForEvent('download'),
          hit(scene + ' a[download]'),
        ])
        const file = read(await download.path(), 'utf8')
        assert.ok(file.includes(src))
        assert.equal(load(file).call('main'), homes)
        await hit(scene + ' .suggestion summary')
        await hit(scene + ' .suggestion button')
        assert.equal(
          await p.evaluate(() => window.bookCopy),
          await $(scene + ' .suggestion p').textContent(),
        )
        await hit(scene + ' .suggestion summary')
      }
    }
    await hit('#next-list')
    assert.match(await $('#book-page').innerText(), /^2 /)
    await hit('#prior-list')
    await $('#book-find').fill('zzzzz-empty-search')
    assert.ok(await $('#no-recipe').isVisible())
    await hit('#all-recipes')
    await $('#book-area').selectOption('lighting')
    await $('#book-find').fill('Ambient occlusion')
    const key = '#lighting-occlusion'
    await hit(key + '>summary')
    await p.waitForFunction(() =>
      Array.from(document.querySelectorAll('#lighting-occlusion img')).every(
        el => el.naturalWidth === 1200,
      ),
    )
    const input = key + ' input[type=range]'
    await $(input).press('Home')
    assert.equal(await $(input).inputValue(), '0')
    await $(input).press('End')
    assert.equal(await $(input).inputValue(), '100')
    await $(input).press('ArrowLeft')
    assert.equal(await $(input).inputValue(), '99')
    await $(input).evaluate(el => {
      el.value = '50'
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await $(key).evaluate(e => e.scrollIntoView())
    await fits('pair')
    if (w === 1440 || w === 390) {
      const issues = await audit(p)
      if (issues.length) errors.push([w, 'audit', issues])
    }
    await hit(key + ' .task button')
    assert.equal(
      await p.evaluate(() => window.bookCopy),
      expected.find(r => r.id === 'lighting-occlusion').prompt,
    )
    await hit(key + ' .links button')
    assert.equal(
      await p.evaluate(() => window.bookCopy),
      'https://veyra-lang.github.io/veyra/cookbook/#lighting-occlusion',
    )
    await p.goto(here + '#queue-time')
    await p.waitForFunction(() => document.getElementById('queue-time').open)
    await hit('#queue-time .command summary')
    await fits('command')
    assert.match(await $('#queue-time .command code').innerText(), /relay/)
    assert.equal(
      await p.evaluate(() => document.querySelectorAll('details.recipe[open]').length),
      1,
    )
    if (w === 1440) {
      const report = await p.evaluate(async () => {
        const rows = Array.from(document.querySelectorAll('details.recipe'))
        // Browse every row through the reader controls. Deep links are
        // exercised above. Avoid writing 126 history entries from a test.
        const failures = []
        const finder = document.getElementById('book-find')
        for (let i = 0; i < 180; i++) {
          finder.value = i % 2 ? '' : String(i)
          finder.dispatchEvent(new Event('input', { bubbles: true }))
        }
        for (const row of rows) {
          if (row.hidden) document.querySelector('#next-list').click()
          if (!row.open) row.querySelector('summary').click()
          await new Promise(resolve => requestAnimationFrame(resolve))
          if (row.hidden || !row.open || !row.querySelector('summary').innerText.trim())
            failures.push(row.id)
          const images = Array.from(row.querySelectorAll('img'))
          for (const image of images) {
            image.loading = 'eager'
            if (image.hasAttribute('data-src'))
              await new Promise(resolve => requestAnimationFrame(resolve))
            try {
              await image.decode()
            } catch {
              failures.push(image.dataset.src || image.src)
            }
          }
          row.open = false
        }
        return failures
      })
      assert.deepEqual(report, [])
    }
    proof.push({ w, layouts: 3, controls: true, all: w === 1440, entries: expected.length })
    await context.close()
    console.log(driver.name(), w, 'three scene edits, links, search, keyboard and input checks')
  }
} finally {
  write(path + 'report.json', JSON.stringify({ proof, errors }, null, 2) + '\n')
  await browser.close()
}
assert.deepEqual(errors, [])
