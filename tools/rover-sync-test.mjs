// node tools/rover-sync-test.mjs --from=site [--webkit] [--diagnose]
// A disposable loopback server and two independent storage partitions.
// Never print Playwright errors, frames, private links, credentials or codes.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { preview } from './rover-preview.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { item, empty } from '../web/rover-pack/shop.mjs'

const site = process.argv.find(x => x.startsWith('--from='))?.slice(7)
const apple = process.argv.includes('--webkit')
const timeout = 30000
const watchdog = 180
const calls = {}
let browser,
  server,
  phone,
  desk,
  pilot,
  errors = 0,
  sockets = 0,
  foreign = 0,
  malformed = 0,
  issued = 0
let step = 'build a local game'
const diagnostic = process.argv.includes('--diagnose')
const at = where => {
  step = where
  if (diagnostic) console.log(step, count())
}
const select = (p, k, v) => p.locator(`[data-${k}="${v}"]:visible`).first()
const press = (p, k, v) => select(p, k, v)[p === phone ? 'tap' : 'click']()
const act = (p, k) => press(p, 'act', k)
const account = (p, k) => press(p, 'account', k)
const screen = (p, name) => p.waitForFunction(name => window.rally?.screen === name, name)
const online = p =>
  p.waitForFunction(() => {
    const q = window.rally?.pack
    return (
      q?.net?.state.link === 'on' && q.net.state.features.progress && q.net.state.features.transfers
    )
  })
// Use the actual physics and network; skip decorative frames between
// inputs so that two concurrent browser contexts stay light on the GPU.
const idle = p =>
  p.evaluate(() => {
    rally.hold = true
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
  })
const accounts = async p => {
  await act(p, 'player')
  await act(p, 'keys')
  await p.locator('.account-sheet').waitFor()
}
const local = async p =>
  p.evaluate(() => {
    const q = rally.pack,
      g = q.garage,
      s = q.sync
    return {
      name: q.net?.me?.name ?? rally.profile.name,
      credits: rally.profile.credits,
      xp: q.profile.xp,
      model: g.kind,
      label: g.name,
      quantity: g.list.length,
      part: g.own.build.turbine,
      owned: g.own.lines.turbine ?? 0,
      skin: g.own.skin,
      art: !!g.own.art,
      laps: q.profile.laps[0] ?? 0,
      races: q.profile.stats.races,
      jobs: q.profile.jobs,
      effects: rally.profile.settings.quality,
      control: rally.profile.settings.touch,
      stick: q.profile.touch.stick,
      local: localStorage.getItem('other-app'),
      linked: !!s?.linked,
      revision: s?.revision ?? 0,
      pending: s?.pending ?? 0,
      backup: !!s?.backup,
    }
  })
const count = () => Object.values(calls).reduce((total, n) => total + n, 0)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function idleNetwork(ms) {
  // Let the initial presence event or a slot's pageshow settle. The actual
  // quiet interval must send no more progress frames or reconnects. Normal
  // lobby pings and broadcasts are not progress operations.
  await pause(800)
  const before = { requests: count(), sockets }
  await pause(ms)
  assert.equal(count(), before.requests)
  assert.equal(sockets, before.sockets)
  return ms
}
const devices = () => server.records.db.prepare('SELECT count(*) n FROM keys').get().n
const cloud = () => server.records.db.prepare('SELECT count(*) n FROM careers').get().n
const identity = name =>
  server.records.db.prepare('SELECT id,rating,rated FROM players WHERE name=?').get(name)
const receipts = player =>
  server.records.db
    .prepare('SELECT COUNT(*) AS actions,COUNT(proof) AS races FROM career_receipts WHERE player=?')
    .get(player)
const best = player =>
  server.records.board({ player, track: 0, kind: 'lap', span: 'all', limit: 10, offset: 0 }).me
    ?.time
async function onBoard(player, lap) {
  const until = Date.now() + 6000
  while (!best(player) && Date.now() < until) await pause(120)
  assert.equal(Math.round(best(player) * 1000) / 1000, lap)
}
const waitForSync = (p, { minimum = 1, credits, art } = {}) =>
  p.waitForFunction(
    ({ minimum, credits, art }) => {
      const sync = window.rally?.pack?.sync
      return (
        sync?.linked &&
        sync.revision >= minimum &&
        !sync.pending &&
        sync.status === 'Synced' &&
        (credits === undefined || rally.profile.credits === credits) &&
        (art === undefined || !!rally.pack.garage.own.art === art)
      )
    },
    { minimum, credits, art },
    { timeout, polling: 120 },
  )
async function device(name, mobile) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 744 } : { width: 1060, height: 646 },
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  const p = await context.newPage()
  if (mobile) phone = p
  else desk = p
  p.setDefaultTimeout(timeout)
  p.on('pageerror', () => errors++)
  p.on('websocket', ws => {
    sockets++
    if (ws.url() !== server.socket) foreign++
    // A protocol error once caused an immediate disconnect and automatic
    // retry of the same malformed frame. Stop the pair before it can loop.
    if (sockets > 14 || foreign) void context.close().catch(() => {})
    ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !payload.includes('"what"')) return
      let packet
      try {
        packet = JSON.parse(payload)
      } catch {
        return
      }
      if (packet.what === 'transfer' && packet.task === 'begin') issued++
      if (packet.what !== 'progress') return
      if (packet.op !== 'ask') malformed++
      const key = ['head', 'start', 'push', 'pull', 'action', 'begin', 'publish', 'read'].includes(
        packet.task,
      )
        ? packet.task
        : 'other'
      calls[key] = (calls[key] ?? 0) + 1
      if (malformed || count() > watchdog || calls.head > 56) void context.close().catch(() => {})
    })
  })
  await p.goto(server.url)
  at(mobile ? 'first phone drive' : 'first desktop drive')
  await firstDrive(p, mobile ? 'courier' : 'loaf')
  at(mobile ? 'phone feature negotiation' : 'desktop feature negotiation')
  await online(p)
  await idle(p)
  at(mobile ? 'phone identity' : 'desktop identity')
  await p.evaluate(
    async ({ name, mobile }) => {
      const q = rally.pack
      await q.fuel()
      await q.net.rename(name)
      rally.profile.name = name
      rally.profile.settings.touch = mobile
      rally.profile.settings.quality = mobile ? 0 : 1
      q.profile.chase = 'none'
      localStorage.setItem('other-app', name)
      if (!q.garage.rename(q.garage.current, mobile ? 'Sun runner' : 'Pine runner')) throw Error()
      q.save()
    },
    { name, mobile },
  )
  at(mobile ? 'phone identity update' : 'desktop identity update')
  await p.waitForFunction(name => rally.pack.net.me?.name === name && rally.pack.net.me.tag, name)
  return p
}
async function pair(a, b) {
  at('issue one code on phone')
  await accounts(a)
  await account(a, 'send')
  await select(a, 'account', 'show').waitFor()
  assert.equal(await a.locator('[data-reveal] input').count(), 0)
  await account(a, 'show')
  const value = await a.locator('[data-reveal] input').inputValue()
  assert.equal(value.length, 24)
  assert.equal(await a.locator('[data-reveal] figure svg').count(), 1)
  await account(a, 'show')
  at('confirm desktop import')
  await accounts(b)
  await account(b, 'receive')
  await b.locator('#acct-code').fill(value)
  await b.locator('.account-sheet form button').click()
  await account(b, 'import')
  await restored(b, 'Nova')
  await account(a, 'close')
  await a.evaluate(() => rally.pack.home())
  await screen(a, 'home')
  assert.equal(await b.evaluate(() => !location.hash), true)
  await Promise.all([waitForSync(a), waitForSync(b)])
}
async function restored(p, name) {
  await p.waitForFunction(
    name => window.rally?.screen === 'home' && rally.pack.net.me?.name === name,
    name,
  )
  await idle(p)
  await online(p)
}
async function switchTo(p, name) {
  await accounts(p)
  assert.equal(await p.locator('[data-slot]').count(), 1)
  await p.locator('[data-slot]').click()
  await restored(p, name)
}
async function home(p) {
  await p.evaluate(() => rally.go('home'))
  await screen(p, 'home')
}
async function race(p, solo) {
  const before = await local(p)
  if (solo) {
    await act(p, 'race-setup')
    await screen(p, 'solo')
    await p.locator('[data-solo=count]').fill('2')
    await p.locator('[data-solo=count]').blur()
    await p.locator('[data-solo=laps]').selectOption('1')
    await act(p, 'solo-go')
  } else {
    await p.evaluate(() => rally.go('track:0'))
    await act(p, 'start')
  }
  await screen(p, 'race')
  // Generate steering inputs in the page. This is the same finish path as
  // a player, with no credit, XP, receipt, time or server-row injection.
  const make = await p.evaluateHandle(pilot)
  const r = await p.evaluate(make => {
    const r = rally.race
    const drive = make(r.track, r.local.actual, { skill: 2 })
    r.countdown = 0
    rally.bot = (_, encode) => encode(drive(0))
    let frames = 0
    while (frames++ < 2200 && !r.local.drive(0.1, () => ({}))) {}
    rally.frame(0.02)
    rally.bot = false
    return {
      mode: r.run?.mode,
      count: r.players.length,
      finished: r.run?.finished,
      earned: r.reward?.credits,
    }
  }, make)
  await make.dispose()
  assert.equal(r.mode, solo ? 'bots' : 'trial')
  assert.equal(r.count, solo ? 3 : 1)
  assert.ok(r.finished > 0 && r.earned > 0)
  await screen(p, 'award')
  const after = await local(p)
  assert.equal(after.credits, before.credits + r.earned)
  assert.ok(after.xp > before.xp)
  await home(p)
  return after
}
async function library(p) {
  return p.evaluate(async () => {
    const { paint3d, editor, garage } = rally.pack
    const designs = await paint3d.list()
    const pics = await paint3d.store.all()
    const art = garage.own.art && (await paint3d.load(garage.own.art))
    return [
      designs.length,
      pics.length,
      editor.list().length,
      art?.id === rally.profile.selected,
      art?.design?.bare === true &&
        art.design.items[0]?.id === '#' + pics[0]?.key &&
        !!art?.pics[pics[0]?.key],
    ]
  })
}
async function turbine(p, level) {
  await act(p, 'bench-pick:turbine:' + level)
  await act(p, 'bench-do')
  await p.waitForFunction(level => rally.pack.garage.own.build.turbine === level, level)
}

async function paint(p) {
  await p.evaluate(async sketch => {
    const { paint3d, garage, editor } = rally.pack
    editor.shelf.keep(editor.shelf.make(sketch))
    const image = document.createElement('canvas')
    image.width = image.height = 240
    const ctx = image.getContext('2d')
    ctx.fillStyle = '#171822'
    ctx.fillRect(0, 0, 240, 240)
    ctx.fillStyle = '#98ed31'
    ctx.fillRect(20, 80, 200, 50)
    const sticker = await paint3d.store.add(image, { name: 'Team stripe', sticker: true })
    const design = {
      bare: true,
      items: [{ id: '#' + sticker.key, side: 'left', x: 0.3, y: 0.46, size: 0.32, turn: -15 }],
    }
    const art = await paint3d.store.keep(
      null,
      design,
      { [sticker.key]: sticker.image },
      image.toDataURL('image/webp'),
    )
    if (!art.kept) throw Error()
    await paint3d.wear(art.id)
    if (!garage.keep()) throw Error()
  }, begin(0))
}
async function checkSynced(source, target, expected, minimum) {
  // Receiving the wallet event can precede receiving the matching file
  // manifest. Follow the completed writer's revision on the other device.
  const expectedSave = { credits: expected.credits, art: expected.art }
  await waitForSync(source, { minimum, ...expectedSave })
  const written = await local(source)
  await waitForSync(target, { minimum: written.revision, ...expectedSave })
  const [a, b] = await Promise.all([local(source), local(target)])
  for (const row of [a, b]) {
    for (const k of [
      'name',
      'credits',
      'xp',
      'part',
      'owned',
      'model',
      'label',
      'skin',
      'quantity',
      'races',
      'laps',
      'jobs',
      'art',
    ])
      assert.deepEqual(row[k], expected[k], k)
    assert.equal(row.pending, 0)
    assert.equal(row.backup, false)
  }
  assert.equal(a.revision, b.revision)
  return a.revision
}
try {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../web/rover-pack/course/pilot.mjs', import.meta.url))],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'Driver',
  })
  pilot = '(()=>{' + outputFiles[0].text + ';return Driver.pilots})()'
  server = await preview({ site, lab: true })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  at('create two separate local drivers')
  phone = await device('Nova', true)
  desk = await device('Echo', false)
  const who = identity('Nova'),
    alternate = identity('Echo')
  assert.notEqual(who.id, alternate.id)
  at('earn progress on the existing desktop account')
  const prior = await race(desk, false)
  assert.ok(prior.laps && prior.credits > 60 && prior.xp > 0)
  await onBoard(alternate.id, prior.laps)
  const initial = await local(phone),
    other = await local(desk)
  assert.equal(initial.linked, false)
  assert.equal(initial.model, 'courier')
  assert.equal(other.model, 'loaf')
  assert.equal(other.linked, false)
  assert.equal(initial.credits, 60)
  assert.equal(cloud(), 0)
  assert.equal(issued, 0)
  at('idle without creating a linked save')
  await idleNetwork(1700)
  assert.equal(cloud(), 0)
  await pair(phone, desk)
  at('linked without changing desktop controls')
  const paired = await local(desk)
  assert.equal(paired.model, initial.model)
  assert.equal(paired.label, initial.label)
  assert.notEqual(initial.control, other.control)
  assert.notEqual(initial.effects, other.effects)
  assert.equal(paired.control, other.control)
  assert.equal(paired.effects, other.effects)
  assert.equal(paired.local, 'Echo')
  assert.equal(cloud(), 1)
  assert.equal(issued, 1)
  // Preferences are chosen separately after pairing. Neither changes when a
  // remote result is installed, even after the account has been re-opened.
  await desk.evaluate(() => {
    rally.pack.profile.touch.stick = true
    rally.pack.save()
  })
  assert.equal((await local(phone)).stick, false)
  const keys = devices()
  let rev = paired.revision
  at('complete an actual Time Attack lap')
  const lap = await race(phone, false)
  at('publish the verified lap automatically')
  rev = await checkSynced(phone, desk, lap, rev + 1)
  assert.ok(lap.laps > 0)
  await onBoard(who.id, lap.laps)
  assert.equal(receipts(who.id).races, 1)
  assert.ok(Object.hasOwn(server.records.progress.current(who.id).files, 'ghost-0'))
  at('disconnect the desktop')
  await desk.context().setOffline(true)
  await desk.waitForFunction(() => !navigator.onLine && rally.pack.net.state.link === 'off')
  at('buy a turbine offline with the real winnings')
  await act(desk, 'garage')
  await act(desk, 'upgrades')
  await turbine(desk, 1)
  const bought = await local(desk)
  assert.equal(bought.credits, lap.credits - item(empty(), 'turbine:1').price)
  assert.equal(bought.owned, 1)
  assert.equal(bought.pending, 1)
  // Choosing stock again is a real offline edit, even though it happens
  // to match the initial build. The part remains purchased and reusable.
  at('unequip the paid part before reconnecting')
  await turbine(desk, 0)
  await home(desk)
  at('save custom design, image and circuit offline')
  await paint(desk)
  const pending = await local(desk)
  assert.equal(pending.art, true)
  assert.equal(pending.part, 0)
  assert.equal(pending.owned, 1)
  assert.deepEqual(await library(desk), [1, 1, 1, true, true])
  assert.equal((await local(phone)).owned, 0)
  assert.equal((await local(phone)).art, false)
  at('restore the desktop connection with no second code')
  await desk.context().setOffline(false)
  await online(desk)
  rev = await checkSynced(desk, phone, pending, rev + 1)
  at('load the shared design and library in the phone garage')
  assert.deepEqual(await library(phone), [1, 1, 1, true, true])
  assert.equal(receipts(who.id).actions, 2)
  at('re-equip the paid part from the phone without another charge')
  await act(phone, 'garage')
  await act(phone, 'upgrades')
  await turbine(phone, 1)
  await home(phone)
  const fitted = await local(phone)
  assert.equal(fitted.credits, bought.credits)
  rev = await checkSynced(phone, desk, fitted, rev + 1)
  assert.equal(receipts(who.id).actions, 2)
  at('finish a real Solo race on desktop')
  const solo = await race(desk, true)
  assert.equal(solo.races, 1)
  at('check the server settles the race exactly once')
  rev = await checkSynced(desk, phone, solo, rev + 1)
  assert.equal(devices(), keys)
  assert.equal(receipts(who.id).races, 2)
  assert.equal(receipts(who.id).actions, 3)
  const saved = server.records.progress.current(who.id)
  assert.equal(saved.state.credits, solo.credits)
  assert.equal(saved.state.book.xp, solo.xp)
  assert.equal(saved.state.book.stats.races, 1)
  assert.equal(saved.state.garage.fleet.courier.build.turbine, 1)
  assert.equal(saved.state.pace[0], best(who.id))
  assert.ok(saved.files.circuits && saved.files.pics && saved.files.choices)
  for (const prefix of ['pic-', 'art-'])
    assert.ok(Object.keys(saved.files).some(key => key.startsWith(prefix)))
  assert.deepEqual(identity('Nova'), who)
  assert.equal(server.records.progress.current(alternate.id), null)
  at('reload both devices and verify private settings')
  for (const p of [phone, desk]) {
    await p.reload()
    await restored(p, 'Nova')
    await waitForSync(p, { minimum: rev })
    const original = p === phone ? initial : other,
      row = await local(p)
    assert.equal(row.control, original.control)
    assert.equal(row.effects, original.effects)
    assert.equal(row.stick, p === desk)
    assert.equal(row.local, original.local)
    assert.equal(row.credits, solo.credits)
    assert.deepEqual(await library(p), [1, 1, 1, true, true])
  }
  at('switch back to the original desktop driver')
  await switchTo(desk, 'Echo')
  assert.deepEqual(await local(desk), other)
  await onBoard(alternate.id, other.laps)
  assert.deepEqual(identity('Echo'), alternate)
  assert.deepEqual((await library(desk)).slice(0, 3), [0, 0, 0])
  at('return to the linked profile without re-pairing')
  await switchTo(desk, 'Nova')
  await checkSynced(desk, phone, solo, rev)
  assert.equal(devices(), keys)
  assert.equal(cloud(), 1)
  assert.equal(issued, 1)
  assert.equal(receipts(who.id).actions, 3)
  assert.equal((await local(desk)).stick, true)
  assert.equal((await local(phone)).stick, false)
  at('settle without a request loop')
  const quiet = await idleNetwork(6000)
  assert.ok(count() < watchdog && count() > 8)
  assert.ok(sockets <= 11 && sockets >= 8)
  assert.equal(errors, 0)
  assert.equal(foreign, 0)
  assert.equal(malformed, 0)
  console.log(
    'Two devices, one pairing, offline upgrade, both real races, custom assets and account isolation passed.',
    { progress: count(), sockets, quiet, issued },
  )
} catch {
  // Fixed enum names and counters only. Error objects may contain the QR link.
  console.error('Sync check failed at ' + step, { errors, sockets, foreign, malformed, calls })
  if (diagnostic)
    for (const p of [phone, desk]) {
      if (!p || p.isClosed()) continue
      const state = await p
        .evaluate(() => {
          const app = window.rally,
            q = app?.pack
          return [
            app?.screen,
            q?.net?.state.link,
            q?.sync?.status,
            q?.sync?.revision,
            q?.sync?.pending,
            q?.garage.own.build.turbine,
            !!q?.garage.own.art,
            !!q?.sync?.backup,
            !!q?.net?.me?.tag,
          ].join(' ')
        })
        .catch(() => null)
      if (state) console.error(state)
    }
  process.exitCode = 1
} finally {
  await browser?.close()
  await server?.close()
}
