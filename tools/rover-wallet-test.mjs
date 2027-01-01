// node tools/rover-wallet-test.mjs --from=site [--webkit] [--shots=folder] [--languages]
// Real local races in a disposable browser and loopback game. The pilot drives
// the game. No fixture writes balances, history, XP or reward amounts.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { preview } from './rover-preview.mjs'
import { driveFinish } from './rover-drive-browser.mjs'
import { levelOf, LEVEL_PAY } from '../web/rover-pack/driver.mjs'

const flag = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const apple = process.argv.includes('--webkit')
const shots = flag('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: flag('from'), lab: true })
let browser,
  page,
  stage = 'start',
  errors = 0
const at = name => {
  stage = name
  console.log(name)
}
const dims = [
  [320, 568],
  [568, 320],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1280, 800],
]
const format = n => n.toLocaleString('en-US')
const screen = name => page.waitForFunction(name => window.rally?.screen === name, name)
const shot = async label =>
  shots && page.screenshot({ path: shots + '/' + label + '.jpg', quality: 87 })
const act = action =>
  page
    .locator('[data-act="' + action + '"]:visible')
    .first()
    .tap()
const state = () =>
  page.evaluate(() => {
    const p = rally.pack.profile
    return { xp: p.xp, credits: rally.profile.credits, history: p.history }
  })
const size = async (width, height) => {
  await page.setViewportSize({ width, height })
  await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
  await page.evaluate(
    () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
}
const points = n => Number(String(n).replace(/[^\d]/g, ''))
const total = (rows, key) => rows.reduce((n, row) => n + (row[key] || 0), 0)
const seen = new Set()
const layout = []
async function bounds(kind, selectors) {
  const errors = await page.evaluate(selectors => {
    const bad = []
    for (const node of document.querySelectorAll(selectors)) {
      const r = node.getBoundingClientRect()
      if (!r.width || !r.height) continue
      const sheet = node.closest('.wallet-scroll,.outcome')
      const area = sheet?.getBoundingClientRect()
      const name = node.className || node.tagName
      let why
      // The slanted button background deliberately extends beyond the
      // button's box. Measure the real label rather than that pseudo-element.
      const label = document.createRange()
      label.selectNodeContents(node)
      const content = label.getBoundingClientRect()
      const overflows = node.matches('.action,.tab')
        ? content.left < r.left - 1 || content.right > r.right + 1
        : node.scrollWidth > node.clientWidth + 3
      if (r.left < -1 || r.right > innerWidth + 1 || overflows) why = 'horizontal'
      else if (!area && (r.top < -1 || r.bottom > innerHeight + 1)) why = 'vertical'
      else if (node.matches('.race-pay')) {
        if (r.height < 43 || r.top < area.top - 2 || r.bottom > area.bottom + 2) why = 'clipped'
        else if (!node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
          why = 'covered'
      } else if (node.matches('button,summary') && r.height < 38) why = 'target'
      if (why)
        bad.push([
          String(name).slice(0, 28),
          why,
          Math.round(r.y),
          Math.round(r.bottom),
          Math.round(area?.bottom ?? innerHeight),
          node.scrollWidth - node.clientWidth,
        ])
    }
    return bad
  }, selectors)
  if (errors.length) layout.push([kind, page.viewportSize(), errors])
}
async function resultPhoto(name, all = false) {
  for (const [width, height] of all ? dims : [[320, 568]]) {
    await size(width, height)
    await bounds(
      name,
      '.race-pay,.pay-meter,.pay-columns,.pay-gifts,.pay-cash,.pay-xp,.pay-level,.pay-meter [data-pay-next],.footer [data-act=restart]',
    )
    await shot(name + '-' + width)
  }
  if (all) await size(320, 568)
}

// Observe the actual DOM mutations. In the fast case the same Again button is
// clicked on the first animated frame, before a slow remote driver can race
// the end of the animation. No timer, game clock or requestAnimationFrame mocks.
async function observe(fast = false) {
  await page.evaluate(fast => {
    globalThis.stopCounter?.()
    const ui = document.querySelector('#ui')
    const read = (node, part) => node.querySelector('[data-pay-' + part + ']')?.textContent || ''
    const entries = (globalThis.receiptFrames = [])
    const spy = new MutationObserver(() => {
      const node = ui.querySelector('.race-pay')
      if (!node || rally.screen !== 'award') return
      const sample = {
        counting: node.classList.contains('counting'),
        promoted: node.classList.contains('promoted'),
        credits: read(node, 'bank'),
        xp: read(node, 'xp'),
        level: read(node, 'level'),
        next: read(node, 'next'),
        bar: Number(node.querySelector('[data-pay-bar]')?.style.getPropertyValue('--share')),
        gain: node.querySelector('.pay-cash .money')?.textContent,
        earned: node.querySelector('.pay-xp b')?.textContent,
      }
      if (!entries.length || entries.at(-1).counting !== sample.counting) {
        const coin = node.querySelector('.pay-cash .coin')
        sample.spinning = !!coin && getComputedStyle(coin).animationName.includes('pay-coin')
      }
      if (JSON.stringify(entries.at(-1)) !== JSON.stringify(sample)) entries.push(sample)
      if (fast && sample.counting) {
        spy.disconnect()
        const before = node.textContent
        const current = rally.race
        const old = current.results
        const paid = current.reward.receipt
        ui.querySelector('[data-act=restart]').click()
        globalThis.restarted = !!(
          rally.screen === 'race' &&
          !node.isConnected &&
          !rally.race.results &&
          old &&
          paid
        )
        globalThis.removedCounter = () => !node.isConnected && node.textContent === before
      }
    })
    spy.observe(ui, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    })
    globalThis.stopCounter = () => spy.disconnect()
  }, fast)
}
async function capture() {
  return page.evaluate(() => {
    stopCounter()
    return receiptFrames
  })
}
function checkCredit(previous, after) {
  assert.equal(after.history.length, previous.history.length + 1)
  assert.deepEqual(after.history.slice(1), previous.history)
  const [item] = after.history
  assert.ok(item.credits > 0 && item.gained > 0)
  assert.equal(item.credits, total(item.payout, 'credits'))
  assert.equal(item.gained, total(item.lines, 'xp'))
  assert.equal(item.balance, previous.credits + item.credits)
  assert.equal(item.total, previous.xp + item.gained)
  assert.equal(item.balance, after.credits)
  assert.equal(item.total, after.xp)
  const levels = levelOf(item.total).level - levelOf(previous.xp).level
  const up = item.payout.filter(l => l.name === 'Level up')
  assert.equal(up.length, levels > 0 ? 1 : 0)
  if (levels) assert.equal(up[0].credits, levels * LEVEL_PAY)
  return item
}
function checkFrames(frames, item, animated) {
  const last = frames.at(-1)
  assert.ok(last && !last.counting)
  const target = levelOf(item.total)
  const before = levelOf(item.total - item.gained)
  assert.equal(points(last.credits), item.balance)
  assert.equal(points(last.xp), item.total)
  assert.equal(points(last.level), target.level)
  assert.ok(last.next.includes(format(target.need - target.rest) + ' XP'))
  assert.ok(Math.abs(last.bar - target.rest / target.need) < 0.0001)
  assert.equal(last.level.includes('Level up'), before.level !== target.level)
  assert.equal(last.promoted, before.level !== target.level)
  assert.equal(
    frames.some(frame => frame.spinning),
    animated,
  )
  const live = frames.filter(f => f.counting)
  assert.equal(live.length > 0, animated)
  if (animated) {
    assert.equal(points(live[0].credits), item.balance - item.credits)
    assert.equal(points(live[0].xp), item.total - item.gained)
    assert.equal(points(live[0].level), before.level)
    if (target.level > before.level) seen.add('promotion')
    let prior = live[0]
    for (const f of [...live, last]) {
      assert.ok(points(f.credits) >= points(prior.credits) && points(f.credits) <= item.balance)
      assert.ok(points(f.xp) >= points(prior.xp) && points(f.xp) <= item.total)
      assert.equal(points(f.level), levelOf(points(f.xp)).level)
      assert.equal(f.gain, '+' + format(item.credits))
      assert.equal(points(f.earned), item.gained)
      prior = f
    }
    if (live.length > 2) seen.add('intermediate')
  }
}
async function translated(item) {
  if (!process.argv.includes('--languages')) return
  const original = await state()
  for (const code of ['ru', 'de', 'kk', 'ja', 'zh-Hans', 'en']) {
    const ok = await page.evaluate(code => rally.pack.language.setLanguage(code), code)
    assert.equal(ok, true)
    await page.waitForFunction(code => document.documentElement.lang === code, code)
    await size(320, 568)
    await bounds(
      'finish-' + code,
      '.race-pay,.pay-meter,.pay-columns,.pay-gifts,.pay-cash,.pay-xp,.pay-level,.pay-meter [data-pay-next]',
    )
    assert.equal(points(await page.locator('.pay-cash .money').textContent()), item.credits)
    await shot('finish-' + code)
    await act('wallet')
    await page.locator('.wallet-sheet .pay-sum').waitFor()
    await bounds(
      'wallet-' + code,
      '.wallet-sheet,.wallet-scroll,.wallet-intro,.breakdown,.breakdown li,.balance-now,.wallet-sheet footer button',
    )
    const sums = await page.locator('.pay-sum > b').allTextContents()
    assert.deepEqual(sums.map(points), [item.credits, item.gained])
    await shot('wallet-' + code)
    await page.locator('.wallet-sheet .action').tap()
  }
  assert.deepEqual(await state(), original)
}
async function detail(item) {
  const data = await page.locator('.wallet-sheet[open]').evaluate(el => {
    const text = selector => el.querySelector(selector)?.textContent ?? ''
    const take = node => [...node.children].map(c => c.textContent.trim())
    return {
      head: text('.wallet-intro .money'),
      title: text('.pay-title'),
      sum: take(el.querySelector('.pay-sum')),
      balances: [...el.querySelectorAll('.balance-now b')].map(n => n.textContent),
      lines: [...el.querySelectorAll('li:not(.pay-sum)')].map(take),
      text: el.textContent,
    }
  })
  const expected = new Map()
  for (const line of [...item.payout, ...item.lines]) {
    const a = expected.get(line.name) || [0, 0]
    expected.set(line.name, [a[0] + (line.credits || 0), a[1] + (line.xp || 0)])
  }
  assert.equal(data.head, '+' + format(item.credits))
  assert.deepEqual(data.sum, [
    'Total',
    '+' + format(item.credits),
    '+' + format(item.gained) + ' XP',
  ])
  assert.equal(data.lines.length, expected.size)
  for (const [label, cash, xp] of data.lines) {
    assert.deepEqual([points(cash), points(xp)], expected.get(label), label)
    expected.delete(label)
    if (cash) assert.match(cash, /^\+\d/)
  }
  assert.equal(expected.size, 0)
  assert.deepEqual(data.balances, [
    format(item.balance - item.credits) + ' → ' + format(item.balance),
    format(item.total - item.gained) + ' → ' + format(item.total) + ' XP',
  ])
  for (const gift of item.items) assert.ok(data.text.includes(gift))
  assert.ok(data.title.includes(item.mode === 'trial' ? 'Time attack' : 'Solo race'))
  await bounds(
    'details',
    '.wallet-sheet,.wallet-scroll,.wallet-intro,.breakdown,.breakdown li,.balance-now,.wallet-sheet footer button',
  )
}
async function complete(mode = 'normal', solo = false) {
  const fast = mode === 'fast'
  const before = await state()
  await page.emulateMedia({ reducedMotion: mode === 'os' ? 'reduce' : 'no-preference' })
  await page.evaluate(reduced => {
    rally.profile.settings.reduced = reduced
  }, mode === 'game')
  await observe(fast)
  const run = await driveFinish(page)
  assert.ok(run.finished > 0 && run.earned > 0)
  if (solo && (await page.locator('.closing-skip').count())) {
    await page.waitForTimeout(550)
    await page.touchscreen.tap(130, 170)
  }
  if (fast) {
    await page.waitForFunction(() => globalThis.restarted)
    const frames = await capture()
    const item = checkCredit(before, await state())
    assert.equal(item.credits, run.earned)
    assert.equal(frames.at(-1).counting, true)
    assert.ok(points(frames.at(-1).xp) < item.total)
    assert.equal(await page.locator('.race-pay,.wallet-sheet').count(), 0)
    return
  }
  await screen('award')
  await page.locator('.race-pay:not(.counting)').waitFor()
  const frames = await capture()
  const after = await state()
  const item = checkCredit(before, after)
  assert.equal(item.mode, solo ? 'bots' : 'trial')
  assert.equal(item.time, Math.round(run.finished * 1000))
  assert.equal(item.credits, run.earned)
  checkFrames(frames, item, mode === 'normal')
  // A second call for the very same results object must be a pure lookup.
  assert.ok(
    await page.evaluate(() => {
      const race = rally.race
      return (
        rally.pack.reward(race, race.race.cars[race.me], () => {
          throw Error('paid twice')
        }) === race.reward
      )
    }),
  )
  assert.deepEqual(await state(), after)
  return item
}
async function individual() {
  await page.evaluate(() => rally.go('track:0'))
  await act('start')
  await screen('race')
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    locale: 'en-US',
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  })
  page.setDefaultTimeout(26000)
  page.on('pageerror', () => errors++)
  await page.goto(server.url)
  await firstDrive(page)
  await page.waitForFunction(() => rally.pack.physics.ready)
  await page.evaluate(() => {
    rally.hold = true
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
    rally.pack.profile.chase = 'none'
    rally.pack.save()
  })
  at('First Time attack payout')
  await individual()
  const opening = await complete()
  await resultPhoto('first', true)
  await translated(opening)
  await act('wallet')
  await page.evaluate(() => rally.pack.wallet())
  assert.equal(await page.locator('.wallet-sheet[open]').count(), 1)
  await detail(opening)
  await shot('breakdown')
  await size(568, 320)
  await detail(opening)
  await shot('wide-breakdown')
  await page.locator('.wallet-sheet .action').tap()
  await size(320, 568)
  at('Replay restores the same paid result')
  const initial = await state()
  await act('replay')
  await screen('replay')
  await page.evaluate(() => rally.seek(120))
  await observe()
  await act('standings')
  await screen('award')
  await page.locator('.race-pay').waitFor()
  checkFrames(await capture(), opening, false)
  assert.deepEqual(await state(), initial)
  at('Second lap and first promotion')
  await act('restart')
  await screen('race')
  await complete()
  assert.ok(seen.has('promotion'))
  await resultPhoto('second')
  at('Restart during the first animated frame')
  await act('restart')
  await screen('race')
  await complete('fast')
  at('Game reduced motion')
  await complete('game')
  await shot('reduced')
  at('OS reduced motion')
  await act('restart')
  await screen('race')
  await complete('os')
  assert.ok(await page.evaluate(() => removedCounter()))
  assert.ok(seen.has('intermediate'))
  at('Timeout has no payout or receipt')
  const beforeTimeout = await state()
  await act('restart')
  await screen('race')
  const dn = await page.evaluate(() => {
    const r = rally.race
    r.countdown = 0
    const zero = () => ({ throttle: 0, brake: 1, steer: 0 })
    let turns = 0
    while (++turns < 30000 && !r.local.drive(0.11, zero)) {}
    rally.frame(0.02)
    return !r.run?.finished && r.results?.length === 1 && r.reward?.credits === 0
  })
  assert.ok(dn)
  await screen('award')
  assert.equal(await page.locator('.race-pay,.pay-gifts,.loot').count(), 0)
  assert.equal((await page.locator('.lap-time').textContent())?.trim(), 'No time')
  assert.deepEqual(await state(), beforeTimeout)
  await shot('timeout')
  at('Solo field payout')
  await page.evaluate(() => rally.go('home'))
  await screen('home')
  await size(390, 844)
  // Keep the field real and reproducible. Only the track seed and weather
  // are pinned, leaving the production driver plan and rewards in charge.
  await page.evaluate(() => {
    const plan = rally.pack.plan
    rally.pack.plan = mode => {
      const active = plan(mode)
      if (mode === 'bots') Object.assign(active, { seed: 5917, weatherSeed: 441013, sky: null })
      return active
    }
  })
  await act('race-now')
  await screen('race')
  assert.equal(await page.evaluate(() => rally.race.players.length), 21)
  const race = await complete('normal', true)
  await resultPhoto('field', true)
  await act('wallet')
  await detail(race)
  await page.locator('.wallet-sheet .action').tap()
  at('History survives a reload, details and back navigation')
  const final = await state()
  assert.equal(final.history.length, 6)
  await page.reload()
  await screen('home')
  await page.evaluate(() => {
    rally.hold = true
  })
  assert.deepEqual(await state(), final)
  await act('wallet')
  await page.locator('.pay-history summary').tap()
  assert.equal(await page.locator('.pay-history [data-past]').count(), 6)
  await bounds(
    'history',
    '.pay-history,.pay-history summary,.pay-history button,.wallet-sheet footer button',
  )
  await shot('history')
  for (const index of [5, 0, 2]) {
    const source = page.locator('[data-past="' + index + '"]')
    await source.scrollIntoViewIfNeeded()
    const y = await page.locator('.wallet-scroll').evaluate(el => el.scrollTop)
    await source.tap()
    await detail(final.history[index])
    if (index === 5) await shot('past')
    if (index === 0) await page.keyboard.press('Escape')
    else await page.locator('[data-pay-back]').tap()
    assert.equal(await page.locator('.pay-history[open]').count(), 1)
    assert.ok(await source.evaluate(el => document.activeElement === el))
    assert.ok(Math.abs((await page.locator('.wallet-scroll').evaluate(el => el.scrollTop)) - y) < 2)
  }
  await page.locator('.wallet-sheet footer .tab').tap()
  assert.deepEqual(await state(), final)
  assert.equal(errors, 0)
  assert.deepEqual(layout, [])
  console.log(
    apple ? 'WebKit' : 'Chromium',
    'wallet, real pilot, timed-out lap, restart, level-up, reduced motion and six historical receipts passed',
  )
} catch (e) {
  console.error(
    'Wallet check failed',
    stage,
    e.name,
    e.message?.slice(0, 390),
    e.stack?.split('\n').find(s => s.includes('rover-wallet-test.mjs')),
  )
  if (layout.length) console.error('Layout', JSON.stringify(layout).slice(0, 2600))
  if (page) await shot('issue').catch(() => {})
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
