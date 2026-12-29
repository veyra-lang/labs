// Start with an ordinary 3D file. Use only Studio controls to change
// dimensions, paint a platform, reopen the saved data and restore depth.
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { strict as assert } from 'node:assert'
import { chromium, webkit } from 'playwright-core'
import { depthScene } from '../tests/projection-fixture.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { readScene } from '../packages/engine/scene.mjs'

const root = process.argv.find(s => s.startsWith('http')) ?? 'http://127.0.0.1:42173/'
const out = resolve('.tmp/visual-review/projection')
mkdirSync(out, { recursive: true })
const dimensions = [
  [1440, 900],
  [390, 844],
  [320, 568],
]
async function check(browser, width, height, legacy) {
  const touch = width < 600
  const tag = browser.browserType().name() + '-' + width + (legacy ? '-legacy' : '-direct')
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
    locale: legacy ? 'en-GB' : 'en-US',
    reducedMotion: 'reduce',
  })
  const issues = []
  page.on('pageerror', e => issues.push(e.message))
  page.setDefaultTimeout(10500)
  const loc = id => page.locator('#' + id)
  const hit = async css => (touch ? page.tap(css) : page.click(css))
  const pick = async id => {
    if (!(await loc('tree').isVisible())) await hit('#mobileTabs [data-pane=tree]')
    await hit('[data-node="' + id + '"]')
    if (!(await loc('properties').isVisible())) await hit('[data-pane=properties]:visible')
  }
  const proof = async id => {
    const errors = await page.evaluate(() => {
      const bad = []
      for (const el of document.querySelectorAll(
        '#properties .block button,#preserved-depth,#properties .block .note',
      )) {
        if (el.clientWidth && el.scrollWidth > el.clientWidth + 1)
          bad.push([el.id || el.className, el.clientWidth, el.scrollWidth])
      }
      if (document.documentElement.scrollWidth > innerWidth) {
        bad.push(['width', innerWidth, document.documentElement.scrollWidth])
        for (const el of document.body.querySelectorAll('*')) {
          const r = el.getBoundingClientRect()
          if (r.right > innerWidth + 0.5 && r.width && bad.length < 12)
            bad.push([el.id || el.className || el.tagName, r.left, r.right])
        }
      }
      return bad
    })
    assert.deepEqual(errors, [], tag)
    await page.screenshot({ path: join(out, tag + '-' + id + '.png') })
  }
  const download = async () => {
    await hit('#export')
    const [file] = await Promise.all([page.waitForEvent('download'), hit('#saveScene')])
    return read(await file.path())
  }
  const open = async data => {
    await hit('#projects')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), hit('#load')])
    await chooser.setFiles({ name: 'warehouse.json', buffer: data, mimeType: 'application/json' })
    await page.waitForFunction(
      () => document.getElementById('projectName').textContent === 'Warehouse lift',
    )
    await loc('modal').waitFor({ state: 'hidden' })
  }
  const saved = () =>
    page.waitForFunction(
      () =>
        document.getElementById('app').dataset.storage === 'saved' &&
        location.hash.startsWith('#draft/'),
    )
  const original = depthScene()
  try {
    await page.goto(root + 'studio/index.html#orchard' + (legacy ? '/en' : ''))
    await page.locator('#canvas canvas').waitFor()
    await open(Buffer.from(JSON.stringify(original)))
    await pick('rail')
    await loc('prop-mode').selectOption('2d')
    await loc('preserved-depth').waitFor()
    await loc('editDepth').scrollIntoViewIfNeeded()
    assert.match(await loc('editDepth').innerText(), /3D/)
    assert.ok(await loc('animateKey').isHidden())
    await proof('retained')
    await pick('pine')
    assert.ok(await loc('prop-axis').isHidden())
    await loc('editDepth').waitFor()
    await pick('deck')
    await loc('prop-color').fill('#226ebb')
    await loc('prop-color').blur()
    assert.equal(await loc('prop-color').inputValue(), '#226ebb')
    await saved()
    const flat = await download()
    write(join(out, tag + '-flat.json'), flat)
    const level = readScene(flat.toString())
    assert.equal(level.projection, 'xy')
    assert.equal(level.mode, '2d')
    const expected = structuredClone(original)
    expected.nodes.find(n => n.id === 'deck').color = '#226ebb'
    assert.deepEqual(level.nodes, expected.nodes)
    const test = new Stage(level)
    try {
      for (let i = 0; i < 60; i++) test.step(0)
      assert.equal(test.vm.arrays['item.z'][1], 0)
      assert.equal(test.vm.arrays['item.x'][1], 1)
    } finally {
      test.dispose()
    }
    await page.reload()
    await page.locator('#canvas canvas').waitFor()
    await pick('rail')
    await loc('editDepth').waitFor()
    await hit('#editDepth')
    await loc('animateKey').waitFor()
    await hit('#animateKey')
    await loc('animation').waitFor()
    await loc('pathWhich').selectOption({ index: 2 })
    assert.equal(Number(await loc('pathZ').inputValue()), 4)
    await loc('pathZ').scrollIntoViewIfNeeded()
    await proof('restored')
    await hit('#pathCancel')
    const roundTrip = await download()
    write(join(out, tag + '-3d.json'), roundTrip)
    assert.deepEqual(readScene(roundTrip.toString()), expected)
    await page.goto(root + 'studio/index.html#midnight' + (legacy ? '/en' : ''))
    await page.locator('#canvas canvas').waitFor()
    await open(flat)
    await pick('pine')
    await hit('#editDepth')
    assert.equal(await loc('prop-axis').inputValue(), 'z')
    assert.equal(await loc('prop-travel').inputValue(), '4')
    assert.deepEqual(issues, [])
    console.log(tag, 'curve, axis, paint, draft, reload and exported scene verified')
  } catch (error) {
    await page.screenshot({ path: join(out, tag + '-failure.png') })
    console.error(tag, issues)
    throw error
  } finally {
    await page.close()
  }
}
for (const engine of process.argv.includes('--narrow') ? [webkit] : [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const [w, h] of dimensions.filter(
      ([w]) => w === 320 || !process.argv.includes('--narrow'),
    ))
      for (const legacy of [true, false]) await check(browser, w, h, legacy)
  } finally {
    await browser.close()
  }
}
