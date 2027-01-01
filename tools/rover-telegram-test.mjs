// node tools/rover-telegram-test.mjs --from=site [--webkit] [--shots=folder] [--release=folder] [--layouts]
// Only a loopback game, disposable browser contexts and a synthetic verifier.
// Never print protocol payloads, navigation errors or credentials.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { SERVER } from '../web/rover-pack/address.mjs'
import { scriptPolicy } from '../web/rover-pack/app/integrity.mjs'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { WebSocket } from 'ws'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { link } from '../web/rover-pack/link.mjs'
import { firstDrive } from './rover-start.mjs'
import { driveFinish } from './rover-drive-browser.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { planOf } from '../web/rover-pack/editor-sketch.mjs'
import { encode } from '../web/rover-pack/editor-link.mjs'

const flag = name => process.argv.find(x => x.startsWith('--' + name + '='))?.slice(name.length + 3)
const apple = process.argv.includes('--webkit')
const shots = flag('shots')
const issued = new Map()
const events = {}
const translations = []
let stage = 'build',
  browser,
  server,
  page,
  host,
  failed = false,
  foreign = 0,
  errors = 0,
  connections = 0
const at = task => {
  stage = task
  if (process.argv.includes('--diagnose')) console.log(task)
}
const telegram = {
  authenticate(value) {
    return issued.get(value) ?? null
  },
}
function ticket(id, start = '', language = 'ja') {
  const sample = randomBytes(18).toString('base64url')
  issued.set(sample, {
    id,
    language,
    start,
    stamp: randomBytes(32).toString('hex'),
    expires: Date.now() + 180000,
  })
  return sample
}
const turn = () =>
  page.evaluate(() => window.Telegram.WebView.receiveEvent('back_button_pressed', {}))
const ready = name =>
  page.waitForFunction(
    k => window.rally?.screen === k && !document.querySelector('.mini-loading:not([hidden])'),
    name,
  )
const profile = () =>
  page.evaluate(() => ({
    id: rally.pack.net.me?.id,
    kind: rally.pack.garage.kind,
    name: rally.profile.name,
    credits: rally.profile.credits,
    level: rally.pack.profile.xp,
    rev: rally.pack.sync?.revision,
    owned: rally.pack.garage.list.length,
    records: rally.pack.profile.laps[0] || 0,
  }))
async function shot(name) {
  if (shots) await page.screenshot({ path: shots + '/' + name + '.jpg', quality: 84 })
}
const press = act =>
  page
    .locator('[data-act="' + act + '"]:visible')
    .first()
    .click()
const click = act =>
  page
    .locator('[data-account=' + act + ']:visible')
    .first()
    .click()
async function device(mobile = true) {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 768 } : { width: 1040, height: 660 },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: 'reduce',
    locale: 'en-US',
    deviceScaleFactor: 1,
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(18000)
  await p.route('**/*', route => {
    const url = route.request().url()
    if (url.startsWith(server.origin + '/') || /^(data|blob):/.test(url)) return route.continue()
    foreign++
    return route.abort()
  })
  await p.addInitScript(() => {
    const history = (window.bridgeHistory = [])
    window.TelegramWebviewProxy = {
      postEvent(type, payload) {
        history.push([type, JSON.parse(payload)])
        if (type === 'web_app_request_safe_area')
          window.Telegram.WebView.receiveEvent('safe_area_changed', { top: 18, bottom: 12 })
        if (type === 'web_app_request_content_safe_area')
          window.Telegram.WebView.receiveEvent('content_safe_area_changed', { top: 34, bottom: 4 })
      },
    }
  })
  p.on('request', req => {
    const match = /\/pack\/i18n-([\w-]+)\.json(?:\?|$)/.exec(req.url())
    if (match) translations.push(match[1])
  })
  p.on('pageerror', () => errors++)
  p.on('websocket', ws => {
    if (ws.url() !== server.socket) foreign++
    if (++connections > 42 || foreign) void ctx.close()
    ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string') return
      const m = JSON.parse(payload)
      if (
        ![
          'telegram',
          'progress',
          'transfer',
          'recover',
          'legacyDevice',
          'recovery',
          'erase',
        ].includes(m.what)
      )
        return
      const name = m.what === 'progress' ? m.task : m.what
      events[name] = (events[name] || 0) + 1
      if (events.head > 60 || events.telegram > 24) void ctx.close()
    })
  })
  return p
}
let opening = 0
async function open(sample, where, extra = '') {
  await page.goto(
    server.url +
      '?mini=telegram&case=' +
      ++opening +
      extra +
      '#tgWebAppVersion=8.1&tgWebAppData=' +
      encodeURIComponent(sample),
  )
  if (!where) {
    await page.waitForFunction(
      () => !!document.querySelector('.mini-loading a:not([hidden])') && !location.hash,
    )
    assert.equal(await page.evaluate(() => !!window.rally || !!location.hash), false)
    return
  }
  await ready(where)
  const safe = await page.evaluate(
    ({ sample, language }) => {
      rally.hold = true
      rally.profile.settings.muted = true
      const first = window.bridgeHistory
      return (
        location.search === '?mini=telegram' &&
        !location.hash &&
        !window.ROVER_MINI &&
        window.RoverTelegram.language === language &&
        Object.keys(window.RoverTelegram).length === 1 &&
        first.some(([t]) => t === 'web_app_ready') &&
        first.some(([t]) => t === 'web_app_expand') &&
        first.some(([t, v]) => t === 'web_app_setup_swipe_behavior' && !v.allow_vertical_swipe) &&
        document.documentElement.style.getPropertyValue('--mini-top').includes('52px') &&
        rally.pack.net.me?.mini === true &&
        !rally.pack.net.state.features.transfers &&
        !document.querySelector(
          '[data-act="keys"],[data-act="starter-restore"],[data-account="send"]',
        ) &&
        ![localStorage, sessionStorage].some(storage =>
          Object.keys(storage).some(k => {
            const v = storage.getItem(k)
            return (
              v.includes(sample) || v.includes('tg2_') || k.includes('rover-rally-key--telegram-')
            )
          }),
        ) &&
        !document.body.innerText.includes(sample)
      )
    },
    { sample, language: issued.get(sample).language },
  )
  assert.ok(safe)
}
async function language(code, source) {
  await page.waitForFunction(
    ({ code, source }) =>
      window.rally?.pack?.language?.state.source === source &&
      document.documentElement.lang === code,
    { code, source },
  )
  assert.ok(
    await page.evaluate(
      () =>
        !document.querySelector('.race-now b') ||
        document.querySelector('.race-now b').textContent === rally.pack.language.t('Solo race'),
    ),
  )
}
async function sameProfile(saved) {
  const now = await profile()
  if (process.argv.includes('--diagnose'))
    console.log(
      'Compared',
      Object.keys(saved).filter(k => now[k] !== saved[k]),
      'rev changes',
      now.rev - saved.rev,
    )
  assert.ok(now.rev >= saved.rev)
  assert.deepEqual({ ...now, rev: 0 }, { ...saved, rev: 0 })
}
const fingerprint = () =>
  page.evaluate(async () => {
    // Compare in the page so only an equality marker ever leaves the browser.
    const saved = Object.keys(localStorage)
      .filter(k => !k.includes('--telegram-'))
      .sort()
      .map(k => [k, localStorage.getItem(k)])
    const input = new TextEncoder().encode(JSON.stringify(saved))
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', input)))
  })
async function drive() {
  await page.evaluate(() => rally.go('track:0'))
  await press('start')
  await ready('race')
  await turn()
  await ready('pause')
  await turn()
  await ready('race')
  const lap = await driveFinish(page)
  assert.ok(lap.finished > 0 && lap.earned > 0)
  await ready('award')
  await page.evaluate(() => rally.go('home'))
  await ready('home')
  await page.waitForFunction(() => rally.pack.sync.status === 'Synced' && !rally.pack.sync.pending)
}
function privateRace() {
  return new Promise((ok, no) => {
    const timeout = setTimeout(() => no(Error('lobby')), 6500)
    host = link({
      url: server.socket,
      print: PRINT,
      player: { name: 'Orbit', loadout: { kind: 'courier' } },
      key: randomBytes(32).toString('base64url'),
      socket: u => new WebSocket(u, { origin: server.origin }),
      onState: s => {
        if (s.status === 'lobby' && s.code) {
          clearTimeout(timeout)
          ok(s.code)
        }
      },
    })
    host.create({ track: 1, laps: 1, skill: 1, fill: false, equal: false, listed: false })
  })
}
async function rotated() {
  for (const [width, height] of [
    [740, 360],
    [568, 320],
    [844, 390],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => {
      const view = window.Telegram.WebView
      view.receiveEvent('safe_area_changed', { left: 34, bottom: 15 })
      view.receiveEvent('content_safe_area_changed', { top: 25, right: 48 })
      view.receiveEvent('viewport_changed', { height: innerHeight, is_state_stable: true })
    })
    await page.waitForTimeout(220)
    const fits = await page.evaluate(() => {
      const top = document.querySelector('.top')
      const go = document.querySelector('.race-now')
      const fits = el => {
        const r = el.getBoundingClientRect()
        return (
          r.top >= 24 && r.left >= 29 && r.right <= innerWidth - 44 && r.bottom <= innerHeight - 14
        )
      }
      const mark = document.querySelector('.wordmark')
      const visible = mark.getBoundingClientRect()
      return (
        fits(top) &&
        fits(go) &&
        (mark.hidden || visible.bottom <= go.getBoundingClientRect().top + 1)
      )
    })
    await shot('wide-' + width)
    if (!fits && process.argv.includes('--diagnose')) console.log('Compact fail at', width)
    assert.ok(fits)
  }
  await page.setViewportSize({ width: 390, height: 768 })
  await page.evaluate(() => {
    const view = window.Telegram.WebView
    view.receiveEvent('safe_area_changed', { top: 18, bottom: 12 })
    view.receiveEvent('content_safe_area_changed', { top: 34, bottom: 4 })
  })
}
const issues = []
async function labels(first) {
  if (!process.argv.includes('--layouts')) return
  if (!first) {
    at('long driver name and localized first menu')
    const renamed = await page.evaluate(async () => await rally.pack.net.rename('Wind Runner 0042'))
    assert.ok(renamed.ok)
    await page.waitForFunction(() => rally.pack.net.me.name === 'Wind Runner 0042')
    await page.evaluate(() => rally.pack.home())
    await ready('home')
  }
  for (const code of [
    'en',
    'ru',
    'de',
    'es',
    'fr',
    'it',
    'pt-BR',
    'tr',
    'kk',
    'ja',
    'zh-Hans',
    'fa',
  ]) {
    await page.evaluate(code => rally.pack.language.setLanguage(code), code)
    await language(code, 'manual')
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [390, 768],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => {
        const view = window.Telegram.WebView,
          wide = innerWidth > innerHeight
        view.receiveEvent(
          'safe_area_changed',
          wide ? { left: 32, bottom: 16 } : { top: 18, bottom: 12 },
        )
        view.receiveEvent(
          'content_safe_area_changed',
          wide ? { top: 25, right: 46 } : { top: 34, bottom: 4 },
        )
      })
      const bad = await page.evaluate(async first => {
        for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame)
        const fail = []
        const box = n => n.getBoundingClientRect()
        const text = node => {
          const r = document.createRange()
          r.selectNodeContents(node)
          return [...r.getClientRects()].filter(x => x.width && x.height)
        }
        const check = (test, msg) => {
          if (!test) fail.push(msg)
        }
        if (first) {
          for (const row of document.querySelectorAll('.bench .figure')) {
            const title = row.querySelector('span'),
              bar = box(row.querySelector('.gauge')),
              value = box(row.querySelector('em'))
            check(
              text(title).every(
                r =>
                  r.right <= value.left + 1 && (r.bottom <= bar.top + 1 || r.right <= bar.left + 1),
              ),
              'spec ' + title.textContent,
            )
            check(value.right <= box(row).right + 2, 'value')
          }
          for (const el of document.querySelectorAll('.rover-rack .gear b'))
            check(el.scrollWidth <= el.clientWidth + 2, 'model ' + el.textContent)
          const title = document.querySelector('.rover-welcome h2')
          check(
            text(title).every(r => r.right <= box(document.querySelector('#funds')).left + 2),
            'first title',
          )
          const buy = box(document.querySelector('[data-act="kind-buy"]'))
          check(buy.bottom <= innerHeight && buy.top >= 0 && buy.height >= 40, 'buy')
        } else {
          const mark = document.querySelector('.wordmark'),
            go = box(document.querySelector('.race-now'))
          check(mark.hidden || box(mark).bottom <= go.top + 1, 'logo')
          for (const action of document.querySelectorAll(
            '.grid-start .side,.home-day>b,.grid-start .door>b,.race-setup span',
          )) {
            const r = box(action)
            check(
              text(action).every(t => t.left >= r.left - 2 && t.right <= r.right + 2),
              'title ' + action.textContent,
            )
          }
          const track = document.querySelector('[data-track-name]'),
            count = document.querySelector('[data-bot-count]')
          const name = track.textContent
          track.textContent = 'Long causeway around New Year Isle'
          check(
            box(track).right <= box(count).left + 1 &&
              box(count).right <= go.right + 1 &&
              count.textContent.includes('20'),
            'bots',
          )
          track.textContent = name
        }
        return fail
      }, first)
      if (bad.length) issues.push([first ? 'first' : 'menu', code, width, bad])
      if (bad.length || (['ru', 'kk', 'ja', 'zh-Hans'].includes(code) && width !== 390))
        await shot((first ? 'rover-' : 'menu-') + code + '-' + width)
    }
  }
  await page.evaluate(() => rally.pack.language.setLanguage('auto'))
  await language('ja', 'telegram')
}
function community() {
  const store = server.records
  const user = store.create(hashOf('loopback-course-owner'), 'North', 0)
  const sketch = { ...begin(0), name: 'Local ridge' }
  const plan = { ...planOf(sketch), code: encode(sketch) }
  const id = store.publish({
    player: user.id,
    name: plan.name,
    plan,
    length: plan.line.length / 2,
    region: plan.region,
    theme: plan.theme,
    description: 'A short practice loop.',
  })
  store.record({
    player: user.id,
    track: id,
    kind: 'lap',
    laps: 1,
    time: 19.879,
    loadout: { kind: 'pip' },
    inputs: new Uint8Array([1, 2, 3]),
  })
  return 'map_' + id + '_' + user.tag
}
try {
  if (shots) await mkdir(shots, { recursive: true })
  server = await preview({ site: flag('from'), lab: true, telegram })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  page = await device()
  at('browser garage')
  await page.goto(server.url)
  await firstDrive(page, 'courier')
  await page.waitForFunction(() => window.rally?.pack.net.state.link === 'on')
  await page.evaluate(() => {
    rally.hold = true
    localStorage.setItem(
      'rover-rally-drivers-1',
      JSON.stringify({ active: 'first', ids: ['first', 'f'.repeat(32)] }),
    )
    localStorage.setItem(
      'rover-rally.garage.2--' + 'f'.repeat(32),
      JSON.stringify({ name: 'Backup', credits: 260 }),
    )
    localStorage.setItem(
      'rover-rally-pack-2--' + 'f'.repeat(32),
      JSON.stringify({ xp: 311, seen: { name: true } }),
    )
    localStorage.setItem('other-app', 'unrelated')
  })
  const regular = await fingerprint()
  const first = ticket('1001')
  at('no proof and no guest fallback')
  await open('', null)
  await open('invalid', null)
  assert.deepEqual(await fingerprint(), regular)
  at('fresh mini, ignores unsigned room')
  await open(first, 'rover', '&room=ZZZZZ&tgWebAppStartParam=room_ZZZZZ')
  assert.equal((await profile()).owned, 0)
  assert.equal(events.begin ?? 0, 0)
  await language('ja', 'telegram')
  assert.deepEqual(translations, ['ja'])
  await shot('first')
  await labels(true)
  at('starter confirmation')
  await press('kind-pick:pip')
  await page.context().setOffline(true)
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await press('kind-buy')
  await page.waitForFunction(
    () =>
      !!document.querySelector('.mini-loading:not([hidden])') &&
      document.querySelector('#ui').inert,
  )
  assert.equal(events.begin ?? 0, 0)
  await page.context().setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await ready('home')
  const start = await profile()
  assert.equal(start.kind, 'pip')
  assert.equal(start.name, 'Racer')
  assert.equal(start.credits, 60)
  assert.ok(start.rev > 0)
  assert.equal(events.begin, 1)
  assert.deepEqual(await fingerprint(), regular)
  await shot('home')
  await labels(false)
  at('rotate with game and platform insets')
  await rotated()
  at('profile and native back')
  await press('player')
  await ready('player')
  await press('mini-data')
  await page.locator('.account-sheet[open]').waitFor()
  assert.equal(
    await page
      .locator('[data-slot],[data-account=send],[data-account=receive],[data-account=backup]')
      .count(),
    0,
  )
  await shot('data')
  await turn()
  await page.locator('.account-sheet').waitFor({ state: 'detached' })
  await turn()
  await ready('home')
  at('first race is authenticated')
  await drive()
  const saved = await profile()
  assert.ok(saved.records > 0 && saved.credits > 60 && saved.rev > start.rev)
  at('same signed launch can resume in this WebView')
  await open(first, 'home')
  await sameProfile(saved)
  at('manual language survives reload; no stored launch opens the wrong player')
  await language('ja', 'telegram')
  await page.evaluate(() => rally.pack.language.setLanguage('ru'))
  await language('ru', 'manual')
  await page.reload()
  await page.locator('.mini-loading a:not([hidden])').waitFor()
  assert.ok(await page.evaluate(() => !window.rally && !window.RoverTelegram && !location.hash))
  await shot('reload')
  await open(ticket('1001', '', 'zh-CN'), 'home')
  await language('ru', 'manual')
  await sameProfile(saved)
  await shot('manual-ru')
  await page.evaluate(() => rally.pack.language.setLanguage('auto'))
  await language('zh-Hans', 'telegram')
  await shot('auto-zh')
  at('second Telegram account has a new garage')
  await open(ticket('2002', '', 'kk-KZ'), 'rover')
  await language('kk', 'telegram')
  await shot('first-kk')
  await press('kind-buy')
  await ready('home')
  const second = await profile()
  assert.notEqual(second.id, start.id)
  assert.equal(second.records, 0)
  assert.equal(second.kind, 'courier')
  assert.deepEqual(await fingerprint(), regular)
  at('signed room preview')
  const room = await privateRace()
  await open(ticket('1001', 'room_' + room, 'xx-ZZ'), 'online')
  await language('en', 'browser')
  assert.ok((await page.locator('#ticket').inputValue()) === room)
  assert.equal(await page.evaluate(() => rally.pack.net.room), null)
  await sameProfile(saved)
  await press('join')
  await ready('lobby')
  await page.waitForFunction(
    () => rally.pack.net.room?.private && rally.pack.net.room.players.length === 2,
  )
  await press('room-qr')
  const goodLink = await page.evaluate(
    code =>
      document.querySelector('.invite-link')?.value ===
      'https://t.me/rovers_game?startapp=room_' + code,
    room,
  )
  assert.ok(goodLink)
  await turn()
  host.close()
  at('original browser profiles survive both Mini App accounts')
  await page.goto(server.url)
  await ready('home')
  assert.equal((await profile()).kind, 'courier')
  await press('player')
  await press('keys')
  await page.locator('.account-sheet').waitFor()
  assert.equal(await page.locator('[data-slot]').count(), 1)
  at('migrate and reopen pre-fleet browser profile after both Mini App sessions')
  await page.locator('[data-slot]').click()
  await page.waitForFunction(
    () => window.rally?.screen === 'home' && rally.profile.name === 'Backup',
  )
  const backup = await profile()
  assert.equal(backup.credits, 260)
  assert.equal(backup.level, 311)
  assert.equal(backup.owned, 9)
  await page.reload()
  await page.waitForFunction(
    () => window.rally?.screen === 'home' && rally.profile.name === 'Backup',
  )
  await open(ticket('1001'), 'home')
  await sameProfile(saved)
  await page.goto(server.url)
  await ready('home')
  assert.equal((await profile()).name, 'Backup')
  assert.equal((await profile()).owned, 9)
  await page.context().close()
  page = await device(false)
  at('launch cannot be copied to a new WebView')
  await open(first, null)
  at('authenticated second device restores existing garage and lap')
  await open(ticket('1001'), 'home')
  await sameProfile(saved)
  assert.equal(events.begin, 2)
  at('signed map with challenge')
  await open(ticket('1001', community()), 'built')
  await page.getByText('Local ridge').first().waitFor()
  await press('built-goal:challenge')
  await page.locator('[data-act="built-goal:challenge"][aria-pressed="true"]').waitFor()
  await shot('map')
  at('explicit account deletion')
  await open(ticket('2002'), 'home')
  await press('player')
  await press('mini-data')
  await page.locator('.account-sheet summary').click()
  await click('review-erase')
  assert.ok(await page.locator('[data-account=erase]').isDisabled())
  await page.locator('#acct-delete').fill('0')
  assert.ok(await page.locator('[data-account=erase]').isDisabled())
  await page.evaluate(() => {
    const field = document.querySelector('#acct-delete')
    field.value = rally.pack.net.me.tag
    field.dispatchEvent(new Event('input'))
  })
  await click('erase')
  await page.locator('.mini-loading[data-closed=deleted]').waitFor()
  assert.equal(server.records.byId(second.id), null)
  await open(ticket('2002'), 'rover')
  assert.notEqual((await profile()).id, second.id)
  assert.equal((await profile()).owned, 0)
  await open(ticket('1001'), 'home')
  await sameProfile(saved)
  if (flag('release')) {
    at('local minified release, original CSP')
    const original = await readFile(join(flag('release'), 'index.html'), 'utf8')
    assert.ok(original.includes(PRINT) && original.split(SERVER).length === 3)
    assert.equal(scriptPolicy(original) === original, true)
    const body = scriptPolicy(original.replaceAll(SERVER, server.socket))
    await page.route(server.url + '?mini=telegram*', route =>
      route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }),
    )
    const sample = ticket('1001')
    await page.goto(
      server.url +
        '?mini=telegram&case=release#tgWebAppVersion=8.1&tgWebAppData=' +
        encodeURIComponent(sample),
    )
    await page.locator('.race-now').waitFor()
    await page.locator('.mini-loading').waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.documentElement.lang === 'ja')
    assert.equal(
      await page.evaluate(() => !window.rally && !location.hash && !!window.RoverPack),
      true,
    )
    await press('player')
    await press('mini-data')
    await page.locator('.account-sheet').waitFor()
    await shot('release')
  }
  if (issues.length) console.log('Labels', JSON.stringify(issues).slice(0, 3600))
  assert.equal(issues.length, 0)
  assert.equal(foreign + errors, 0)
  for (const k of ['transfer', 'recover', 'recovery', 'legacyDevice'])
    assert.equal(events[k] ?? 0, 0)
  console.log(
    apple ? 'WebKit' : 'Chromium',
    'Mini App isolation, restore, starter, map, room, deletion OK',
    events,
  )
} catch (e) {
  failed = true
  const state = await page
    ?.evaluate(() => ({
      screen: document.documentElement.dataset.screen,
      gate: !!document.querySelector('.mini-loading:not([hidden])'),
      failed: !!document.querySelector('.mini-loading button:not([hidden])'),
      link: window.rally?.pack?.net?.state.link,
      sync: window.rally?.pack?.sync?.status,
    }))
    .catch(() => null)
  console.error(
    'Mini App check failed at',
    stage,
    e?.name,
    'state',
    state,
    'errors',
    errors,
    'traffic',
    events,
  )
} finally {
  host?.close()
  await browser?.close()
  await server?.close()
}
if (failed) process.exitCode = 1
