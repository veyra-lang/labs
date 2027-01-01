// node tools/rover-steam-test.mjs --from=site [--webkit] [--shots=folder]
// The game uses a real, isolated loopback server. A test-only desktop
// preload stands in for the OS client. Never contact a platform or log a
// token, login response, ticket, user name, room code or private message.
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { WebSocket } from 'ws'
import { scriptPolicy } from '../web/rover-pack/app/integrity.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'
import { link } from '../web/rover-pack/link.mjs'
import { firstDrive } from './rover-start.mjs'
import { driveFinish } from './rover-drive-browser.mjs'
import { preview } from './rover-preview.mjs'

const arg = name => process.argv.find(v => v.startsWith('--' + name + '='))?.slice(name.length + 3)
const apple = process.argv.includes('--webkit'),
  shots = arg('shots')
const tickets = new Map()
const people = ['76561198000000002', '76561198000000003']
let user = 0,
  launchCode = '',
  stage = 'build',
  browser,
  server,
  page,
  host,
  original,
  packaged
let failures = 0,
  sockets = 0,
  foreign = 0,
  logins = 0
const at = name => {
  stage = name
  console.log(name)
}
const shot = async name => {
  if (shots)
    await page.screenshot({
      path: shots + '/' + name + '.jpg',
      quality: 88,
      mask: [page.locator('.room-code .code')],
      maskColor: '#1a232a',
    })
}
const act = key =>
  page
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .click()
const screen = name =>
  page.waitForFunction(
    s => window.rally?.screen === s && !document.querySelector('.mini-loading:not([hidden])'),
    name,
  )
const wait = fn => page.waitForFunction(fn, null, { polling: 80 })
const waitCount = (name, value) =>
  page.waitForFunction(
    ([name, value]) => window.shell.calls.filter(n => n === name).length === value,
    [name, value],
  )
const state = () =>
  page.evaluate(() => ({
    id: rally.pack.net.me?.id,
    model: rally.pack.garage.kind,
    credits: rally.profile.credits,
    xp: rally.pack.profile.xp,
    best: rally.pack.profile.laps[0] || 0,
    count: rally.pack.garage.list.length,
  }))
const steam = {
  async authenticate(ticket) {
    const id = tickets.get(ticket)
    if (!id) return null
    tickets.delete(ticket)
    return {
      id,
      stamp: createHash('sha256').update(ticket).digest('hex'),
      expires: Date.now() + 240000,
    }
  },
}
async function grant(print, rules) {
  if (print !== PRINT || rules !== RULES || ++logins > 16) return { ok: false }
  const ticket = randomBytes(32).toString('hex')
  tickets.set(ticket, people[user])
  return new Promise(resolve => {
    const ws = new WebSocket(server.socket, { origin: 'rover://app' })
    const timer = setTimeout(() => done(null), 7000)
    function done(body) {
      clearTimeout(timer)
      ws.removeAllListeners('message')
      ws.close()
      tickets.delete(ticket)
      resolve(
        body
          ? Object.freeze({ ...body, ok: true, language: 'ru-RU', start: launchCode })
          : { ok: false },
      )
    }
    const put = msg => ws.send(JSON.stringify(msg))
    ws.on('message', data => {
      const m = JSON.parse(data)
      if (m.op === 'hello') put({ op: 'speak', protocol: 2, print, rules })
      else if (m.op === 'ready' && m.features.steam)
        put({ op: 'ask', what: 'steam', id: 1, ticket, bind: randomBytes(16).toString('hex') })
      else if (m.op === 'answer') done(m.body)
      else if (m.op === 'error' || m.op === 'ready') done(null)
    })
    ws.once('error', () => done(null))
  })
}
async function privateRoom() {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error()), 5000)
    host = link({
      url: server.socket,
      print: PRINT,
      player: { name: 'Orbit', loadout: { kind: 'courier' } },
      key: randomBytes(32).toString('base64url'),
      socket: url => new WebSocket(url, { origin: server.origin }),
      onState: r => {
        if (r.status === 'lobby' && r.code) {
          clearTimeout(timer)
          resolve(r.code)
        }
      },
    })
    host.create({ track: 1, laps: 1, fill: false, equal: false, listed: false })
  })
}
async function device() {
  const p = await browser.newPage({
    viewport: { width: 1180, height: 708 },
    locale: 'en-US',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(23000)
  p.on('pageerror', () => failures++)
  p.on('websocket', ws => {
    if (ws.url() !== server.socket) foreign++
    if (++sockets > 30 || foreign) void p.close()
  })
  await p.route('**/*', route => {
    const address = route.request().url()
    if (!address.startsWith(server.origin + '/') && !/^(data|blob):/.test(address)) {
      foreign++
      return route.abort()
    }
    if (address.startsWith(server.url + '?shell=')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: address.endsWith('=browser') ? original : packaged,
      })
    }
    return route.continue()
  })
  await p.exposeFunction('fixtureGrant', grant)
  await p.addInitScript(() => {
    const kind = new URLSearchParams(location.search).get('shell')
    if (!kind) return
    const s = (window.shell = { calls: [], presence: [], awards: [], overlay: true })
    if (kind === 'missing') return
    if (kind === 'preview') {
      window.RoverLocalPreview = true
      return
    }
    window.RoverSteam = Object.freeze({
      login: async (print, rules) => {
        s.calls.push('login')
        if (kind === 'denied') return { ok: false, why: 'unavailable' }
        const grant = await window.fixtureGrant(print, rules)
        return Object.freeze(kind === 'wrong' ? { ...grant, platform: 'telegram' } : grant)
      },
      friends: async () => {
        s.calls.push('friends')
        return s.overlay
      },
      invite: async code => {
        if (code !== window.rally?.pack.net.room?.code) throw Error()
        s.calls.push('invite')
        return s.overlay
      },
      presence: async (state, room = '') => {
        const correct = !room || room === window.rally?.pack.net.room?.code
        s.presence.push({ state, shared: !!room, correct })
        return true
      },
      achieve: async id => {
        const valid = window.rally.pack.net.me?.steamAchievements.includes(id) ?? false
        s.awards.push({ id, valid })
        return true
      },
      onInvite: fn => {
        s.fire = fn
        return () => delete s.fire
      },
    })
  })
  return p
}
async function start(mode = 'steam', where = 'home') {
  await page.goto(server.url + '?shell=' + mode)
  if (where === 'blocked') {
    await page.waitForFunction(
      () =>
        !window.rally && document.querySelector('.mini-loading p')?.textContent.includes('Steam'),
    )
    assert.equal(await page.locator('.mini-loading a:visible').count(), 0)
    return
  }
  await screen(where)
  await page.evaluate(() => {
    rally.hold = true
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
  })
  if (mode !== 'steam') return
  const safe = await page.evaluate(() => {
    const me = rally.pack.net.me
    return (
      me.mini &&
      me.platform === 'steam' &&
      shell.calls.filter(n => n === 'login').length === 1 &&
      !window.RoverTelegram &&
      !window.ROVER_MINI &&
      !document.querySelector('[data-act=keys],[data-account=send],[data-act=starter-restore]') &&
      !rally.pack.net.state.features.transfers &&
      ![localStorage, sessionStorage].some(store =>
        Object.keys(store).some(
          k => store.getItem(k)?.includes('st2_') || k.includes('rover-rally-key--steam-'),
        ),
      ) &&
      Object.keys(localStorage).some(k => k.endsWith('--steam-' + me.id + '-' + me.tag))
    )
  })
  assert.ok(safe)
}
async function live(state, shared = false) {
  await page.waitForFunction(
    ([state, shared]) => {
      const last = shell.presence.at(-1)
      return last?.state === state && last.shared === shared && last.correct
    },
    [state, shared],
  )
}
async function leave() {
  await act('leave-net')
  await wait(() => !rally.pack.net.room)
  await live('menu')
  await page.evaluate(() => rally.go('home'))
  await screen('home')
}

try {
  if (shots) await mkdir(shots, { recursive: true })
  server = await preview({ site: arg('from'), lab: true, steam })
  const u = new URL(server.url)
  assert.equal(u.hostname, '127.0.0.1')
  original = await (await fetch(server.url)).text()
  // Stock desktop browsers cannot register a custom URL scheme. Substitute
  // the origin value in the temporary lab response only. The shipping page
  // has no query option or other switch for accepting a desktop session.
  const entry = 'desktopMode(location, globalThis)'
  assert.equal(original.split(entry).length, 2)
  packaged = scriptPolicy(
    original.replace(entry, 'desktopMode({protocol:"rover:",hostname:"app"},globalThis)'),
  )
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  page = await device()
  at('Browser ignores a desktop bridge')
  await start('browser', 'name')
  await firstDrive(page, 'rookie')
  await screen('home')
  assert.equal(await page.evaluate(() => shell.calls.length), 0)
  const ordinary = await state()
  at('Offline preview is local, isolated and never opens a socket')
  const before = sockets
  await start('preview', 'name')
  await firstDrive(page, 'loaf')
  assert.equal((await state()).model, 'loaf')
  assert.equal(sockets, before)
  assert.equal(await page.locator('[data-act=keys],[data-act=mini-data]').count(), 0)
  at('Missing and denied clients cannot become browser profiles')
  for (const mode of ['missing', 'denied', 'wrong']) await start(mode, 'blocked')
  assert.equal(sockets, before)
  await shot('blocked')
  at('Authorized starter and language')
  await start('steam', 'rover')
  await wait(
    () =>
      rally.pack.language.state.language === 'ru' && rally.pack.language.state.source === 'steam',
  )
  assert.equal((await state()).count, 0)
  await firstDrive(page, 'pip')
  await live('menu')
  const starter = await state()
  assert.equal(starter.credits, 60)
  assert.equal(await page.evaluate(() => rally.profile.name), 'Racer')
  await shot('home')
  await page.evaluate(() => rally.pack.language.setLanguage('en'))
  await start()
  await wait(
    () =>
      rally.pack.language.state.source === 'manual' && rally.pack.language.state.language === 'en',
  )
  await page.evaluate(() => rally.pack.language.setLanguage('auto'))
  await wait(() => rally.pack.language.state.source === 'steam')
  at('Native friends and profile controls')
  await act('player')
  await act('mini-data')
  assert.equal(await page.locator('.account-sheet h2').textContent(), 'Steam')
  assert.equal(
    await page.locator('[data-account=send],[data-account=receive],[data-slot]').count(),
    0,
  )
  await page.locator('[data-account=close]').click()
  await act('inbox')
  await act('steam-friends')
  await waitCount('friends', 1)
  await shot('friends')
  await page.evaluate(() => rally.go('home'))
  await act('garage')
  await live('garage')
  await page.evaluate(() => rally.go('home'))
  await live('menu')
  at('Private lobby needs explicit invitation and revokes presence on leave')
  await act('online')
  await act('create')
  await act('room-set:listed:1')
  await wait(() => rally.pack.net.room?.set.listed === true)
  await act('room-invite')
  assert.equal(await page.locator('[data-steam-invite]').count(), 0)
  await page.locator('[data-close-invite]').click()
  await act('room-set:listed:1')
  await wait(() => rally.pack.net.room?.set.listed === false)
  await act('room-invite')
  await live('room')
  assert.ok(await page.evaluate(() => shell.presence.every(x => !x.shared)))
  await shot('picker')
  await page.evaluate(() => (shell.overlay = false))
  await page.locator('[data-steam-invite]').click()
  await waitCount('invite', 1)
  assert.ok(await page.evaluate(() => !shell.presence.at(-1).shared))
  await page.evaluate(() => (shell.overlay = true))
  await page.locator('[data-steam-invite]').click()
  await waitCount('invite', 2)
  await live('room', true)
  await leave()
  assert.ok(await page.evaluate(() => shell.presence.every(x => x.correct)))
  at('Defer and deduplicate invitations during driving')
  const room = await privateRoom()
  await page.evaluate(() => rally.go('track:0'))
  await act('start')
  await screen('race')
  await live('racing')
  await page.evaluate(code => {
    shell.fire('wrong')
    shell.fire(code)
    shell.fire(code)
  }, room)
  assert.equal(await page.locator('.friend-invite').count(), 0)
  assert.equal(await page.evaluate(() => shell.awards.length), 0)
  const lap = await driveFinish(page)
  assert.ok(lap.finished > 0 && lap.earned > 0)
  await screen('award')
  await live('results')
  await page.evaluate(() => rally.go('home'))
  await live('menu')
  await wait(
    () => rally.pack.sync.status === 'Synced' && shell.awards.some(a => a.id === 'FIRST_FINISH'),
  )
  const earned = await state()
  assert.ok(earned.credits > starter.credits && earned.xp > 0 && earned.best > 0)
  assert.ok(
    await page.evaluate(() => {
      const granted = rally.pack.net.me.steamAchievements
      return (
        shell.awards.every(a => a.valid) &&
        granted.includes('FIRST_MEDAL') &&
        granted.length === shell.awards.length &&
        new Set(shell.awards.map(a => a.id)).size === granted.length
      )
    }),
  )
  await page.locator('[data-rsvp=accept]').waitFor()
  await wait(() =>
    document.querySelector('.friend-invite small')?.textContent.includes('Код комнаты'),
  )
  assert.equal(await page.locator('.friend-invite').count(), 1)
  assert.equal(await page.evaluate(() => !!rally.pack.net.room), false)
  await page.locator('[data-rsvp=accept]').click()
  await wait(() => rally.pack.net.room?.players.length === 2)
  await live('room')
  await leave()
  await page.evaluate(code => shell.fire(code), room)
  await page.locator('[data-rsvp=decline]').click()
  assert.equal(await page.evaluate(() => !!rally.pack.net.room), false)
  at('Second platform user and browser data remain separate')
  user = 1
  await start('steam', 'rover')
  assert.equal((await state()).count, 0)
  await firstDrive(page, 'courier')
  assert.notEqual((await state()).id, earned.id)
  assert.equal((await state()).best, 0)
  assert.equal(await page.evaluate(() => shell.awards.length), 0)
  await start('browser')
  assert.equal((await state()).model, ordinary.model)
  await start('preview')
  assert.equal((await state()).model, 'loaf')
  await page.context().close()
  page = await device()
  user = 0
  at('Fresh device restores the same career and requests confirmation for a startup invitation')
  launchCode = 'room_' + room
  await start('steam', 'online')
  assert.ok((await page.locator('#ticket').inputValue()) === room)
  assert.equal(await page.evaluate(() => !!rally.pack.net.room), false)
  assert.deepEqual(await state(), earned)
  assert.equal(failures + foreign, 0)
  console.log(
    apple ? 'WebKit' : 'Chromium',
    'desktop launch, language, isolated saves, invitations, presence and verified awards passed',
  )
} catch (e) {
  const status = await page
    ?.evaluate(() => ({
      screen: document.documentElement.dataset.screen,
      network: window.rally?.pack?.net?.state.link,
      connected: window.rally?.pack?.net?.me?.platform,
      sync: window.rally?.pack?.sync?.status,
      native: window.shell?.presence.at(-1)?.state,
      events: window.shell?.calls.length,
      awards: window.shell?.awards.length,
    }))
    .catch(() => null)
  console.error(
    'Desktop check failed at',
    stage,
    e.name,
    e.stack?.match(/rover-steam-test\.mjs[:\d]+/)?.[0],
    status,
  )
  process.exitCode = 1
} finally {
  host?.close()
  await browser?.close()
  await server?.close()
}
