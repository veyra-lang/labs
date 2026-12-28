// Separate from the visitor tours. Here the page exposes its documented
// test handle. Observe two phases of each real click in the same event
// loop turn, so a running game can advance neither between samples nor
// at the hands of the test. No calls into the simulated world are needed.
import assert from 'node:assert/strict'
import { chromium, webkit, firefox } from 'playwright-core'
import { mkdirSync, writeFileSync as write } from 'node:fs'
import { labels } from './lib/game-tour-language.mjs'

const args = process.argv.slice(2)
const root = args.includes('--local') ? 'http://127.0.0.1:42179/' : 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : args.includes('--firefox') ? firefox : chromium
const out = '.tmp/game-language/' + engine.name()
mkdirSync(out, { recursive: true })
const list = [
  'chess',
  'maze',
  'rail',
  'runes',
  'deep',
  'bridge',
  'echo',
  'glass',
  'silk',
  'frost',
  'radio',
  'cards',
  'islands',
]
const requested = list.filter(id => args.includes(id))
const selected = [320, 390, 1440].filter(n => args.includes(String(n)))
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const failures = []

function observe() {
  const vm = window.sample.app.vm
  const fields = vm.manifest.globals.map(g => g.name)
  const arrays = vm.manifest.arrays
  const size = arrays.reduce((n, a) => Math.max(n, a.offset + a.bytes), 0)
  const changes = []
  const capture = () => fields.map(k => vm.exports[k].value)
  const language = event => event.target.closest('#lang')
  const state = () => new Uint8Array(vm.exports.memory.buffer, 0, size)
  let before
  window.addEventListener(
    'click',
    event => {
      if (language(event)) before = { values: capture(), data: state().slice() }
    },
    true,
  )
  window.addEventListener('click', event => {
    if (!language(event)) return
    const values = capture(),
      contents = state()
    const changed = fields.filter((_, i) => !Object.is(values[i], before.values[i]))
    let first = -1
    for (let i = 0; i < contents.length; i++)
      if (contents[i] !== before.data[i]) {
        first = i
        break
      }
    const lane =
      first < 0
        ? null
        : arrays.find(a => first >= a.offset && first < a.offset + a.bytes)?.name || 'byte ' + first
    changes.push({
      active: window.sample.app.vm === vm,
      fields: values.length,
      bytes: size,
      changed,
      lane,
    })
    before = null
  })
  return changes
}
async function run(id, width) {
  const mobile = width < 1000
  const height = width === 320 ? 568 : width === 390 ? 844 : 900
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile && engine !== firefox,
    locale: 'ru-RU',
  })
  page.setDefaultTimeout(7500)
  const tag = width + '-' + id
  const el = s => page.locator(s)
  const click = s => (mobile ? el(s).tap() : el(s).click())
  const at = (x, y) => (mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(root)) errors.push('external request')
  })
  try {
    await page.goto(root + 'd/' + id + '/index.html?lang=ru&test')
    await el('body[data-ready=true]').waitFor()
    const changes = await page.evaluateHandle(observe)
    let target = '#lang'
    const switchNow = async label => {
      await click(target)
      assert.equal(await el('html').getAttribute('lang'), 'en')
      assert.deepEqual(await labels(page), [], id + ' ' + label + ' untranslated labels')
      if (target === '#islandLang') {
        assert(await el('#journal').evaluate(n => n.scrollWidth <= n.clientWidth))
        assert(await el('#paper').evaluate(n => n.scrollWidth <= n.clientWidth))
      }
      await page.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
      await click(target)
      assert.equal(await el('html').getAttribute('lang'), 'ru')
    }
    switch (id) {
      case 'chess':
        await click('#sq-a1')
        await click('#sq-a5')
        await switchNow('blocked')
        assert.match(await el('#guidance').innerText(), /a2/)
        await click('#hint')
        await el('#guidance').filter({ hasText: /→/ }).waitFor()
        await switchNow('hint')
        assert.match(await el('#guidance').innerText(), /→/)
        await click('#restart')
        await click('#sq-e2')
        await click('#sq-e4')
        await el('#score').filter({ hasText: /e4/ }).waitFor()
        break
      case 'maze':
        await click('#chalk')
        await click('#guide')
        for (let i = 0; i < 120 && (await el('#tally').innerText()).startsWith('0'); i++) {
          await click('#moveCluster .suggested:enabled')
          await el('#floorPlan:enabled').waitFor()
        }
        assert.match(await el('#tally').innerText(), /^1/)
        break
      case 'rail':
        await el('#shift').selectOption('1')
        await click('#routeA')
        await click('#dispatch')
        await click('#brake')
        break
      case 'runes': {
        await click('#dots')
        const r = await el('#strokeArea').boundingBox()
        for (const [x, y] of [
          [0.28, 0.6],
          [0.49, 0.28],
          [0.72, 0.6],
        ])
          await at(r.x + r.width * x, r.y + r.height * y)
        break
      }
      case 'deep':
        await click('#lamp')
        await click('#strobe')
        break
      case 'bridge':
        await click('#guide')
        await click('#runBridge')
        break
      case 'echo':
        await click('#plate0')
        break
      case 'glass':
        await click('#tile-C3')
        await click('#tile-F3')
        await click('#advance')
        await click('#tile-B2')
        break
      case 'silk':
        await click('#swing')
        break
      case 'frost':
        await click('#post-0')
        await click('#build2')
        await click('#wave')
        break
      case 'radio':
        await click('#peak-0')
        break
      case 'cards':
        await click('#challenges')
        await el('#trialNumber').fill('137')
        await click('#dealTrial')
        const card = el('.tableHit[id^=hand-][aria-disabled=false]').first()
        if (mobile) await card.tap()
        else await card.click()
        break
      case 'islands':
        await el('#key').fill('581')
        await switchNow('seed')
        assert.equal(await el('#key').inputValue(), '581')
        if (mobile) {
          await click('#creative')
          target = '#islandLang'
          await click('#book')
          await switchNow('pack')
          await click('#exitBook')
          await click('#map')
          await switchNow('map')
          await click('#exitBook')
          await click('#stow')
          const exported = async () => {
            const [file] = await Promise.all([page.waitForEvent('download'), click('#export')])
            const stream = await file.createReadStream()
            const chunks = []
            for await (const c of stream) chunks.push(c)
            return Buffer.concat(chunks)
          }
          const before = await exported()
          await switchNow('camp')
          assert.deepEqual(await exported(), before)
          await click('#leave')
        }
        await click('#windRoad')
        await click('#next-part')
        await click('#wind-menu')
        target = '#roadLang'
        break
    }
    await switchNow('active')
    if (id === 'runes') assert(await el('#seal').isEnabled())
    if (id === 'chess') assert.match(await el('#score').innerText(), /e4/)
    const rows = await changes.jsonValue()
    assert(rows.length >= 2)
    for (const row of rows) {
      assert(row.active)
      assert.deepEqual(row.changed, [])
      assert.equal(row.lane, null)
    }
    assert.deepEqual(errors, [])
    write(out + '/' + tag + '.json', JSON.stringify(rows, null, 2))
    console.log(
      tag,
      rows.length + ' changes',
      rows[0].fields + ' globals',
      rows[0].bytes + ' bytes',
    )
  } catch (error) {
    failures.push([tag, error.message.slice(0, 390), errors])
    await page.screenshot({ path: out + '/' + tag + '-error.png' }).catch(() => {})
  } finally {
    await page.close()
  }
}
try {
  for (const width of selected.length ? selected : [320, 1440])
    for (const id of requested.length ? requested : list) await run(id, width)
} finally {
  await browser.close()
}
if (failures.length) {
  console.error(JSON.stringify(failures, null, 2))
  process.exitCode = 1
}
