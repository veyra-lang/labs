// Opening the source drawer must leave edits, controls, memory and exports
// intact. Exercises use isolated fixtures and block external requests.
import { chromium, webkit, firefox } from 'playwright-core'
import { readFileSync as file, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
const flags = process.argv.slice(2),
  has = name => flags.includes('--' + name)
const site = resolve(flags.find(v => v.startsWith('--docs='))?.slice(7) ?? 'docs')
const all = [
  'link',
  'wind',
  'rows',
  'ink',
  'orbit',
  'routes',
  'stack',
  'attention',
  'draw',
  'loom',
  'voice',
  'islet',
  'coral',
  'bulb',
  'parallax',
  'verse',
  'sound',
]
const wanted = flags.filter(x => !x.startsWith('--')),
  ids = wanted.length ? wanted : all
for (const id of ids) assert.ok(all.includes(id), 'Expected a supported gallery tool')
const engine = has('webkit') ? webkit : has('firefox') ? firefox : chromium
const landscape = has('landscape'),
  mobile = has('mobile') || landscape,
  width = landscape ? 568 : mobile ? 320 : 1440,
  height = landscape ? 320 : mobile ? 568 : 900
const label = engine.name() + '-' + width
const out = resolve('.tmp/drawer-state', has('portable') ? 'portable-results' : 'actions', label)
mkdirSync(out, { recursive: true })
const origin = 'http://127.0.0.1:49189'
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium
    ? { channel: 'chromium', args: ['--mute-audio', '--use-angle=metal'] }
    : {}),
})
const titleFor = {
  link: '#timeline',
  wind: '#body0',
  rows: '#data',
  ink: '#initial span',
  orbit: '#cohort',
  routes: '#bridge0',
  stack: '#show-mask',
  attention: '#features',
  draw: '#shape0',
  loom: '#pattern option:first-child',
  voice: '#v-file',
  islet: '#coast-glb',
  coral: '#fr-help',
  bulb: '#fr-help',
  parallax: '#dp-mode0',
  verse: '#vs-edit',
  sound: '#selectionTitle',
}
function guard() {
  const state = (window.stateFixture = { writes: 0, requests: 0 })
  for (const name of [
    'AudioContext',
    'webkitAudioContext',
    'OfflineAudioContext',
    'WebSocket',
    'RTCPeerConnection',
  ]) {
    if (typeof window[name] === 'function')
      window[name] = new Proxy(window[name], {
        construct() {
          state.requests++
          throw Error('Audio and network transports are disabled in this fixture')
        },
      })
  }
  const disabled = () => {
    state.requests++
    return Promise.reject(Error('Capture disabled'))
  }
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      getUserMedia: disabled,
      getDisplayMedia: disabled,
    },
    configurable: true,
  })
  Storage.prototype.setItem = () => {
    state.writes++
    throw Error('No storage writes')
  }
}

function instant() {
  const s = window.sample
  const fields = [...document.querySelectorAll('input,textarea,select,canvas,video')].map(e => [
    e,
    e.value,
    e.checked,
  ])
  const buffer = s.app.e.memory.buffer
  const runs = Object.entries(s.app.a).map(([name, array]) => [
    name,
    array,
    new Uint8Array(array.buffer, array.byteOffset, array.byteLength).slice(),
  ])
  const global = Object.entries(s.app.e)
    .filter(([, v]) => v instanceof WebAssembly.Global)
    .map(([k, v]) => [k, v, v.value])
  const t = s.app.time
  const controls = [...document.querySelectorAll('input,textarea,select')]
  const active = document.getElementById('code')
  active.focus({ preventScroll: true })
  active.click()
  const drawer = document.getElementById('drawer')
  const excerpt = document.getElementById('key-lines')
  const initial =
    drawer.open &&
    !document.getElementById('essence').hidden &&
    document.getElementById('program').hidden &&
    excerpt.textContent === s.app.meta.focus.excerpt
  document.getElementById('show-file').click()
  const whole =
    !document.getElementById('program').hidden &&
    document.querySelectorAll('#program .origin-line').length === s.app.meta.focus.count
  document.getElementById('show-focus').click()
  const restored =
    !document.getElementById('essence').hidden && document.getElementById('program').hidden
  drawer.close()
  const changed = runs
    .filter(([, a, b]) => {
      const now = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
      if (now.length !== b.length) return true
      for (let i = 0; i < now.length; i++) if (now[i] !== b[i]) return true
      return false
    })
    .map(([name]) => name)
  return {
    same: window.sample === s && buffer === window.sample.app.e.memory.buffer && t === s.app.time,
    focus: document.activeElement === active,
    controls: controls.length === document.querySelectorAll('input,textarea,select').length,
    fields: fields
      .filter(([e, v, c]) => !e.isConnected || e.value !== v || e.checked !== c)
      .map(([e]) => e.id || e.localName),
    arrays: changed,
    globals: global.filter(([, v, x]) => !Object.is(x, v.value)).map(([k]) => k),
    initial,
    whole,
    restored,
    writes: window.stateFixture.writes,
  }
}

const failures = []
async function check(id) {
  const errors = []
  const ctx = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile && engine !== firefox,
    hasTouch: mobile,
    permissions: [],
    serviceWorkers: 'block',
    acceptDownloads: true,
  })
  await ctx.addInitScript(guard)
  const pathname = '/d/' + id + '/index.html'
  await ctx.route(/^https?:/, request => {
    const url = new URL(request.request().url())
    if (url.origin !== origin) {
      errors.push('external request')
      return request.abort()
    }
    if (url.pathname === '/favicon.ico') return request.fulfill({ status: 204 })
    if (url.pathname === pathname)
      return request.fulfill({
        status: 200,
        body: file(join(site, pathname)),
        contentType: 'text/html;charset=utf-8',
      })
    if (url.pathname === '/case/' + id + '.html')
      return request.fulfill({
        status: 200,
        body: '<!doctype html><title>Study</title><p>Study</p>',
        contentType: 'text/html;charset=utf-8',
      })
    errors.push('unexpected URL ' + url.pathname)
    return request.abort()
  })
  const p = await ctx.newPage()
  p.on('pageerror', err => errors.push(err.message.slice(0, 320)))
  p.setDefaultTimeout(10500)
  const at = selector => p.locator(selector)
  const click = async selector => (mobile ? at(selector).tap() : at(selector).click())
  const save = async selector => {
    const [download] = await Promise.all([
      p.waitForEvent('download', { timeout: 25000 }),
      click(selector),
    ])
    assert.equal(await download.failure(), null)
    return { name: download.suggestedFilename(), buffer: file(await download.path()) }
  }
  const close = async () => {
    if (await at('dialog[open]').count()) await p.keyboard.press('Escape')
  }
  const shot = async label => {
    if (has('shots')) await p.screenshot({ path: join(out, id + '-' + label + '.png') })
  }
  async function checkLayout() {
    if (id === 'voice' && (await at('#v-timing').isVisible())) {
      for (const field of ['#v-center', '#v-length', '#v-zoom', '#v-start']) {
        const box = await at(field).boundingBox()
        assert.ok(
          box && box.x >= 0 && box.x + box.width <= width + 1 && box.width >= 44,
          field + ' must fit the screen',
        )
      }
    }
    if (id === 'orbit') {
      const separated = async (left, right) => {
        const a = await at(left).boundingBox(),
          b = await at(right).boundingBox()
        if (!a || !b) return
        assert.ok(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
          left + ' overlaps ' + right,
        )
      }
      await separated('#resume', '.scope')
      await separated('.actions', '.obs')
    }
  }
  async function inspectSource() {
    const title = at(titleFor[id]).first()
    const label = (await title.textContent()).trim()
    const url = p.url()
    const report = await p.evaluate(instant)
    assert.ok(report.same, 'the same app, memory and instant')
    assert.ok(
      report.initial && report.whole && report.restored,
      'key lines, complete program, key lines',
    )
    assert.equal(report.writes, 0)
    assert.deepEqual(report.fields, [])
    assert.deepEqual(report.globals, [])
    assert.deepEqual(report.arrays, [])
    assert.ok(report.controls)
    assert.ok(report.focus)
    assert.equal((await title.textContent()).trim(), label)
    assert.equal(p.url(), url)
    await p.waitForTimeout(100)
    await shot('source-closed')
    await checkLayout()
    assert.ok(
      await p.evaluate(
        () => window.initialApp === window.sample && window.initialVM === window.sample.app.vm,
      ),
    )
  }
  async function equalFile(get) {
    const before = await get()
    await close()
    await inspectSource()
    const after = await get()
    assert.equal(after.name, before.name)
    assert.ok(after.buffer.equals(before.buffer), before.name + ' changed after inspecting source')
    console.log(id, before.name, before.buffer.length, 'bytes equal')
    await close()
    return before
  }
  async function study() {
    if (!(await at('#study').isVisible())) return
    await click('#study')
    const articleLink = await at('#openGuide').evaluate(e => [e.target, e.rel, e.href])
    assert.equal(articleLink[0], '_blank')
    assert.match(articleLink[1], /noopener/)
    if (has('portable')) {
      assert.equal(articleLink[2], 'https://veyra-lang.github.io/veyra/case/' + id + '.html')
      await click('#dismiss')
      return
    }
    assert.equal(articleLink[2], origin + '/case/' + id + '.html')
    const [article] = await Promise.all([ctx.waitForEvent('page'), click('#openGuide')])
    await article.waitForLoadState()
    assert.equal(await article.title(), 'Study')
    assert.ok(await article.evaluate(() => opener === null))
    await article.close()
    await p.bringToFront()
    await click('#dismiss')
    assert.ok(await p.evaluate(() => window.initialApp === window.sample))
  }
  try {
    await p.goto(origin + pathname + '?test=1')
    await p.waitForFunction(() => window.sample && document.body.dataset.ready === 'true')
    await p.evaluate(() => {
      window.initialApp = window.sample
      window.initialVM = sample.app.vm
    })
    await p.waitForTimeout(120)
    switch (id) {
      case 'sound': {
        await at('#example').selectOption('steady')
        await at('#harmonics').selectOption('2')
        await at('#hz').fill('87')
        await at('#width').fill('6')
        assert.equal(await at('#listen').isVisible(), false)
        assert.equal(await at('#save').isVisible(), false)
        await study()
        const before = await equalFile(() => save('#model-data'))
        assert.equal(before.name, 'filter-model.csv')
        const bins = before.buffer
          .toString()
          .trim()
          .split(/\r?\n/)
          .slice(1)
          .map(row => row.split(',').map(Number))
        assert.equal(bins.length, 341)
        assert.ok(
          bins.every(
            (row, i) =>
              row.every(Number.isFinite) &&
              row[0] === 20 + i &&
              row[5] === 87 &&
              row[6] === 6 &&
              row[7] === 2,
          ),
        )
        const report = await p.evaluate(() => {
          const { a, e } = window.sample.app
          const names = [
            'input',
            'clean',
            'removed',
            'original',
            'folded',
            'down',
            'fft.re',
            'fft.im',
            'block',
            'dryBlock',
            'sourceBlock',
            'wave.before',
            'wave.after',
            'wave.residual',
          ]
          const empty = () => names.every(key => a[key].every(n => n === 0))
          const before = empty()
          for (const key of names) a[key][a[key].length - 1] = 1
          window.sample.scene.reset()
          const reset = empty() && e.diagram.value === 1
          window.dispatchEvent(new Event('pagehide'))
          const arrays = Object.values(a).every(array => array.every(n => n === 0))
          const cleared = [
            'wetA',
            'wetB',
            'wetC',
            'wetU',
            'wetV',
            'measured',
            'cached',
            'peak',
            'limited',
            'difference',
          ].every(key => e[key].value === 0)
          return [before, reset, arrays, cleared]
        })
        assert.deepEqual(report, [true, true, true, true])
        break
      }
      case 'voice': {
        await click('#v-personal')
        const capture = async (i, title, language) => {
          await click('#v-clip' + i)
          await at('#v-slot').selectOption('-1')
          await at('#v-name').fill(title)
          await at('#v-lang').fill(language)
          for (let j = 0; j < 2; j++) {
            await click('#v-train')
            await p.evaluate(() => window.sample.draw(3))
            await p.waitForFunction(() => !document.getElementById('v-clip0').disabled)
            assert.equal(await at('#v-word').textContent(), title)
          }
        }
        await capture(0, 'River', 'English')
        await capture(1, '\u4eac\u90fd', 'Japanese')
        const book = async () => {
          await click('#v-library')
          return save('#v-save-book')
        }
        const content = await equalFile(book)
        const words = JSON.parse(content.buffer).words
        assert.deepEqual(
          words.map(row => [row.word, row.language, row.examples.length]),
          [
            ['River', 'English', 2],
            ['\u4eac\u90fd', 'Japanese', 2],
          ],
        )
        await click('#v-clip0')
        await at('#v-slot').selectOption('-1')
        await at('#v-name').fill('private label')
        await at('#v-lang').fill('English')
        await inspectSource()
        assert.equal(await at('#v-name').inputValue(), 'private label')
        await study()
        assert.equal(await at('#v-name').inputValue(), 'private label')
        if (
          !has('no-video') &&
          (await at('#v-export').isVisible()) &&
          (await at('#v-export').isEnabled())
        ) {
          const clip = await save('#v-export')
          console.log('voice synthetic video', clip.name, clip.buffer.length, 'bytes')
          const mimeType = clip.name.endsWith('mp4') ? 'video/mp4' : 'video/webm'
          await at('#v-upload').setInputFiles({ ...clip, mimeType })
          await p.waitForFunction(
            () =>
              !document.getElementById('v-start').disabled &&
              !document.getElementById('v-timing').hidden &&
              !document.getElementById('v-run').disabled,
          )
          await inspectSource()
          await study()
          assert.ok(await at('#v-timing').isVisible(), 'file remains open after visiting the study')
          await click('#v-run')
          await p.waitForFunction(() => document.getElementById('v-word').textContent === 'River')
          const after = await book()
          assert.ok(after.buffer.equals(content.buffer), 'video should not alter the dictionary')
          await close()
        } else console.log('voice clip round-trip skipped, recording not enabled or unavailable')
        await click('#v-library')
        await at('#v-book-file').setInputFiles({
          name: content.name,
          mimeType: 'application/json',
          buffer: content.buffer,
        })
        await at('#v-book-approval').waitFor()
        await click('#v-accept-book')
        const restored = await book()
        assert.ok(restored.buffer.equals(content.buffer), 'dictionary import round-trip')
        await close()
        break
      }
      case 'verse': {
        const corpus =
          'Zo\u00eb visits \u4eac\u90fd.\nThe wind moves over the water. \u{1f6a4}\n'.repeat(12)
        await click('#vs-edit')
        await at('#vs-upload').setInputFiles({
          name: 'text.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from(corpus),
        })
        await at('#vs-apply:enabled').waitFor()
        await at('#vs-seed').fill('1401')
        await click('#vs-apply')
        await at('#vs-editor').waitFor({ state: 'hidden' })
        await at('#vs-steps').selectOption('100')
        await click('#vs-train')
        await p.waitForFunction(() => window.sample.app.e.step.value === 100)
        await at('#vs-head').selectOption('1')
        await click('#vs-grad')
        const file = await equalFile(() => save('#vs-save'))
        const data = JSON.parse(file.buffer)
        assert.equal(data.step, 100)
        assert.equal(data.seed, 1401)
        assert.equal(data.weights.length, 11136)
        await study()
        assert.equal(await at('#vs-head').inputValue(), '1')
        await click('#vs-edit')
        assert.equal(await at('#vs-text').inputValue(), corpus)
        await close()
        break
      }
      case 'draw': {
        await click('#shape1')
        await click('#rename')
        await at('#label').fill('private <label>')
        await click('#apply')
        const sheet = async () => {
          await click('#sheet-file')
          return save('#save-sheet')
        }
        const result = await equalFile(sheet)
        assert.ok(JSON.parse(result.buffer).items.some(node => node.label === 'private <label>'))
        break
      }
      case 'rows': {
        const [picker] = await Promise.all([p.waitForEvent('filechooser'), click('#open')])
        await picker.setFiles({
          name: 'local.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('Hours,Power,Note\n1,2,North\n3,8,South\n5,10,West\n7,0,East\n'),
        })
        await p.waitForFunction(() =>
          [...document.querySelectorAll('option')].some(x => x.textContent.endsWith('Hours')),
        )
        await equalFile(() => save('#export'))
        break
      }
      case 'parallax': {
        const image = await p.evaluate(() => {
          const canvas = document.createElement('canvas')
          canvas.width = 420
          canvas.height = 300
          const g = canvas.getContext('2d')
          g.fillStyle = '#336681'
          g.fillRect(0, 0, 420, 300)
          g.fillStyle = '#f6cc97'
          g.fillRect(106, 45, 214, 220)
          return canvas.toDataURL('image/png').split(',')[1]
        })
        await at('#dp-image-file').setInputFiles({
          name: 'study.png',
          mimeType: 'image/png',
          buffer: Buffer.from(image, 'base64'),
        })
        await p.waitForFunction(() => window.sample.scene.snapshot().source === 'local')
        await at('#dp-method').selectOption('2')
        await click('#dp-paint')
        const box = await at('#dp-frame').boundingBox()
        if (mobile) await p.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5)
        else await p.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
        await p.waitForTimeout(360)
        await equalFile(() => save('#dp-depth'))
        await click('#dp-done')
        await study()
        assert.equal(await p.evaluate(() => window.sample.scene.snapshot().source), 'local')
        break
      }
      case 'link': {
        await at('#transport').selectOption('tab')
        const capture = async () => {
          await click('#timeline')
          await click('#echo-reorder')
          return save('#echo-save')
        }
        const log = await equalFile(capture)
        assert.ok(JSON.parse(log.buffer).samples.length > 1)
        break
      }
      case 'wind': {
        await click('#plan1')
        await click('#compare')
        await at('#wind-csv:enabled').waitFor({ timeout: 30000 })
        const { buffer } = await equalFile(() => save('#wind-csv'))
        assert.ok(buffer.toString().trim().split('\n').length >= 3)
        break
      }
      case 'orbit': {
        await click('#core')
        await click('#pause')
        const { buffer } = await equalFile(() => save('#orbit-csv'))
        assert.ok(buffer.toString().trim().split('\n').length > 1)
        break
      }
      case 'routes': {
        await click('#jump')
        await click('#bridge1')
        const { buffer } = await equalFile(() => save('#export'))
        const rows = buffer.toString().trim().split('\n').slice(1)
        assert.equal(rows.length, 9)
        assert.ok(rows.every(row => +row.split(',').at(-1) === 5))
        break
      }
      case 'stack': {
        await click('.exposure:nth-of-type(8)')
        await click('#show-mask')
        for (const button of ['#save', '#mask-png']) {
          const { buffer } = await equalFile(() => save(button))
          assert.equal(buffer.toString('ascii', 1, 4), 'PNG')
        }
        break
      }
      case 'ink': {
        await click('#initial')
        await click('#travel')
        await click('#compare')
        const { buffer } = await equalFile(() => save('#svg'))
        assert.match(buffer.toString(), /<path stroke="[^"]+" d="M\d+ \d+L/)
        break
      }
      case 'attention': {
        await click('#features')
        await click('#pair')
        await at('#q0').fill('1.75')
        await click('#head-close')
        const snapshot = async () => {
          await click('#features')
          return save('#head-export')
        }
        const { buffer } = await equalFile(snapshot)
        const data = JSON.parse(buffer)
        assert.equal(data.query[4 * data.queryIndex], 1.75)
        break
      }
      case 'loom': {
        await click('#mirror')
        await click('#invert')
        const { buffer } = await equalFile(() => save('#csv'))
        assert.ok(buffer.toString().trim().split('\n').length > 5)
        break
      }
      case 'islet': {
        await click('#coast-cut')
        await at('#brush-size').fill('8')
        await click('#canvas')
        const { buffer } = await equalFile(() => save('#coast-glb'))
        assert.equal(buffer.toString('ascii', 0, 4), 'glTF')
        assert.equal(buffer.readUInt32LE(8), buffer.length)
        break
      }
      case 'coral':
      case 'bulb': {
        if (id === 'coral') {
          await click('#ca-julia')
          await click('#ca-p1')
          await click('#ca-in')
        } else {
          await click('#fb-p4')
          await click('#fb-t2')
        }
        const { buffer } = await equalFile(() => save('#fr-save'))
        const preset = JSON.parse(buffer)
        assert.equal(preset.schema, 'veyra.fractal.1')
        assert.equal(preset.scene, id)
        break
      }
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(await p.evaluate(() => window.stateFixture), { writes: 0, requests: 0 })
    console.log(id, 'state, controls and exports preserved')
  } catch (error) {
    await p.screenshot({ path: join(out, id + '-failed.png') }).catch(() => {})
    failures.push({ id, message: String(error).slice(0, 360), errors })
    console.log(id, 'FAILED', String(error).slice(0, 190))
  } finally {
    await ctx.close()
  }
}
try {
  for (const id of ids) await check(id)
} finally {
  await browser.close()
}
write(join(out, 'failures.json'), JSON.stringify(failures, null, 2))
if (failures.length) process.exitCode = 1
