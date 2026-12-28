import { chromium, webkit } from 'playwright-core'
import { build } from 'esbuild'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
mkdirSync('.tmp', { recursive: true })
const has = name => process.argv.includes('--' + name)
const engine = has('webkit') ? webkit : chromium
const app = read('docs/d/voice/index.html')
const host = createServer((req, res) => {
  if (req.method !== 'GET' || !req.url.startsWith('/d/voice/')) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(app)
})
const injection = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import {paintFrame} from './gallery/voice/films.mjs'
import {sensor} from './gallery/voice/model.mjs'
window.fixtureSensor=sensor
const tracks=[]
let requests=0
window.fixtureState=()=>({requests,active:tracks.filter(t=>t.readyState==='live').length})
window.fakeStart=0
window.fakeWord=1
window.fakeMode=1
window.refuse=false
Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{async getUserMedia(options){
  if(options.audio!==false||!options.video)throw Error('Only silent synthetic video is allowed')
  requests++
  if(window.refuse)throw new DOMException('Denied','NotAllowedError')
  const camera=document.createElement('canvas')
  camera.width=768;camera.height=480
  const c=camera.getContext('2d',{alpha:false})
  function paint(){
    const t=Math.max(0,Math.min(1,(performance.now()-window.fakeStart-1500)/2600))
    paintFrame(c,window.fakeMode,window.fakeWord,15,t,false)
  }
  paint()
  const stream=camera.captureStream(30)
  const timer=setInterval(()=>{if(stream.active)paint();else clearInterval(timer)},32)
  tracks.push(...stream.getTracks())
  return stream
}}})
window.addEventListener('securitypolicyviolation',()=>window.fixtureCSP=true)
`,
  },
  write: false,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
})
const problems = []
let browser
try {
  host.listen(0, '127.0.0.1')
  await once(host, 'listening')
  const origin = 'http://127.0.0.1:' + host.address().port
  browser = await engine.launch({ headless: true })
  const ctx = await browser.newContext({ viewport: { width: 1120, height: 710 }, permissions: [] })
  await ctx.addInitScript({ content: injection.outputFiles[0].text })
  await ctx.addInitScript({ content: read('node_modules/axe-core/axe.min.js', 'utf8') })
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url())
    if (['blob:', 'data:'].includes(url.protocol)) return route.continue()
    if (
      url.origin === origin &&
      url.pathname === '/d/voice/' &&
      route.request().isNavigationRequest()
    )
      return route.continue()
    problems.push('Unexpected request outside the local page')
    return route.abort()
  })
  const page = await ctx.newPage()
  page.on('pageerror', error => problems.push(error.message.slice(0, 100)))
  page.on('console', message => {
    if (message.type() === 'error') problems.push(message.text().slice(0, 100))
  })
  page.on('dialog', dialog => dialog.accept())
  page.setDefaultTimeout(13000)
  const click = name => page.locator('#v-' + name).click()
  const state = () => page.evaluate(() => window.fixtureState())
  const word = () => page.textContent('#v-word')
  async function visit(locale = 'en') {
    await page.goto(origin + '/d/voice/?test=1&lang=' + locale)
    await page.waitForFunction(() => window.sample)
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await word(), 'мир')
    assert.deepEqual(await state(), { requests: 0, active: 0 })
    assert.equal(await page.evaluate(() => window.fixtureCSP), undefined)
  }
  async function audit() {
    const issues = await page.evaluate(async () => {
      const results = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
      return results.violations.map(v => [v.id, v.nodes.slice(0, 5).map(n => n.target)])
    })
    if (issues.length) problems.push(issues)
  }
  async function fit(width, height) {
    await page.setViewportSize({ width, height })
    const errors = await page.evaluate(() => {
      const all = ['#area', '#extra', '#voice-lab', '#v-layout', 'header', '#tools']
      return all.filter(id => {
        const el = document.querySelector(id)
        return el.scrollWidth > el.clientWidth + 1
      })
    })
    assert.deepEqual(errors, [])
  }
  async function finishDemo() {
    await page.evaluate(() => {
      window.sample.draw(3)
    })
    await page.waitForFunction(() => !document.querySelector('#v-clip0').disabled)
  }
  async function saveTwice(index, label, language) {
    await click('clip' + index)
    await page.selectOption('#v-slot', '-1')
    await page.fill('#v-name', label)
    await page.fill('#v-lang', language)
    for (let i = 1; i <= 2; i++) {
      await click('train')
      await finishDemo()
      assert.equal(await word(), label)
      assert.equal(await page.evaluate(k => window.sample.app.e.examples(k), index), i)
    }
  }
  async function dictionaryChecks() {
    await visit()
    await click('personal')
    await saveTwice(0, 'River', 'English')
    await saveTwice(1, 'Солнце', 'Русский')
    await click('clip0')
    await page.selectOption('#v-slot', '0')
    await click('examine')
    await finishDemo()
    assert.equal(await page.textContent('#v-result-title'), 'Correct')
    await click('library')
    await page.waitForSelector('#v-book-dialog[open]')
    assert.match(await page.textContent('#v-book-privacy'), /handwriting or lip movements/)
    await fit(390, 820)
    await audit()
    await page.screenshot({ path: '.tmp/voice-dictionary.png' })
    const [download] = await Promise.all([page.waitForEvent('download'), click('save-book')])
    const buffer = read(await download.path())
    const name = download.suggestedFilename(),
      mimeType = 'application/json'
    const parsed = JSON.parse(buffer.toString('utf8'))
    assert.equal(name, 'silent-pen.json')
    assert.deepEqual(
      parsed.words.map(row => [row.word, row.language, row.examples.length]),
      [
        ['River', 'English', 2],
        ['Солнце', 'Русский', 2],
      ],
    )
    for (const row of parsed.words) for (const trace of row.examples) assert.equal(trace.length, 96)
    await visit()
    const counts = () =>
      page.evaluate(() => {
        const { e, a } = window.sample.app
        return [a['words.size'][24], a['words.size'][25]]
      })
    assert.deepEqual(await counts(), [0, 0])
    await click('library')
    const open = content => page.setInputFiles('#v-book-file', { name, mimeType, buffer: content })
    const pending = () => page.waitForSelector('#v-book-approval:not([hidden])')
    await open(buffer)
    await pending()
    assert.equal(await page.textContent('#v-accept-book'), 'Load words')
    assert.deepEqual(await counts(), [0, 0])
    await click('accept-book')
    assert.deepEqual(await counts(), [2, 2])
    for (const [index, title] of [
      [0, 'Not counted'],
      [0, 'Not counted'],
      [0, 'Correct'],
      [1, 'Not counted'],
      [1, 'Different word'],
      [3, 'No match'],
    ]) {
      await click('clip' + index)
      await click('examine')
      await finishDemo()
      assert.equal(await page.textContent('#v-result-title'), title)
      assert.equal(await page.inputValue('#v-slot'), '0')
    }
    await fit(320, 680)
    await click('library')
    const invalid = structuredClone(parsed)
    invalid.words[1].examples[1].fill(0)
    await open(Buffer.from(JSON.stringify(invalid)))
    await page.waitForSelector('#v-book-alert:not([hidden])')
    assert.deepEqual(await counts(), [2, 2])
    await open(buffer)
    await pending()
    assert.equal(await page.textContent('#v-accept-book'), 'Replace dictionary')
    await click('cancel-book')
    const [second] = await Promise.all([page.waitForEvent('download'), click('save-book')])
    assert.deepEqual(read(await second.path()), buffer)
    assert.deepEqual(await state(), { requests: 0, active: 0 })
    await fit(1120, 710)
    console.log(
      'Portable dictionary',
      buffer.length,
      'bytes · explicit import, refusal, fresh test and exact re-export',
    )
  }

  async function heldOut() {
    const result = await page.evaluate(() => {
      const { vm } = window.sample.app
      const model = window.fixtureSensor(vm)
      const e = vm.exports
      const results = []
      for (const mode of [0, 1]) {
        model.teach(mode)
        for (let word = 0; word < 4; word++)
          for (let v = 2; v < 12; v++) {
            const frames = [51, 64, 76, 45, 56][v % 5]
            const prepared = model.clip(mode, word, v, frames, v % 2 === 0)
            const predicted = prepared || e.recognize()
            results.push({ mode, word, v, predicted, frames, seen: e.seen.value })
          }
      }
      return results
    })
    assert.equal(result.length, 80)
    for (const row of result) {
      if (row.word === 3) assert.ok([-9, -10].includes(row.predicted), JSON.stringify(row))
      else assert.equal(row.predicted, row.word, JSON.stringify(row))
      assert.equal(row.seen, row.frames)
    }
    console.log('60 held-out motions recognized and 20 untrained motions declined')
  }
  await visit()
  await page.screenshot({ path: '.tmp/voice-main.png' })
  if (has('cover')) await page.screenshot({ path: '.tmp/voice.jpg', quality: 94 })
  await audit()
  await click('ink')
  assert.equal(await word(), 'мир')
  await click('ink')
  await click('overlay')
  assert.equal(await word(), 'мир')
  await click('overlay')
  await click('clip3')
  await finishDemo()
  assert.equal(await word(), 'No match')
  await click('lips')
  await page.mouse.move(0, 0)
  await page.waitForTimeout(200)
  await page.screenshot({ path: '.tmp/voice-lips.png' })
  assert.equal(await word(), 'мама')
  await click('clip1')
  await finishDemo()
  assert.equal(await word(), 'hello')
  await click('clip3')
  await finishDemo()
  assert.equal(await word(), 'No match')
  await click('help')
  await page.waitForSelector('#v-guide[open]')
  await audit()
  await click('close-guide')
  if (!has('ui-only')) await heldOut()
  await dictionaryChecks()
  await visit()
  await click('personal')
  await saveTwice(0, 'River', 'English')
  await saveTwice(1, 'Солнце', 'Русский')
  await click('clip0')
  await click('run')
  await finishDemo()
  assert.equal(await word(), 'River')
  await page.screenshot({ path: '.tmp/voice-learn.png' })
  await audit()
  if (!has('ui-only')) {
    for (let trial = 0; trial < (has('repeat') ? 3 : 1); trial++) {
      const [download] = await Promise.all([page.waitForEvent('download'), click('export')])
      const name = download.suggestedFilename()
      const mimeType = name.endsWith('.mp4') ? 'video/mp4' : 'video/webm'
      const buffer = read(await download.path())
      assert.ok(buffer.length > 2048)
      await page.setInputFiles('#v-upload', { name, mimeType, buffer })
      await page.waitForFunction(
        () =>
          !document.querySelector('#v-start').disabled &&
          document.querySelector('#v-timing').hidden === false,
      )
      await click('run')
      await page.waitForFunction(
        () => document.querySelector('#v-result-title').textContent !== 'Reading motion',
      )
      assert.equal(await word(), 'River', await page.textContent('#v-explain'))
      await page.screenshot({ path: '.tmp/voice-file.png' })
      console.log('Local encoded clip recognized', mimeType, buffer.length)
      await click('device-off')
      if (has('repeat') && trial < 2) {
        await click('clip0')
        await click('run')
        await finishDemo()
      }
    }
    await click('camera')
    await page.waitForFunction(() => document.querySelector('#v-status').textContent === 'In view')
    assert.deepEqual(await state(), { requests: 1, active: 1 })
    await page.evaluate(() => {
      window.fakeStart = performance.now()
      document.querySelector('#v-run').click()
    })
    await page.waitForFunction(
      () => document.querySelector('#v-result-title').textContent !== 'Reading motion',
    )
    assert.equal(await word(), 'Солнце')
    await click('device-off')
    assert.deepEqual(await state(), { requests: 1, active: 0 })
    await page.evaluate(() => {
      window.refuse = true
    })
    await click('camera')
    await page.waitForSelector('#v-alert:visible')
    assert.deepEqual(await state(), { requests: 2, active: 0 })
    console.log('Silent canvas camera classified, explicit stop and denial passed')
    await click('lips')
    await saveTwice(0, 'Test A', 'Русский')
    await saveTwice(1, 'Test B', 'English')
    await page.evaluate(() => {
      window.refuse = false
      window.fakeMode = 0
      window.fakeWord = 1
    })
    await click('camera')
    await page.waitForFunction(() => !document.querySelector('#v-zoom').disabled)
    await page.evaluate(() => {
      const zoom = document.querySelector('#v-zoom')
      zoom.value = 1
      zoom.dispatchEvent(new Event('input', { bubbles: true }))
      window.fakeStart = performance.now()
      document.querySelector('#v-run').click()
    })
    await page.waitForFunction(
      () => document.querySelector('#v-result-title').textContent !== 'Reading motion',
    )
    assert.equal(await word(), 'Test B')
    await page.click('#code')
    assert.deepEqual(await state(), { requests: 3, active: 0 })
    await page.click('#dismiss')
    await click('pen')
    assert.equal(await page.evaluate(() => window.sample.app.e.examples(0)), 2)
    console.log(
      'Separate personal lip bank recognized synthetic camera, source drawer stopped capture',
    )
  }
  await visit('ru')
  for (const [w, h] of [
    [320, 640],
    [390, 844],
    [580, 810],
    [768, 980],
    [960, 730],
    [1440, 900],
  ]) {
    await fit(w, h)
    if (w === 390) {
      await page.screenshot({ path: '.tmp/voice-mobile.png' })
      await audit()
    }
  }
  assert.deepEqual(problems, [])
  console.log(engine.name(), 'Silent Words passed')
} catch (error) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0]
    await page?.screenshot({ path: '.tmp/voice-failure.png' })
    console.error(problems)
  }
  throw error
} finally {
  await browser?.close()
  host.closeAllConnections()
  await new Promise(resolve => host.close(resolve))
}
