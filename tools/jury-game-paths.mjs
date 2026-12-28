// Adapt the same public journeys programmers run with tools/game-tour.mjs
// to the release audit. The browser has ordinary user controls and no test API.
import assert from 'node:assert/strict'
import { switchLanguages } from './lib/game-tour-language.mjs'
import { play } from './lib/game-tour-play.mjs'
import { rail } from './lib/game-tour-rail.mjs'
import { echo } from './lib/game-tour-echo.mjs'
import { runes } from './lib/game-tour-runes.mjs'
import { chess } from './lib/game-tour-chess.mjs'
import { maze } from './lib/game-tour-maze.mjs'
import { cards } from './lib/game-tour-cards.mjs'
import { radio } from './lib/game-tour-radio.mjs'
import { deep } from './lib/game-tour-deep.mjs'
import { silk } from './lib/game-tour-silk.mjs'
import { glass } from './lib/game-tour-glass.mjs'
import { frost } from './lib/game-tour-frost.mjs'
import { bridge } from './lib/game-tour-bridge.mjs'

const journeys = {
  cards,
  radio,
  chess,
  glass,
  runes,
  echo,
  maze,
  bridge,
  deep,
  frost,
  rail,
  play,
  silk,
}
export const gamePaths = Object.fromEntries(Object.keys(journeys).map(id => [id, journey]))
gamePaths.islands = skyloam
async function journey(ui) {
  const { id, page, loc, mobile, proof, width, height, shot } = ui
  const touch = mobile
  const text = sel => loc(sel).innerText()
  const tap = async sel => {
    proof.gestures.push(['press', sel])
    if (touch) await loc(sel).tap()
    else await loc(sel).click()
  }
  const at = async (x, y) => {
    proof.gestures.push(['point', Math.round(x), Math.round(y)])
    if (touch) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
  }
  const layout = async (selectors = []) => {
    const clips = await page.evaluate(
      keys => {
        const errors = []
        for (const selector of keys) {
          for (const node of document.querySelectorAll(selector)) {
            const rect = node.getBoundingClientRect()
            if (!rect.width || !rect.height) continue
            if (
              rect.left < -1 ||
              rect.top < -1 ||
              rect.right > innerWidth + 1 ||
              rect.bottom > innerHeight + 1
            )
              errors.push([selector, rect.toJSON()])
            // Display fonts may paint one or two pixels below the line
            // box when ink is visible. A clipping box gets no such leeway.
            const style = getComputedStyle(node)
            if (
              node.scrollWidth > node.clientWidth + (style.overflowX === 'visible' ? 2 : 1) ||
              node.scrollHeight > node.clientHeight + (style.overflowY === 'visible' ? 2 : 1)
            )
              errors.push([
                selector,
                node.scrollWidth,
                node.clientWidth,
                node.scrollHeight,
                node.clientHeight,
              ])
          }
        }
        return errors
      },
      ['header', '#tools', ...selectors],
    )
    assert.deepEqual(clips, [])
  }
  if (id === 'play') await loc('#loading').waitFor({ state: 'hidden', timeout: 18000 })
  const snapshot = async name => {
    await shot(name)
    if (!process.argv.includes('--visual') || !process.argv.includes('--after')) return
    const checks = {
      'cards:seal-0': ['#codex button[aria-pressed=true] i', '.lawTop'],
      'glass:rosette': ['#saveGlass', '#closeGlass', '#newGlass'],
      'maze:map': ['#closeMap', '#resumeWalk', '#editFloor', '#planGuide summary'],
      'runes:awakened': ['#spellTitle', '#fieldNotes'],
      'runes:conduction': ['#spellTitle', '#fieldNotes'],
      'rail:platform': ['.flag:not([hidden])', '.station', '.lever'],
    }[id + ':' + name]
    if (!checks) return
    const overlaps = await page.evaluate(keys => {
      const boxes = [...document.querySelectorAll(keys.join(','))].filter(
        node => node.getBoundingClientRect().width > 0,
      )
      const failures = []
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i].getBoundingClientRect()
        if (a.x < -1 || a.right > innerWidth + 1 || a.top < -1 || a.bottom > innerHeight + 1)
          failures.push([boxes[i].id, 'outside screen'])
        for (const other of boxes.slice(i + 1)) {
          const b = other.getBoundingClientRect()
          if (
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          )
            failures.push([boxes[i].textContent, other.textContent])
        }
      }
      return failures
    }, checks)
    assert.deepEqual(overlaps, [], id + ' ' + name + ' overlap ' + JSON.stringify(overlaps))
  }
  proof.result = await journeys[id]({
    ...ui,
    engine: proof.engine,
    el: loc,
    touch,
    ru: ui.locale === 'ru',
    type: !mobile ? 'desktop' : width < 375 ? 'small' : width > height ? 'landscape' : 'phone',
    tap,
    at,
    text,
    shot: snapshot,
    layout,
    choose: (sel, value) => loc(sel).selectOption(String(value)),
    match: async (sel, re) => assert.match(await text(sel), re, sel),
    wait: (sel, re) => loc(sel).filter({ hasText: re }).waitFor({ timeout: 12500 }),
    explore: id === 'maze' && process.argv.includes('--explore'),
    keyboard: false,
  })
}

// These are the six cells visible in the wind road pictures, not stored
// controls. In flight, follow the text about the next visible pollen ring.
async function skyloam({ page, cdp, mobile, width, proof, loc, shot, click, pause, inspect }) {
  assert(!mobile || cdp, 'A sustained touch requires Chromium')
  assert([1440, 320].includes(width), 'Use 320 or 1440 for the measured wind board')
  const board = mobile
    ? [
        [160, 346],
        [83, 204],
        [80, 308],
        [160, 271],
        [200, 271],
        [202, 385],
      ]
    : [
        [720, 606],
        [540, 280],
        [520, 518],
        [720, 431],
        [817, 431],
        [830, 706],
      ]
  async function turn(index, count) {
    const [x, y] = board[index]
    for (let i = 0; i < count; i++) {
      proof.gestures.push(['tap', x, y])
      if (mobile) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
      await pause(125)
    }
  }
  let active = ''
  async function steer(button) {
    if (active === button) return
    if (active) {
      if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      else await page.keyboard.up(active === 'left' ? 'ArrowLeft' : 'ArrowRight')
    }
    active = button
    proof.gestures.push(['steer', button || 'release'])
    if (!button) return
    if (mobile) {
      const { x, y, hit } = await inspect('#air-' + button)
      assert(hit)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y, id: 1 }],
      })
    } else await page.keyboard.down(button === 'left' ? 'ArrowLeft' : 'ArrowRight')
  }
  const alternate = async label => {
    if (!process.argv.includes('--switch')) return
    await switchLanguages(
      {
        page,
        id: 'islands',
        el: loc,
        tap: click,
        ru: (await loc('html').getAttribute('lang')) === 'ru',
        layout: async () => {
          assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1))
        },
      },
      label,
      () => shot(label + '-alternate'),
    )
  }
  const legs = []
  await alternate('opening')
  await click('#windRoad')
  await loc('#wind-parts').waitFor()
  for (let leg = 0; leg < 3; leg++) {
    await pause(420)
    const piece = k => click('[data-part="' + k + '"]')
    await shot('departure-' + leg)
    if (leg === 0) await turn(0, 1)
    if (leg === 1) {
      await piece(1)
      await turn(1, 3)
      await piece(3)
      await turn(2, 1)
    }
    if (leg === 2) {
      await piece(2)
      await turn(3, 1)
      await turn(4, 3)
      await piece(1)
      await turn(5, 4)
    }
    await loc('#take-off:enabled').waitFor({ timeout: 2200 })
    await shot('yard-' + leg)
    if (leg === 1 && process.argv.includes('--switch')) {
      await click('#wind-menu')
      await alternate('yard')
      await click('#road-return')
    }
    await click('#take-off')
    let inFlight = false
    const limit = Date.now() + 32000
    while (!(await loc('#road-paper').isVisible())) {
      assert(Date.now() < limit, 'Landing did not complete')
      const advice = await loc('#wind-task').textContent()
      await steer(/left|влево/i.test(advice) ? 'left' : /right|вправо/i.test(advice) ? 'right' : '')
      if (!inFlight && Date.now() > limit - 30400 && process.argv.includes('--visual')) {
        inFlight = true
        await shot('flight-' + leg)
      }
      await pause(38)
    }
    await steer('')
    await shot('arrival-' + leg)
    if (leg === 2) await alternate('arrival')
    const result = await loc('#paper-note').textContent()
    assert.match(result, /Collected|Собрано/)
    legs.push(result)
    await click('#road-next')
  }
  await loc('#road-watch').waitFor()
  await alternate('home')
  const [file] = await Promise.all([page.waitForEvent('download'), click('#road-export')])
  const text = await (await import('node:fs/promises')).readFile(await file.path(), 'utf8')
  const replay = JSON.parse(text)
  assert.equal(replay.format, 'skyloam.wind.1')
  assert.equal(replay.landed.length, 3)
  const finish = await loc('#paper-note').textContent()
  await click('#road-leave')
  page.once('dialog', dialog => dialog.accept())
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('#import')])
  await chooser.setFiles({
    name: 'route.skyloam',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  })
  await loc('#road-watch').waitFor()
  assert.equal(await loc('#paper-note').textContent(), finish)
  proof.result = { legs, finish, restored: true, hints: 0 }
}
