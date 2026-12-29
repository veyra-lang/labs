import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { preset, prepare, initialize, assess } from '../gallery/verse/corpus.mjs'
import { load } from '../src/index.mjs'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
mkdirSync('.tmp', { recursive: true })
const has = name => process.argv.includes('--' + name)
const engine = has('webkit') ? webkit : chromium
const browser = await engine.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1120, height: 710 }, permissions: [] })
page.setDefaultTimeout(25000)
const troubles = []
page.on('pageerror', error => troubles.push(error.message.slice(0, 120)))
page.on('console', message => {
  if (message.type() === 'error') troubles.push(message.text().slice(0, 120))
})
await page.addInitScript({ content: read('node_modules/axe-core/axe.min.js', 'utf8') })
await page.route('**/*', route => {
  if (['data:', 'blob:', 'file:'].includes(new URL(route.request().url()).protocol))
    return route.continue()
  troubles.push('Unexpected request outside the local page')
  return route.abort()
})
const click = name => page.locator('#vs-' + name).click()
const snapshot = () => page.evaluate(() => window.sample.scene.snapshot())
async function visit() {
  await page.goto(pathToFileURL(resolve('docs/d/verse/index.html')).href + '?test=1')
  await page.waitForFunction(() => window.sample)
  await page.evaluate(() => document.fonts.ready)
}
async function audit() {
  const issues = await page.evaluate(async () => {
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return result.violations.map(v => [v.id, v.nodes.slice(0, 5).map(n => n.target)])
  })
  if (issues.length) troubles.push(issues)
}
async function fit(w, h) {
  await page.setViewportSize({ width: w, height: h })
  await page.waitForTimeout(100)
  const errors = await page.evaluate(() =>
    ['header', '#tools', '#vs-studio', '#extra', '#vs-grid', '.vs-controls', '.vs-paper'].filter(
      id => {
        const el = document.querySelector(id)
        return el.scrollWidth > el.clientWidth + 1
      },
    ),
  )
  if (errors.length) troubles.push([w, h, errors])
}
async function save(name) {
  const [file] = await Promise.all([page.waitForEvent('download'), click(name)])
  return read(await file.path())
}
async function loadModel(buffer) {
  await page.setInputFiles('#tools input[type=file]', {
    name: 'example.json',
    mimeType: 'application/json',
    buffer,
  })
}
const sample = () => page.locator('.vs-output').textContent()
const heat = () =>
  page.evaluate(() => {
    const g = document.querySelector('#vs-map').getContext('2d')
    const data = g.getImageData(0, 0, 792, 792).data
    let sum = 0
    for (let i = 0; i < data.length; i += 4)
      sum = (Math.imul(sum, 31) + data[i] + data[i + 1] * 5 + data[i + 2] * 257) >>> 0
    return sum
  })
try {
  await visit()
  const initial = await snapshot(),
    startHeat = await heat()
  const output = await sample()
  assert.equal(initial.step, 0)
  assert.equal(initial.attached, true)
  await audit()
  await click('one')
  assert.equal((await snapshot()).step, 1)
  await page.click('#restart')
  assert.equal(await sample(), output)
  await click('train')
  await page.waitForFunction(() => window.sample.app.e.step.value >= 120)
  await click('train')
  const paused = await snapshot()
  assert.equal(paused.running, false)
  assert.ok(paused.step >= 120 && paused.step < 2500)
  await page.waitForTimeout(140)
  assert.equal((await snapshot()).step, paused.step)
  await click('train')
  await page.waitForFunction(() => !window.sample.scene.snapshot().running)
  const trained = await snapshot()
  assert.equal(trained.step, 2500)
  const expected = load(read('gallery/verse/sim.vey', 'utf8'))
  initialize(expected, prepare(preset('tides')), 281)
  expected.exports.train(2500, 0.003)
  const reference = assess(expected),
    final = trained.metrics.at(-1)
  assert.ok(final.held < initial.metrics[0].held * 0.5)
  // Browser math libraries may differ slightly after thousands of updates.
  assert.ok(Math.abs(final.held - reference.held) < 0.5)
  assert.notEqual(await sample(), output)
  assert.notEqual(await heat(), startHeat)
  await page.mouse.move(0, 0)
  await page.screenshot({ path: '.tmp/verse-main.png' })
  if (has('cover')) await page.screenshot({ path: '.tmp/verse.jpg', quality: 94 })
  const generated = await sample()
  assert.equal((await save('export')).toString('utf8'), generated)
  const checkpoint = await save('save')
  const parsed = JSON.parse(checkpoint)
  assert.equal(parsed.step, 2500)
  assert.equal(parsed.weights.length, 11136)
  assert.equal(parsed.firstMoment.length, 11136)
  assert.equal(Object.hasOwn(parsed, 'text'), false)
  assert.equal(Object.hasOwn(parsed, 'corpus'), false)
  const map = await heat()
  await click('grad')
  assert.notEqual(await heat(), map)
  await page.selectOption('#vs-head', '1')
  const state = await snapshot()
  assert.ok(state.gradient && state.head === 1)
  await click('window')
  await page.screenshot({ path: '.tmp/verse-gradient.png' })
  await click('attend')
  await click('one')
  await loadModel(checkpoint)
  await page.waitForFunction(() => window.sample.app.e.step.value === 2500)
  assert.equal((await snapshot()).attached, true)
  assert.equal(await sample(), generated)
  await click('one')
  const restored = JSON.parse(await save('save'))
  assert.equal(restored.step, 2501)
  const local =
    'Zo\u00eb watches the tide in \u4eac\u90fd.\nThe boat passes a cafe\u0301. \u{1f6a4}\n'.repeat(
      12,
    )
  await click('edit')
  await page.fill('#vs-text', 'too short')
  assert.ok(await page.locator('#vs-apply').isDisabled())
  await page.setInputFiles('#vs-upload', {
    name: 'example.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(local),
  })
  await page.waitForSelector('#vs-apply:enabled')
  await page.fill('#vs-seed', '1401')
  await click('apply')
  await page.waitForSelector('#vs-editor', { state: 'hidden' })
  assert.equal((await snapshot()).seed, 1401)
  assert.equal((await snapshot()).trainEnd, prepare(local).split)
  await page.selectOption('#vs-steps', '100')
  await click('train')
  await page.waitForFunction(() => window.sample.app.e.step.value === 100)
  await loadModel(checkpoint)
  await page.waitForFunction(() => !window.sample.scene.snapshot().attached)
  assert.ok(await page.locator('#vs-train').isDisabled())
  assert.equal((await snapshot()).trainEnd, 0)
  await click('draw')
  assert.ok((await sample()).length >= 78)
  await click('edit')
  await click('tides')
  await click('apply')
  await page.waitForFunction(() => window.sample.scene.snapshot().attached)
  assert.equal((await snapshot()).step, 2500)
  await click('one')
  const continuation = JSON.parse(await save('save'))
  assert.deepEqual(continuation.weights, restored.weights)
  assert.deepEqual(continuation.secondMoment, restored.secondMoment)
  await loadModel(Buffer.from('{}'))
  await page.waitForFunction(() =>
    document.querySelector('#message').textContent.includes('incompatible'),
  )
  assert.equal((await snapshot()).step, 2501)
  await click('help')
  await audit()
  await click('close-guide')
  await visit()
  await click('edit')
  await click('city')
  assert.equal(await page.inputValue('#vs-text'), preset('city'))
  await click('apply')
  await page.waitForSelector('#vs-editor', { state: 'hidden' })
  assert.equal((await snapshot()).trainEnd, prepare(preset('city')).split)
  assert.equal(await page.inputValue('#vs-prompt'), 'the tram ')
  await click('one')
  assert.equal((await snapshot()).step, 1)
  for (const [w, h] of [
    [320, 680],
    [390, 844],
    [560, 770],
    [768, 980],
    [890, 485],
    [1440, 900],
  ]) {
    await fit(w, h)
    if (w === 390) {
      await audit()
      await page.screenshot({ path: '.tmp/verse-phone.png' })
      await click('edit')
      await audit()
      await click('close-editor')
    }
  }
  assert.deepEqual(troubles, [])
  console.log(engine.name(), 'Verse Lab passed', {
    initial: initial.metrics[0].held,
    held: final.held,
    step: trained.step,
    bytes: checkpoint.length,
  })
} catch (error) {
  console.log(JSON.stringify(troubles))
  await page.screenshot({ path: '.tmp/verse-failure.png' })
  throw error
} finally {
  await browser.close()
}
