// Public controls only. Use real presses and a fresh browser context. Never
// read or write the system clipboard or send a flight to an external site.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { strict as assert } from 'node:assert'
import { load } from '../src/index.mjs'

const args = process.argv.slice(2)
const root = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
assert.match(root, /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/$/)
const out = '.tmp/pilot-check'
mkdirSync(out, { recursive: true })
const source = read('examples/pilot.vey', 'utf8')
const vm = load(source)
const bug = []
const widths = args.filter(t => /^\d+$/.test(t)).map(Number)
const short = args.includes('--short')
const only = args.includes('--duel')
const log = (n, v) => write(out + '/' + n, JSON.stringify(v, null, 2))
const work = async (browser, width) => {
  const height =
    width === 320 ? 568 : width === 568 ? 320 : width === 390 ? 844 : width === 768 ? 1024 : 900
  const mobile = width <= 810
  const webkit = browser.browserType().name() === 'webkit'
  const tag = browser.browserType().name() + '-' + width
  const ctx = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    acceptDownloads: true,
    reducedMotion: width === 320 ? 'reduce' : 'no-preference',
  })
  ctx.setDefaultTimeout(7500)
  const external = []
  await ctx.route('**/*', route => {
    const url = route.request().url()
    if (url.startsWith(root) || url.startsWith('data:') || url.startsWith('blob:'))
      return route.continue()
    external.push(new URL(url).hostname)
    return route.abort()
  })
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async text => {
          window.copiedPilot = text
        },
      },
    })
  })
  ctx.on('page', p => p.on('pageerror', err => bug.push([tag, err.message])))
  if (args.includes('--audit'))
    await ctx.addInitScript({ path: 'node_modules/axe-core/axe.min.js' })
  const page = await ctx.newPage()
  const $ = id => page.locator('#' + id)
  const hit = id => (mobile ? $(id).tap() : $(id).click())
  const content = id => $(id).innerText()
  const snapshot = async label => {
    if (
      args.includes('--audit') &&
      ['home', 'ready', 'result', 'code-top', 'duel'].includes(label)
    ) {
      if (!(await page.evaluate(() => typeof axe !== 'undefined')))
        await page.addScriptTag({ content: read('node_modules/axe-core/axe.min.js', 'utf8') })
      const violations = await page.evaluate(async () => {
        const report = await window.axe.run(document.querySelector('#teach'), {
          runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        })
        return report.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])
      })
      log(tag + '-' + label + '-audit.json', violations)
      if (violations.length) bug.push([tag, label, violations])
    }
    await page.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
  }
  const phase = async name =>
    page.locator('#pilot[data-phase=' + name + ']').waitFor({ timeout: 18000 })
  const paused = value => page.locator('#pilot[data-paused="' + value + '"]').waitFor()
  const next = () => page.waitForTimeout(140)
  const controls = async (label, ids) => {
    const bounds = await page.evaluate(keys => {
      const entries = keys.map(key => {
        const item = document.getElementById(key)
        const b = item.getBoundingClientRect()
        const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2)
        const visible =
          item.contains(hit) &&
          b.left >= -1 &&
          b.right <= innerWidth + 1 &&
          b.top >= -1 &&
          b.bottom <= innerHeight + 1
        return {
          key,
          visible,
          y: Math.round(b.top),
          w: Math.round(b.width),
          h: Math.round(b.height),
        }
      })
      return {
        width: document.documentElement.scrollWidth,
        height: innerHeight,
        y: scrollY,
        entries,
      }
    }, ids)
    log(tag + '-' + label + '.json', bounds)
    assert.equal(bounds.width, width, tag + ' horizontal overflow at ' + label)
    assert.deepEqual(
      bounds.entries.filter(r => !r.visible),
      [],
      tag + ' clipped controls at ' + label + ' ' + JSON.stringify(bounds),
    )
  }
  const actionIds = ['open-pilot', 'pilot-explain', 'share-pilot', 'trace-pilot']
  const checked = async (entry, label) => {
    const path = await $('open-pilot').getAttribute('href')
    const trace = await $('trace-pilot').getAttribute('href')
    assert.equal(trace, path.replace('#pilot/', '#pilot/trace/'))
    const prefix = 'lab/index.html#pilot/' + (entry === 'duel' ? 'duel/' : '')
    assert.ok(path.startsWith(prefix), path)
    const words = path.slice(prefix.length).split('/').map(Number)
    assert.ok(words.every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1073741823))
    assert.equal(words.length, 4 + (entry === 'duel' ? 6 : 0) + words[3] * 6)
    const score = vm.call(entry, ...words)
    const read = id => vm.exports[id].value
    const other = entry === 'duel' ? read('pilotScore') : read('replayScore')
    assert.equal(await content('score-lead'), score + ' / 6')
    assert.equal(await content('score-repeat'), other + ' / 6')
    const position = entry === 'duel' ? 'gate.repeatMove' : 'gate.trained'
    const hits = await $('gates-lead')
      .locator('span')
      .evaluateAll(nodes => nodes.map(el => Number(el.dataset.pass)))
    assert.deepEqual(hits, [...vm.arrays[position]])
    await hit('share-pilot')
    await page.waitForFunction(
      () => document.getElementById('share-pilot').textContent === 'Copied',
    )
    const copy = await page.evaluate(() => window.copiedPilot)
    assert.equal(copy, new URL(path, root).href)
    assert.equal(await page.locator('#ask-pilot').count(), 0)
    assert.equal(await page.getByText('Copy AI task', { exact: true }).count(), 0)
    log(tag + '-' + label + '-flight.json', { entry, words, score, other, hits })
    return { entry, path, trace, words, score, other }
  }
  const playground = async checkpoint => {
    for (const tracing of [false, true]) {
      const [lab] = await Promise.all([
        ctx.waitForEvent('page'),
        hit(tracing ? 'trace-pilot' : 'open-pilot'),
      ])
      await lab.waitForURL(root + (tracing ? checkpoint.trace : checkpoint.path))
      await lab.waitForFunction(() => document.getElementById('entry')?.value !== '')
      assert.equal(await lab.evaluate(() => opener === null), true)
      assert.equal(await lab.inputValue('#args'), checkpoint.words.join(' '))
      assert.equal(await lab.inputValue('#entry'), checkpoint.entry)
      if (tracing) {
        await lab.locator('#recording #network').waitFor()
        assert.match(
          await lab.textContent('#status'),
          new RegExp('result ' + checkpoint.score + '(?:\\.0*)?$'),
        )
      } else {
        await lab.locator('#execute').click()
        await lab.waitForFunction(() => !document.getElementById('execute').disabled)
        assert.match(
          await lab.textContent('#status'),
          new RegExp('(?:^|\\s)' + checkpoint.score + '(?:\\.0*)?$'),
        )
        assert.ok((await lab.locator('#declared-views canvas,#declared-views svg').count()) > 0)
      }
      await lab.screenshot({
        path: out + '/' + tag + '-' + checkpoint.entry + (tracing ? '-trace' : '-run') + '.png',
      })
      await lab.close()
      await page.bringToFront()
      assert.equal(await $('open-pilot').getAttribute('href'), checkpoint.path)
    }
  }
  let cdp
  const input = async (first = false, release = false) => {
    if (!mobile) {
      if (first) await $('pilot-view').focus()
      if (release) await page.keyboard.up('Space')
      else await page.keyboard.down('Space')
    } else if (!webkit) {
      cdp ??= await ctx.newCDPSession(page)
      const b = await $('pilot-view').boundingBox()
      await cdp.send('Input.dispatchTouchEvent', {
        type: release ? 'touchEnd' : 'touchStart',
        touchPoints: release ? [] : [{ x: b.x + b.width * 0.64, y: b.y + b.height * 0.56 }],
      })
    } else if (!release) await hit('pilot-view')
  }
  const win = async () => {
    // Course one, wind two. The four press windows also form a test in
    // pilot.vey. Drive the UI using only the public progress indicator.
    // Browser input and refresh clocks are independent. If the machine was
    // busy, replay the whole race rather than changing the observed result.
    for (let round = 0; round < 3; round++) {
      await hit('pilot-race')
      await page.locator('#pilot[data-wait=true]').waitFor()
      await input(true)
      for (const [i, t] of [14, 63, 77, 119, 126, 154, 175].entries()) {
        await page.waitForFunction(step => document.getElementById('flight-bar').value >= step, t)
        await input(false, i % 2 === 0)
      }
      await phase('result')
      await page.waitForTimeout(540)
      await snapshot('race-' + round)
      if (
        (await content('score-lead')) === '6 / 6' &&
        (await content('pilot-title')) === 'You win'
      ) {
        const result = await checked('duel', 'victory')
        assert.equal(result.score, 6)
        assert.equal(result.other, 5)
        await snapshot('victory')
        await hit('pilot-replay')
        await phase('trial')
        await phase('result')
        assert.equal(await content('pilot-title'), 'You win')
        assert.equal(await $('open-pilot').getAttribute('href'), result.path)
        console.log(tag, 'four real presses won and replayed the race at 6 against 5')
        return
      }
    }
    throw Error('Timed flight did not match in three real-time attempts')
  }
  const ride = async (duel = false) => {
    if (duel) {
      await hit('pilot-race')
      await page.locator('#pilot[data-wait=true]').waitFor()
      await hit('pilot-pause')
      await phase('result')
      await hit('pilot-race')
      await page.locator('#pilot[data-wait=true]').waitFor()
      await snapshot('race-ready')
      await controls('race-ready', ['pilot-view', 'pilot-fly'])
      await input(true)
    } else {
      await hit('pilot-fly')
      await input(true)
    }
    await phase(duel ? 'trial' : 'flight')
    await page.waitForTimeout(460)
    await input(false, true)
    await page.waitForTimeout(210)
    await input()
    await page.waitForTimeout(270)
    await input(false, true)
    await snapshot(duel ? 'racing' : 'manual')
    await hit('pilot-pause')
    await paused(true)
    const position = await content('pilot-feedback')
    const before = await $('pilot-view').evaluate(node => node.toDataURL())
    await page.waitForTimeout(320)
    assert.equal(await content('pilot-feedback'), position)
    assert.equal(await $('pilot-view').evaluate(node => node.toDataURL()), before)
    await hit('pilot-pause')
    await paused(false)
    for (let i = 0; i < 9; i++) {
      if (webkit && mobile) {
        await hit('pilot-view')
        await hit('pilot-view')
      } else {
        await input()
        await page.waitForTimeout(210)
        await input(false, true)
      }
      await page.waitForTimeout(245)
    }
    await phase(duel ? 'result' : 'recorded')
    await page.waitForTimeout(600)
  }
  try {
    await page.goto(root)
    await page.evaluate(() => document.fonts.ready)
    await snapshot('home')
    const initial = await content('blocks')
    await $('wind').focus()
    await page.keyboard.press('Enter')
    const edited = await content('blocks')
    assert.notEqual(edited, initial)
    await hit('launch-pilot')
    await phase('ready')
    await next()
    await snapshot('ready')
    await controls('ready', ['pilot-fly', 'pilot-show', 'close-pilot', ...actionIds])
    assert.ok(page.url().endsWith('#teach'))
    await hit('pilot-explain')
    await $('pilot-code').waitFor()
    await snapshot('code-top')
    await $('pilot-rate').focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('p')
    assert.equal(await $('pilot-rate').inputValue(), '35')
    await page.keyboard.press('ArrowDown')
    assert.equal(await $('pilot-rate').inputValue(), '34')
    await snapshot('code')
    await page.keyboard.press('Escape')
    await $('pilot-code').waitFor({ state: 'hidden' })
    await phase('ready')
    await paused(false)
    if (!mobile) await $('pilot-show').press('Space')
    else await hit('pilot-show')
    await phase('flight')
    assert.equal(await $('pilot').getAttribute('data-lesson'), 'sample')
    await page.waitForTimeout(1400)
    await snapshot('example')
    await phase('training')
    await snapshot('training')
    await phase('trial')
    await page.waitForTimeout(1700)
    await snapshot('test')
    await phase('result')
    await page.waitForTimeout(600)
    await snapshot('result')
    await controls('result', [
      'pilot-fly',
      'pilot-next',
      'pilot-race',
      'pilot-replay',
      ...actionIds,
    ])
    const sample = await checked('main', 'lesson')
    assert.deepEqual(sample.words, [1, 1, 35, 0])
    assert.deepEqual([sample.score, sample.other], [6, 2])
    if (args.includes('--win')) {
      assert.ok(
        !webkit || !mobile,
        'Use keyboard or Chromium long-touch events for the four-press route.',
      )
      await hit('pilot-next')
      await phase('trial')
      await phase('result')
      await win()
    } else if (!short) {
      await ride(true)
      await snapshot('duel')
      assert.equal(await $('error-graph').isVisible(), false)
      const challenge = await checked('duel', 'duel')
      assert.equal(challenge.other, 6)
      assert.ok(challenge.words.slice(4).some(n => n > 0))
      await controls('duel', [
        'pilot-fly',
        'pilot-next',
        'pilot-race',
        'pilot-replay',
        ...actionIds,
      ])
      if (!only) {
        await playground(challenge)
        await hit('pilot-replay')
        await phase('trial')
        await phase('result')
        assert.equal(await $('open-pilot').getAttribute('href'), challenge.path)
        await hit('pilot-next')
        await phase('trial')
        await phase('result')
        assert.deepEqual((await checked('main', 'new-wind')).words, [1, 2, 35, 0])
        assert.equal(await content('score-lead'), '5 / 6')
        await hit('pilot-explain')
        await hit('pilot-off')
        await hit('pilot-apply')
        await phase('training')
        await phase('result')
        assert.equal((await checked('main', 'cold')).words[2], 0)
        const [old, now] = (await content('metric-value')).split(' to ')
        assert.equal(old, now)
        await hit('pilot-explain')
        await hit('pilot-default')
        await hit('pilot-apply')
        await phase('training')
        await phase('result')
        await ride(false)
        await snapshot('recorded')
        await hit('pilot-train')
        await phase('training')
        await phase('result')
        await page.waitForTimeout(600)
        const personal = await checked('main', 'personal')
        assert.equal(personal.words[3], 1)
        assert.ok(personal.words.slice(4).some(n => n !== 0))
        await snapshot('personal')
        await playground(personal)
      }
    }
    await hit('close-pilot')
    assert.equal(await content('blocks'), edited)
    await hit('land-undo')
    assert.equal(await content('blocks'), initial)
    await page.goto(root + '#teach')
    await $('pilot').waitFor()
    await hit('close-pilot')
    assert.ok(await $('home-intro').isVisible())
    if (width === 1440) {
      // A malformed recording cannot override the default lesson. The old
      // mill remains an independent, simpler exercise in the playground.
      await page.goto(root + 'lab/index.html#pilot/duel/1/1/35/2/0')
      await page.waitForFunction(() => document.getElementById('entry')?.value === 'main')
      assert.equal(await $('args').inputValue(), '1 1 35 0')
      await page.goto(root + 'lab/index.html#mill/20/4/6')
      await page.waitForFunction(() => document.getElementById('args')?.value === '20 4 6')
      await hit('execute')
      await page.waitForFunction(() => !document.getElementById('execute').disabled)
      assert.match(await content('status'), /16(?:\.0*)?$/)
    }
    assert.deepEqual(external, [])
    console.log(
      tag,
      'island retained, sample and ' +
        (args.includes('--win')
          ? 'four-press victory'
          : short
            ? 'controls'
            : only
              ? 'personal challenge'
              : 'training, challenge, copy and trace') +
        ' checked',
    )
  } catch (err) {
    await snapshot('issue').catch(() => {})
    console.error(
      tag,
      err.message.slice(0, 600),
      bug,
      external,
      await page
        .locator('#pilot-title,#pilot-feedback,#pilot-goal')
        .allTextContents()
        .catch(() => []),
    )
    for (const lab of ctx.pages().filter(p => p !== page)) {
      console.error(
        'Lab',
        lab.url().slice(0, 190),
        await lab
          .locator('#status')
          .textContent()
          .catch(() => []),
      )
      await lab.screenshot({ path: out + '/' + tag + '-issue-lab.png' }).catch(() => {})
    }
    throw err
  } finally {
    await ctx.close()
  }
}
for (const type of [chromium, webkit]) {
  if (args.some(s => s === '--chromium' || s === '--webkit') && !args.includes('--' + type.name()))
    continue
  const browser = await type.launch({ headless: true })
  try {
    for (const width of widths.length ? widths : [1440, 390, 320, 568]) await work(browser, width)
  } finally {
    await browser.close()
  }
}
assert.deepEqual(bug, [])
