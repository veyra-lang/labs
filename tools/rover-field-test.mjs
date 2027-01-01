// node tools/rover-field-test.mjs --from=site [--webkit] [--desktop] [--shots=directory]
// One full race, including every page of its results and live replay seeking.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'

const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const touch = !process.argv.includes('--desktop')
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const sizes = touch
  ? [
      [390, 844],
      [320, 568],
      [568, 320],
      [844, 390],
      [768, 1024],
      [1024, 768],
    ]
  : [
      [1366, 768],
      [1024, 600],
      [1920, 1080],
    ]
const server = await preview({ site: arg('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport: { width: sizes[0][0], height: sizes[0][1] },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: 1,
  })
  const errors = []
  p.setDefaultTimeout(45000)
  p.on('pageerror', e => {
    errors.push(e.message)
    console.error(e.message.slice(0, 140))
  })
  const visit = (attr, key) =>
    p
      .locator('[data-' + attr + '="' + key + '"]:visible')
      .first()
      [touch ? 'tap' : 'click']()
  const act = key => visit('act', key)
  const jump = key => visit('jump', key)
  const wait = where => p.waitForFunction(where => window.rally?.screen === where, where)
  const shot = async (where, w) =>
    shots && p.screenshot({ path: shots + '/' + where + '-' + w + '.jpg', quality: 92 })
  const inside = async (selector, frame = 'body') => {
    const out = await p.evaluate(
      ([selector, frame]) => {
        const parent = document.querySelector(frame)
        const bounds = parent.getBoundingClientRect()
        const issues = []
        for (const n of document.querySelectorAll(selector)) {
          const r = n.getBoundingClientRect()
          if (!r.width || !r.height) continue
          if (
            r.left < bounds.left - 0.5 ||
            r.right > bounds.right + 0.5 ||
            r.top < bounds.top - 0.5 ||
            r.bottom > bounds.bottom + 0.5
          ) {
            issues.push([
              n.tagName,
              n.className,
              [r.left, r.top, r.right, r.bottom].map(Math.round),
            ])
          }
        }
        return issues
      },
      [selector, frame],
    )
    assert.deepEqual(
      out,
      [],
      selector +
        ' should fit ' +
        frame +
        ' at ' +
        p.viewportSize().width +
        ' ' +
        JSON.stringify(out),
    )
  }
  const fit = async ([width, height]) => {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(
      ([w, h]) => rally.pack.perf.view.w === w && rally.pack.perf.view.h === h,
      [width, height],
    )
    await p.evaluate(
      () =>
        new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    if (await p.evaluate(() => rally.screen === 'pause')) {
      await act('resume')
      await wait('race')
    }
  }
  await p.goto(server.url)
  await firstDrive(p)
  await act('race-setup')
  await wait('solo')
  const bots = p.locator('[data-solo=count]')
  assert.equal(await bots.inputValue(), '20')
  await act('bot-max')
  assert.equal(await bots.inputValue(), '200')
  await p.locator('[data-solo=laps]').selectOption('1')
  await p.evaluate(() => {
    rally.hold = true
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
    rally.profile.kit.build.turbine = 1
    rally.pack.profile.looks.horn = 'laser'
  })
  await act('solo-go')
  await wait('race')
  const src = await build({
    entryPoints: [fileURLToPath(new URL('../web/rover-pack/course/pilot.mjs', import.meta.url))],
    bundle: true,
    format: 'iife',
    globalName: 'Driver',
    write: false,
  })
  const pilots = await p.evaluateHandle(
    '(()=>{' + src.outputFiles[0].text + ';return Driver.pilots})()',
  )
  const count = await p.evaluate(make => {
    const r = rally.race
    const drive = make(r.track, r.local.actual, { skill: 2 })
    rally.bot = (_, encode) => encode(drive(0))
    r.countdown = -0.1
    for (let i = 0; i < 32; i++) rally.frame(0.08)
    return r.players.length
  }, pilots)
  assert.equal(count, 201)
  console.log('Race loaded', count)
  for (const size of sizes) {
    await fit(size)
    const info = await p.evaluate(() => {
      rally.frame(0.05)
      const $ = q => document.querySelector(q)
      const r = rally.race
      return [
        r.race.cars[r.me].place,
        Number($('#place').textContent),
        document.querySelectorAll('.tags > span').length,
        $('.field-me')?.getAttribute('transform')?.startsWith('translate'),
      ]
    })
    assert.equal(info[0], info[1])
    assert.deepEqual(info.slice(2), [4, true])
    await shot('race', size[0])
    await inside('.position,.timer,.chase-map,.dial,.pedals')
    assert.ok(
      await p.evaluate(() => {
        const place = document.getElementById('place')
        const prev = place.textContent
        place.textContent = '201'
        const box = s => document.querySelector(s).getBoundingClientRect()
        const fits =
          box('.position').right <= box('.timer').left &&
          box('#lap').right <= box('.position').right + 0.5
        place.textContent = prev
        return fits
      }),
      'Three digit place must fit at ' + size[0],
    )
  }
  await fit(sizes[0])
  console.log('HUD checked')
  const finish = await p.evaluate(() => {
    const r = rally.race
    let frames = 0
    while (frames++ < 1700 && !r.local.drive(0.1, () => ({}))) {}
    const before = performance.now()
    rally.frame(0.02)
    const immediate = Math.round(performance.now() - before)
    window.settled = Promise.resolve(r.replay?.settled).then(() =>
      Math.round(performance.now() - before),
    )
    rally.bot = false
    return {
      time: r.race.cars[0].finished,
      count: r.results?.length,
      immediate,
      pending: r.replay?.pending,
      rank: r.results?.find(x => x.index === 0)?.place,
    }
  })
  console.log('Finish', finish)
  assert.ok(finish.time > 0)
  if (await p.locator('.closing-skip').count()) {
    await p.waitForTimeout(550)
    if (touch) await p.touchscreen.tap(130, 170)
    else await p.keyboard.press('Space')
  }
  await wait('award')
  assert.equal(finish.count, 201)
  assert.equal(await p.locator('.wallet-sheet[open]').count(), 0)
  if (await p.evaluate(() => rally.race.replay.pending)) {
    await act('race-results')
    await p.locator('.race-sheet[open]').waitFor()
    await p.evaluate(() => {
      const s = document.querySelector('.race-sheet input')
      s.value = s.max
      s.dispatchEvent(new Event('input'))
    })
    await shot('pending', sizes[0][0])
    assert.equal(await p.evaluate(() => rally.race.replay.settled), true)
    assert.equal(await p.locator('.race-sheet .finish').getByText('Racing').count(), 0)
    await jump('close')
  }
  console.log('Settlement, ms', await p.evaluate(() => window.settled))
  const expected = await p.evaluate(() => rally.race.results.map(r => r.index))
  for (const size of sizes) {
    await fit(size)
    // A condensed italic numeral extends beyond its layout box. Make room
    // for that slant and verify both one- and three-digit placements.
    const drift = await p.evaluate(() => {
      const rank = document.querySelector('.race-heading .place > span')
      const number = rank.firstChild,
        sup = rank.querySelector('sup')
      const original = [number.data, sup.textContent]
      const range = document.createRange(),
        issues = []
      for (const [value, ordinal] of [
        ['1', 'st'],
        ['2', 'nd'],
        ['3', 'rd'],
        ['11', 'th'],
        ['111', 'th'],
        ['201', 'st'],
      ]) {
        number.data = value
        sup.textContent = ordinal
        range.selectNodeContents(number)
        const b = range.getBoundingClientRect()
        const s = sup.getBoundingClientRect()
        const total = rank.nextElementSibling.getBoundingClientRect()
        const time = rank.parentElement.nextElementSibling.getBoundingClientRect()
        if (
          s.left - b.right < 2 ||
          s.right > total.left ||
          s.bottom > b.top + 0.74 * b.height ||
          s.top < b.top - 0.12 * b.height ||
          total.right > time.left + 0.5
        )
          issues.push({
            value,
            b: b.toJSON(),
            s: s.toJSON(),
            total: total.toJSON(),
            time: time.toJSON(),
          })
      }
      number.data = original[0]
      sup.textContent = original[1]
      return issues
    })
    assert.deepEqual(drift, [], 'Finish ordinal at ' + size[0] + ' ' + JSON.stringify(drift[0]))
    await shot('summary', size[0])
    await inside('.race-open,.race-highlights .mine,.race-highlights li:first-child', '.long-field')
    await act('race-results')
    await p.locator('.race-sheet[open]').waitFor()
    await shot('list', size[0])
    await inside('.race-sheet [data-jump],.race-sheet li,.race-sheet em', '.race-sheet')
    await inside('.race-sheet li', '.race-page')
    await jump('first')
    await shot('top', size[0])
    assert.equal(await p.locator('.race-sheet .finish li:first-child b').innerText(), '1')
    await jump('mine')
    assert.ok(await p.locator('.race-sheet .mine').isVisible())
    await jump('time')
    await p.keyboard.press('Escape')
    await p.locator('.race-sheet').waitFor({ state: 'detached' })
  }
  await fit(sizes[0])
  await act('race-results')
  const seen = await p.evaluate(() => {
    const range = document.querySelector('.race-sheet input')
    const out = []
    for (let i = 0; i <= Number(range.max); i++) {
      range.value = i
      range.dispatchEvent(new Event('input', { bubbles: true }))
      for (const row of document.querySelectorAll('.race-sheet .finish li')) {
        if (!row.querySelector('.avatar')) throw Error('Avatar missing')
        out.push(Number(row.dataset.driver))
      }
    }
    return out
  })
  assert.deepEqual(seen, expected)
  await shot('last', sizes[0][0])
  await jump('close')
  await act('replay')
  await wait('replay')
  for (const size of sizes) {
    await fit(size)
    const valid = await p.evaluate(() => {
      const r = rally.race
      return [r.to, 1, r.to * 0.38].every(at => {
        rally.seek(at)
        return (
          Number(document.getElementById('review-place').textContent) ===
          r.replay.seek(at).cars[r.me].place
        )
      })
    })
    assert.ok(valid)
    await shot('replay', size[0])
    await inside('.reel,.replay-title,.reel button')
  }
  await act('standings')
  await wait('award')
  assert.ok(await p.locator('.race-highlights .mine').isVisible())
  assert.deepEqual(errors, [])
  console.log('Full field, all 201 results and replay passed')
} finally {
  await browser?.close()
  await server.close()
}
