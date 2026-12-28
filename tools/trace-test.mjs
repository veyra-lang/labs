import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { recordTrace, traceHTML } from '../src/trace.mjs'
const args = process.argv.slice(2)
const root = args.find(x => x.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/trace'
mkdirSync(out, { recursive: true })
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const check = async page => {
  await page.evaluate(axe)
  return page.evaluate(async () =>
    (
      await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
    ).violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => n.target)]),
  )
}
const errors = []
const bits = await traceHTML(
  recordTrace('pub fn main() -> int { return 7 } // </script><img src=x onerror=alert(1)>'),
)
write(out + '/offline.html', bits)
const disk = path => pathToFileURL(resolve(path)).href
async function exercise(browser, width, height) {
  const mobile = width < 700,
    tag = browser.browserType().name() + '-' + width
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
  })
  const click = async selector =>
    mobile ? page.locator(selector).tap() : page.locator(selector).click()
  const capture = id => page.screenshot({ path: out + '/' + tag + '-' + id + '.png' })
  const msg = msg => {
    errors.push(tag + ' ' + msg)
    console.log(String(msg).slice(0, 600))
  }
  page.on('pageerror', msg)
  page.on('console', m => {
    if (m.type() === 'error') msg(m.text())
  })
  page.setDefaultTimeout(7500)
  const checkFrame = async () => {
    assert.ok(await page.locator('#recording').evaluate(e => e.scrollWidth <= e.clientWidth + 1))
    assert.ok(
      await page.locator('article#timeline').evaluate(e => e.scrollWidth <= e.clientWidth + 1),
    )
  }
  async function save(selector, type) {
    const pending = page.waitForEvent('download')
    await click(selector)
    const file = await pending
    assert.equal(file.suggestedFilename(), 'veyra-trace.' + type)
    return read(await file.path(), 'utf8')
  }
  await page.goto(root + 'lab/index.html#xor/trace')
  await page.locator('#network').waitFor()
  await capture('net')
  const tech = await check(page)
  if (tech.length) msg(JSON.stringify(tech))
  await checkFrame()
  assert.equal(await page.inputValue('#filter'), 'Training steps')
  const value = await page.locator('#value').textContent()
  await click('#pin')
  await click('#next')
  assert.notEqual(await page.locator('#value').textContent(), value)
  assert.match(await page.locator('#compare').textContent(), /Compared/)
  await page.selectOption('#edge', '1,1')
  assert.match(await page.inputValue('#metric'), /weight/)
  const json = JSON.parse(await save('#json', 'json'))
  const update = json.frames.filter(f => f.op === 'train')[
    +(await page.locator('#scrub').inputValue())
  ]
  assert.equal(
    Number(await page.locator('#value').getAttribute('title')),
    update.panels[0].nodes[1].weights[1],
  )
  assert.equal(json.counts.train, 6400)
  const html = await save('#html', 'html')
  const path = out + '/local-' + tag + '.html'
  write(path, html)
  await click('#close')
  assert.equal(await page.locator('#recording').isVisible(), false)
  for (const name of ['debug', 'packet', 'arch', 'grow', 'factorial', 'hello']) {
    await page.goto(root + 'lab/index.html#' + name)
    await click('#trace')
    await page.locator('#recording').waitFor()
    await checkFrame()
    if (name === 'debug') {
      await capture('debug')
      assert.match(await page.locator('#fault').textContent(), /Index 8/)
      await click('summary:has-text("Prepare")')
      await page.waitForFunction(
        () =>
          document.querySelector('#timeline').shadowRoot.getElementById('prompt').value.length > 0,
      )
      const data = await page.inputValue('#prompt')
      assert.match(data, /V3001/)
      assert.match(data, /distance\[i\]/)
      await click('#prev')
      await click('#close')
      await page.fill('#args', '8')
      await click('#trace')
      await page.locator('#recording').waitFor()
      assert.equal(await page.locator('#outcome').textContent(), 'Returned 36')
    }
    if (name === 'packet') {
      assert.equal(await page.locator('.data button').first().textContent(), '56')
      await click('.data button:nth-child(7)')
      assert.match(await page.inputValue('#metric'), /Move\[6\]/)
      await capture('wire')
    }
    if (name === 'arch') {
      await capture('arch')
      assert.equal(await page.locator('.data button').count(), 28 * 24)
    }
    if (name === 'grow') {
      await page.selectOption('#buffer', 'report')
      await click('#scrub')
      await page.locator('#scrub').press('End')
      assert.equal(await page.locator('.plain').textContent(), 'Samples 20000')
    }
    if (name === 'factorial') {
      await page.locator('#scrub').press('End')
      assert.match(await page.locator('#detail').textContent(), /2,568/)
    }
    if (name === 'hello') {
      await click('#play')
      await page.locator('#play').getByText('Pause').count()
      assert.equal(await page.locator('#play').textContent(), 'Pause')
      await click('#play')
    }
    await click('#close')
  }
  // WebKit's offline emulation also denies file: navigations. Block every
  // network request at the route layer and fail even on an attempted fetch.
  const network = []
  await page.context().route(/^https?:/, route => {
    network.push(route.request().url())
    return route.abort()
  })
  if (browser.browserType().name() === 'chromium') await page.context().setOffline(true)
  for (const file of [path, out + '/offline.html']) {
    await page.goto(disk(file))
    await page.locator('#chart').waitFor()
    if (file === path) {
      assert.equal(await page.inputValue('#filter'), 'Training steps')
      assert.deepEqual(JSON.parse(await save('#json', 'json')), json)
    } else {
      assert.equal(await page.locator('img').count(), 0)
      assert.equal(await page.locator('#outcome').textContent(), 'Returned 7')
    }
  }
  assert.deepEqual(network, [])
  await page.close()
  console.log(tag, 'offline replay, 7 programs, UI and exported values verified')
}
for (const engine of args.includes('--webkit')
  ? [webkit]
  : args.includes('--chromium')
    ? [chromium]
    : [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of [
      [1440, 940],
      [390, 844],
      [320, 750],
    ])
      await exercise(browser, w, h)
  } finally {
    await browser.close()
  }
}
assert.deepEqual(errors, [])
