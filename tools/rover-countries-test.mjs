// Real browser clients and a fresh loopback database. The resolver and
// accepted timing rows are deterministic fixtures, never a public service.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
const arg = key => process.argv.find(x => x.startsWith('--' + key + '='))?.slice(key.length + 3)
const apple = process.argv.includes('--webkit')
const shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
let detected = 'KZ'
const server = await preview({
  site: arg('from') || process.env.VEYRA_SITE,
  lab: true,
  country: () => detected,
})
assert.ok(server.socket.startsWith('ws://127.0.0.1:'))
const db = server.records
const errors = []
let browser, a, b
const action = (p, what) =>
  p
    .locator('[data-act="' + what + '"]:visible')
    .first()
    .tap()
const width = { width: 390, height: 844 }
const views = [
  [320, 568],
  [390, 844],
  [568, 320],
  [844, 390],
  [768, 1024],
  [1440, 900],
]
async function open(name) {
  const p = await browser.newPage({
    viewport: width,
    hasTouch: true,
    isMobile: true,
    locale: 'en-GB',
  })
  p.setDefaultTimeout(9000)
  p.on('pageerror', e => {
    console.error(e.message)
    errors.push(e.message)
  })
  p.on('console', m => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text().slice(0, 250))
    }
  })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => rally.pack.net.state.link === 'on')
  await p.evaluate(async nickname => {
    rally.profile.settings.quality = 0
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
    rally.pack.profile.seen.name = true
    rally.profile.name = nickname
    await rally.pack.net.rename(nickname)
  }, name)
  return p
}
async function photo(p, name) {
  if (shots) await p.screenshot({ path: path.join(shots, name + '.jpg'), quality: 91 })
}
async function matrix(p, selector, name, targets = views) {
  for (const [w, h] of targets) {
    await p.setViewportSize({ width: w, height: h })
    await p.waitForTimeout(220)
    const issues = await p.evaluate(selector => {
      const box = document.querySelector(selector)
      if (!box) return ['missing']
      const over = []
      const check = el => {
        if (!el) return
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) return
        if (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2)
          over.push([
            el.dataset.act || el.className || el.tagName,
            Math.round(r.left),
            Math.round(r.right),
            el.clientWidth,
            el.scrollWidth,
          ])
      }
      check(box)
      for (const el of box.querySelectorAll(
        '.rk-header,.rk-tabs button,.country-row,.pilot-country,.pilot-meta,.flag-save,.flag-options button,.flag-list,.country-intro,.country-board .rk-tools button',
      ))
        check(el)
      return over
    }, selector)
    await photo(p, name + '-' + w)
    if (issues.length) errors.push([name, w, issues])
  }
  await p.setViewportSize(width)
  await p.waitForTimeout(180)
}
function record(driver, track, time) {
  db.record({
    player: driver.id,
    track,
    kind: 'lap',
    laps: 1,
    loadout: { kind: 'courier' },
    inputs: new Uint8Array([0, 0]),
    time,
  })
}
async function select(p, code) {
  await action(p, 'country')
  const root = p.locator('dialog.flag-sheet[open]')
  await root.locator('input').waitFor()
  if (code.length === 2) await root.locator('input').fill(code)
  await root.locator('[data-pick="' + code + '"]').tap()
  await root.locator('[data-save]').tap()
  await root.waitFor({ state: 'hidden' })
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple ? {} : { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }),
  })
  a = await open('Kite')
  const owner = await a.evaluate(() => rally.pack.net.me)
  assert.equal(owner.country, 'KZ')
  detected = ''
  b = await open('Lina')
  const second = await b.evaluate(() => rally.pack.net.me)
  assert.equal(second.country, undefined)
  await action(b, 'player')
  await action(b, 'country')
  await b.locator('dialog.flag-sheet input').waitFor()
  assert.match(await b.locator('dialog.flag-sheet [data-pick=GB]').innerText(), /Suggested/i)
  await photo(b, 'suggestion')
  await b.locator('dialog.flag-sheet [data-pick=GB]').tap()
  await b.locator('dialog.flag-sheet [data-save]').tap()
  await b.waitForFunction(() => rally.pack.net.me?.country === 'GB')
  record(owner, 0, 22)
  record(owner, 1, 24)
  record(second, 5, 21)
  record(second, 0, 25)
  const custom = db.publish({
    player: owner.id,
    name: 'Dusk run',
    plan: {},
    region: 0,
    length: 180,
  })
  record(owner, custom, 31)
  record(second, custom, 29)
  await action(a, 'player')
  await a.locator('.pilot-country [data-country=KZ]').waitFor()
  await matrix(a, '.driver-file', 'profile')
  await action(a, 'country')
  await a.locator('.flag-sheet input').waitFor()
  await matrix(a, '.flag-sheet', 'picker')
  await a.locator('.flag-sheet input').fill('XX!')
  await a.locator('.flag-sheet .flag-list p').waitFor()
  await a.locator('.flag-sheet input').fill('FR')
  await a.locator('.flag-sheet [data-pick=FR]').tap()
  await photo(a, 'manual')
  await a.locator('.flag-sheet [data-save]').tap()
  await a.waitForFunction(() => rally.pack.net.me?.country === 'FR')
  assert.equal((await b.evaluate(tag => rally.pack.net.player(tag), owner.tag)).country, 'FR')
  record(owner, 2, 23)
  for (const [i, code] of ['IT', 'BR', 'MA', 'TR', 'IR', 'JP'].entries()) {
    const driver = db.create(Buffer.alloc(32, i + 1), 'Racer ' + (i + 1))
    db.flags.set(driver.id, 'manual', code)
    record(driver, 10 + i, 24 + i)
  }
  await action(b, 'tables')
  await action(b, 'table:countries')
  await b.locator('.country-row [data-country=KZ]').waitFor()
  await matrix(b, '.rankings', 'countries')
  for (const [lang, dir] of [
    ['fa', 'rtl'],
    ['kk', 'ltr'],
  ]) {
    await b.evaluate(
      ({ lang, dir }) => {
        document.documentElement.lang = lang
        document.documentElement.dir = dir
      },
      { lang, dir },
    )
    await action(b, 'table-refresh')
    await b.waitForFunction(() => !document.querySelector('#table')?.hasAttribute('aria-busy'))
    await matrix(b, '.rankings', 'countries-' + lang, [
      [320, 568],
      [844, 390],
    ])
    await action(b, 'country')
    await b.locator('.flag-sheet input').waitFor()
    await matrix(b, '.flag-sheet', 'picker-' + lang, [
      [320, 568],
      [568, 320],
    ])
    await b.locator('.flag-sheet [data-dismiss]').tap()
  }
  await b.evaluate(() => {
    document.documentElement.lang = 'en'
    document.documentElement.dir = 'ltr'
  })
  const leaders = await b.evaluate(() => rally.pack.net.countries())
  assert.equal(leaders.total, 10)
  assert.equal(leaders.rows[0].country, 'KZ')
  assert.equal(leaders.rows[0].crowns, 2)
  await b.locator('.country-row').first().tap()
  await b.locator('.card-box .pilot-country [data-country=FR]').waitFor()
  assert.equal(await b.locator('.card-box [data-act=country]').count(), 0)
  await photo(b, 'public')
  await action(b, 'pilot-tab:times')
  await b.locator('.card-box .pilot-result [data-country=KZ]').first().waitFor()
  await photo(b, 'history')
  await action(b, 'card-close')
  await action(b, 'table-maps:community')
  await b.locator('.country-row [data-country=GB]').waitFor()
  assert.equal(await b.locator('.country-row').count(), 1)
  await photo(b, 'community')
  await action(b, 'table:circuits')
  await b.locator('.rk-holder [data-country=KZ]').first().waitFor()
  await photo(b, 'circuits')
  await select(a, 'hidden')
  await a.waitForFunction(() => !rally.pack.net.me?.country)
  const hidden = await b.evaluate(
    async tag => ({
      player: await rally.pack.net.player(tag),
      table: await rally.pack.net.countries(),
      board: await rally.pack.net.board({ track: 0 }),
      records: await rally.pack.net.records(),
    }),
    owner.tag,
  )
  assert.equal(hidden.player.country, undefined)
  assert.ok(hidden.player.records.every(r => !r.country))
  assert.equal(hidden.table.total, 7)
  assert.equal(hidden.board.rows[0].country, undefined)
  assert.equal(hidden.board.rows[1].country, 'GB')
  assert.ok(hidden.records.rows.every(r => r.tag !== owner.tag || !r.country))
  record(owner, 3, 22)
  detected = 'DE'
  await a.reload()
  await a.waitForFunction(() => rally?.pack.net?.me)
  assert.equal((await a.evaluate(() => rally.pack.net.country())).mode, 'hidden')
  await action(a, 'player')
  await select(a, 'auto')
  await a.waitForFunction(() => rally.pack.net.me?.country === 'DE')
  assert.equal((await b.evaluate(() => rally.pack.net.countries())).total, 10)
  assert.equal(
    (await b.evaluate(() => rally.pack.net.board({ track: 3 }))).rows[0].country,
    undefined,
  )
  assert.deepEqual(errors, [])
  console.log('Countries passed', apple ? 'WebKit' : 'Chromium')
} catch (error) {
  if (a) await photo(a, 'failed-owner').catch(() => {})
  if (b) await photo(b, 'failed-viewer').catch(() => {})
  console.error('Issues', JSON.stringify(errors).slice(0, 1100))
  throw error
} finally {
  await browser?.close()
  await server.close()
}
