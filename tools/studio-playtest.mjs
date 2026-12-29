import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { Stage } from '../packages/engine/runtime.mjs'
import { Game } from '../packages/engine/play/index.mjs'
import { load } from '../src/index.mjs'
import assert from 'node:assert/strict'

const args = process.argv.slice(2)
const root = args.find(s => s.startsWith('http')) ?? 'http://127.0.0.1:42173/'
assert.equal(new URL(root).hostname, '127.0.0.1')
const visual = args.includes('--visual')
const phase = args.includes('--after') ? 'after' : 'before'
const out = visual ? '.tmp/visual-review/games/' + phase + '/timing' : '.tmp/jury-studio/timing'
mkdirSync(out, { recursive: true })
const engine = args.includes('--webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const matrix = { 1440: 900, 320: 568, 390: 844, 568: 320, 844: 390, 1120: 732 }
const all = ['orchard', 'midnight', 'crossing', 'tidepost', 'prism', 'sparks']
const widths = args.filter(x => Object.hasOwn(matrix, x)).map(Number)
const chosen = all.filter(id => args.includes(id))
const problems = []
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')

function runTest(bytes) {
  const vm = load(bytes.toString('utf8'), { tests: true, fuel: 100000000 })
  return vm.call(vm.manifest.tests.at(-1).name)
}

async function run(id, width) {
  const height = matrix[width],
    mobile = width <= 900,
    stage = all.indexOf(id) < 3
  const routeMode = (visual ? args.includes('--legacy') : mobile) ? 'legacy' : 'direct'
  const tag = engine.name() + '-' + id + '-' + width + (visual ? '-' + routeMode : '')
  const start =
    'studio/' + (stage ? 'index' : 'play') + '.html#' + id + (routeMode === 'legacy' ? '/zz' : '')
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
    permissions: [],
    locale: routeMode === 'legacy' ? 'de-DE' : 'en-US',
  })
  const result = { id, width, height, engine: engine.name(), checks: [], errors: [] }
  const bad = message => result.errors.push(String(message).slice(0, 440))
  page.on('pageerror', bad)
  page.on('console', message => {
    if (message.type() === 'error') bad(message.text())
  })
  await page.context().route(/^https?:/, request => {
    if (request.request().url().startsWith(root)) return request.continue()
    bad('Unexpected external request')
    return request.abort()
  })
  page.setDefaultTimeout(7500)
  const el = sel => page.locator(sel)
  const text = sel => el(sel).innerText()
  const shot = label => page.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
  const press = async sel => {
    if (mobile) await el(sel).tap()
    else await el(sel).click()
  }
  async function ready() {
    await page.waitForFunction(
      () =>
        document.querySelector('#ptWorking[role=alert]:not([hidden])') ||
        (document.querySelector('#ptGrid button[aria-pressed=true]') &&
          document.querySelector('#ptTime')?.textContent &&
          !document.getElementById('ptContent').inert),
      null,
      { timeout: 19500 },
    )
    const error = await el('#ptWorking[role=alert]:visible').count()
    assert(!error, await el('#ptMessage').textContent())
    await page.waitForTimeout(140)
  }
  async function measure() {
    const layout = await page.evaluate(() => {
      const keys = [
        '#timingStudy',
        '.ptControls',
        '#ptGrid',
        '#ptDetail',
        '#ptFilms',
        '.ptActions',
        '#timingStudy button',
        '#timingStudy select',
      ]
      const errors = []
      for (const node of document.querySelectorAll(keys.join(','))) {
        const r = node.getBoundingClientRect()
        if (!r.width || !r.height) continue
        if (r.left < -1 || r.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 2)
          errors.push([
            node.id || node.className || node.innerText.slice(0, 20),
            node.clientWidth,
            node.scrollWidth,
            r.x,
            r.right,
          ])
      }
      const buttons = [...document.querySelectorAll('#ptGrid button')]
      return {
        errors,
        width: innerWidth,
        grid: buttons.length,
        active: buttons.filter(b => !b.disabled).length,
        size: Math.min(...buttons.map(b => b.getBoundingClientRect().width)),
        shots: [...document.querySelectorAll('.ptImages canvas')].map(c => [c.width, c.height]),
      }
    })
    result.layout = layout
    assert.deepEqual(layout.errors, [])
    assert.equal(layout.grid, 49)
    assert.equal(layout.shots.length, 2)
    assert(layout.shots.every(([w, h]) => w > 100 && h > 40))
    assert(layout.size >= 27)
    if (args.includes('--audit')) {
      await page.evaluate(axe)
      const failures = await page.evaluate(async () =>
        (
          await axe.run(document.querySelector('#timingStudy'), {
            runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          })
        ).violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => n.target)]),
      )
      assert.deepEqual(failures, [])
    }
  }
  async function grab(sel) {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 17500 }),
      press(sel),
    ])
    const bytes = read(await download.path())
    const file = download.suggestedFilename()
    assert.match(file, /^timing-(?:goal|result|replay)\.(?:json|vey)$/)
    write(out + '/' + tag + '-' + file, bytes)
    await ready()
    return bytes
  }
  try {
    await page.goto(root + start)
    await el('#timing').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(230)
    const source = () => el('#editor').inputValue()
    const before = await source()
    const time = await el('#seek').inputValue()
    await shot('entry')
    await press('#timing')
    await ready()
    await shot('grid')
    if (mobile) {
      await press('#ptTable')
      await shot('matrix')
      await press('#ptShowFrames')
    } else await el('#ptDetail').scrollIntoViewIfNeeded()
    await shot('preview')
    await press('#ptLarge')
    await page.waitForTimeout(140)
    await shot('large')
    await press('#ptLarge')
    if (visual) {
      await press('#ptAbout summary')
      await el('#ptAbout p').last().scrollIntoViewIfNeeded()
      await shot('guide')
    }
    await measure()
    result.outcome = await text('#ptConsequence')
    result.summary = await text('#ptSummary')
    result.controls = await el('#ptAction option').allTextContents()
    result.checks.push('matrix')
    if (args.includes('--quick')) return
    const selected = () => el('#ptGrid button[aria-pressed=true]').getAttribute('data-result')
    if (id === 'orchard') {
      assert.equal(await el('#ptAction').inputValue(), 'jump')
      assert.equal(await selected(), 'open')
      assert.equal(await el('#ptGrid [data-result=won]').count(), 35)
      await press('#ptFirst')
      await page.waitForFunction(() => document.getElementById('ptSeek').value === '45')
    }
    await press('#ptBegin')
    await page.waitForTimeout(160)
    const initial = Number(await el('#ptSeek').inputValue())
    await press('#ptWatch')
    await page.waitForFunction(t => Number(document.getElementById('ptSeek').value) > t, initial)
    if ((await el('#ptWatch').getAttribute('aria-pressed')) === 'true') await press('#ptWatch')
    result.checks.push('playback')
    if (id === 'orchard') {
      const active = el('#ptGrid [aria-pressed=true]')
      await active.press('ArrowRight')
      await ready()
      assert.equal(await selected(), 'won')
      await el('#ptGrid [aria-pressed=true]').press('ArrowLeft')
      await ready()
      assert.equal(await selected(), 'open')
      result.checks.push('keyboard')
    }
    const variant = await selected()
    const replay = JSON.parse(await grab('#ptReplay'))
    const restored = stage ? Stage.fromReplay(replay) : Game.fromReplay(replay)
    assert.equal(restored.state.won, variant === 'won')
    assert.equal(!!restored.state.lost, variant === 'lost')
    result.replayedTick = restored.state.tick
    restored.dispose()
    runTest(await grab('#ptTest'))
    const goal = await grab('#ptGoal')
    if (variant === 'won') runTest(goal)
    else assert.throws(() => runTest(goal))
    result.checks.push('three exports')
    await press('#ptGrid [data-original]')
    await ready()
    assert.equal(await selected(), 'won')
    const filename = await grab('#ptGoal')
    runTest(filename)
    await el('#ptSpacing').selectOption('1')
    await ready()
    await press('#ptSearch')
    await ready()
    result.checks.push('another spacing')
    await press('#ptClose')
    await el('#timingStudy').waitFor({ state: 'detached' })
    assert.equal(await source(), before)
    assert.equal(await el('#seek').inputValue(), time)
    result.checks.push('source and tick preserved')
    if (id === 'tidepost') {
      await press('#timing')
      await press('#ptCancel')
      await el('#ptWorking[role=alert]').waitFor()
      assert.equal(await el('#ptContent').isVisible(), false)
      await press('#ptCancel')
      await ready()
      await press('#ptClose')
      result.checks.push('cancel and retry')
    }
  } catch (error) {
    bad(error.message)
    await shot('issue').catch(() => {})
  } finally {
    write(out + '/' + tag + '.json', JSON.stringify(result, null, 2))
    if (result.errors.length) problems.push([tag, result.errors])
    console.log(tag, result.checks, result.errors)
    await page.close()
  }
}
try {
  for (const id of chosen.length ? chosen : all)
    for (const width of widths.length ? widths : [320, 1440]) await run(id, width)
} finally {
  await browser.close()
}
if (problems.length) process.exitCode = 1
