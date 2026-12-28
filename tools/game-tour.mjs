// End-to-end play on the shipped page. No ?test, capture hooks, simulated
// frame stepping, application globals, or writes into the simulation.
import { chromium, webkit, firefox } from 'playwright-core'
import { mkdirSync, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { switchesAt, switchLanguages } from './lib/game-tour-language.mjs'
import { chess } from './lib/game-tour-chess.mjs'

import { maze } from './lib/game-tour-maze.mjs'
import { play } from './lib/game-tour-play.mjs'
import { rail } from './lib/game-tour-rail.mjs'
import { echo } from './lib/game-tour-echo.mjs'
import { runes } from './lib/game-tour-runes.mjs'
import { deep } from './lib/game-tour-deep.mjs'
import { silk } from './lib/game-tour-silk.mjs'
import { glass } from './lib/game-tour-glass.mjs'
import { frost } from './lib/game-tour-frost.mjs'
import { cards } from './lib/game-tour-cards.mjs'
import { radio } from './lib/game-tour-radio.mjs'
import { loop } from './lib/game-tour-loop.mjs'
import { sound } from './lib/game-tour-sound.mjs'
import { ink } from './lib/game-tour-ink.mjs'
import { bridge } from './lib/game-tour-bridge.mjs'
const games = {
  chess,
  maze,
  play,
  rail,
  echo,
  runes,
  deep,
  silk,
  glass,
  frost,
  cards,
  radio,
  loop,
  sound,
  ink,
  bridge,
}
const args = process.argv.slice(2)
const option = key => args.includes('--' + key)
const targets = args.filter(a => !a.startsWith('--'))
const names = targets.length ? targets : Object.keys(games)
const engine = option('webkit') ? webkit : option('firefox') ? firefox : chromium
const root = option('local')
  ? 'http://127.0.0.1:42179/'
  : option('http')
    ? 'http://127.0.0.1:42173/'
    : pathToFileURL(resolve('docs')).href + '/'
const folder = '.tmp/game-tour/' + engine.name()
const sizes = { desktop: [1400, 890], phone: [390, 844], small: [320, 568], landscape: [812, 375] }
const selected = Object.keys(sizes).filter(option)
const types = selected.length ? selected : ['desktop', 'phone', 'small']
const report = []
mkdirSync(folder, { recursive: true })
for (const id of names) assert.ok(games[id], 'Unknown tour "' + id + '"')
const browser = await engine.launch(
  engine === chromium && process.platform === 'darwin' && !option('cpu')
    ? { headless: true, channel: 'chromium', args: ['--use-angle=metal'] }
    : { headless: true },
)
async function run(id, type) {
  const [width, height] = sizes[type]
  const touch = type !== 'desktop'
  const ru = option('ru') || (!option('en') && touch)
  const tag = id + '-' + width + (ru ? '-ru' : '-en') + (option('keys') ? '-keys' : '')
  const page = await browser.newPage({
    viewport: { width, height },
    locale: ru ? 'ru-RU' : 'en-US',
    deviceScaleFactor: 1,
    hasTouch: touch,
    isMobile: touch && engine !== firefox,
  })
  page.setDefaultTimeout(7500)
  const errors = [],
    shots = []
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', e => errors.push(e.message))
  const el = sel => page.locator(sel)
  const tap = sel => (touch ? el(sel).tap() : el(sel).click())
  const at = (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  const choose = (sel, value) => el(sel).selectOption(String(value))
  const text = sel => el(sel).innerText()
  const match = async (sel, re) => assert.match(await text(sel), re, sel)
  const wait = (sel, re) =>
    page.waitForFunction(
      ([selector, pattern]) => {
        const node = document.querySelector(selector)
        return node && new RegExp(pattern).test(node.textContent)
      },
      [sel, re.source],
    )
  async function shot(label) {
    if (option('switch') && id === 'play' && label === 'opening') {
      const canvas = await el('canvas').first().elementHandle()
      for (const locale of ru ? ['en', 'ru'] : ['ru', 'en']) {
        await tap('#language')
        assert.equal(await el('html').getAttribute('lang'), locale)
        assert(await canvas.evaluate(c => c.isConnected))
      }
      await canvas.dispose()
    }
    if (option('switch') && switchesAt(id, label))
      await switchLanguages({ page, id, el, tap, ru, layout }, label, async () => {
        const path = folder + '/' + tag + '-' + label + '-alternate.png'
        await page.screenshot({ path })
        shots.push(path)
      })
    const path = folder + '/' + tag + '-' + label + '.png'
    await page.screenshot({ path })
    shots.push(path)
  }
  async function layout(selectors = []) {
    const issues = await page.evaluate(
      selectors => {
        const problems = []
        for (const selector of selectors) {
          for (const node of document.querySelectorAll(selector)) {
            const r = node.getBoundingClientRect()
            if (!r.width || !r.height) continue
            if (r.x < -1 || r.y < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
              problems.push([selector, 'outside viewport', r.toJSON()])
            if (
              node.scrollWidth > node.clientWidth + 1 ||
              node.scrollHeight > node.clientHeight + 1
            )
              problems.push([
                selector,
                'overflow',
                node.scrollWidth,
                node.clientWidth,
                node.scrollHeight,
                node.clientHeight,
              ])
          }
        }
        return problems
      },
      ['header', '#tools', ...selectors],
    )
    assert.deepEqual(issues, [])
  }
  const route =
    root + (id === 'play' ? 'play/' : 'd/' + id + '/') + 'index.html?lang=' + (ru ? 'ru' : 'en')
  let result
  try {
    await page.goto(route, { waitUntil: 'load' })
    if (id !== 'play') await el('body[data-ready="true"]').waitFor()
    else await el('#loading').waitFor({ state: 'hidden' })
    await page.evaluate(() => document.fonts.ready)
    await shot('opening')
    if (!option('opening'))
      result = await games[id]({
        page,
        id,
        type,
        touch,
        width,
        height,
        ru,
        el,
        tap,
        at,
        choose,
        text,
        match,
        wait,
        shot,
        layout,
        explore: option('explore'),
        keyboard: option('keys'),
        trials: option('trials'),
        evidence: (name, bytes) => write(folder + '/' + tag + '-' + name, bytes),
        engine: engine.name(),
      })
    assert.deepEqual(errors, [])
    console.log(tag, JSON.stringify(result ?? { loaded: true }))
  } catch (error) {
    errors.push(String(error))
    await shot('error').catch(() => {})
    console.error(
      tag,
      errors.map(e => e.slice(0, 600)),
      error.stack?.split('\n').slice(-4).join('\n'),
    )
  } finally {
    await page.close()
    report.push({
      id,
      type,
      width,
      height,
      ru,
      touch,
      engine: engine.name(),
      result,
      errors,
      shots,
    })
    write(folder + '/' + tag + '.json', JSON.stringify(report.at(-1), null, 2))
  }
}
try {
  for (const id of names) for (const type of types) await run(id, type)
  assert.ok(report.length && report.every(test => !test.errors.length), 'A game tour failed')
} finally {
  await browser.close()
}
