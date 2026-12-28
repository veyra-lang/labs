// Pair actual browser tabs or isolated browser contexts. Invitations
// stay in memory and no local addresses enter the saved evidence.
import { chromium, webkit, firefox } from 'playwright-core'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { verifyMatch, readMatch } from '../packages/engine/rollback/index.mjs'

const args = process.argv.slice(2)
const root = args.find(s => s.startsWith('http')) ?? 'http://127.0.0.1:42173/'
assert.equal(new URL(root).hostname, '127.0.0.1')
const engine = args.includes('--firefox') ? firefox : args.includes('--webkit') ? webkit : chromium
const n = Number(args.find(s => /^[234]$/.test(s)) ?? 2)
const lan = args.includes('--lan')
const out = resolve('.tmp/studio-rollback')
mkdirSync(out, { recursive: true })
const loopback = lan && args.includes('--loopback')
const tag = engine.name() + '-' + (loopback ? 'loopback' : lan ? 'lan' : 'tabs') + '-' + n
let relay,
  closed,
  config = null
async function serve() {
  // Same local-only TURN harness as tools/relay-test.mjs. A per-run
  // credential lives only in this test and the isolated browser contexts.
  relay = spawn('.tmp/loopback-turn', [], { stdio: ['pipe', 'pipe', 'ignore'] })
  closed = once(relay, 'close')
  const credential = randomBytes(32).toString('hex')
  const listening = once(createInterface({ input: relay.stdout }), 'line', {
    signal: AbortSignal.timeout(6000),
  })
  relay.stdin.write(credential + '\n')
  const [port] = await listening
  assert.match(port, /^\d+$/)
  config = {
    iceTransportPolicy: 'relay',
    iceServers: [
      { urls: 'turn:127.0.0.1:' + port + '?transport=udp', username: 'test', credential },
    ],
  }
}
const source = read('web/studio/rollback/lantern.vey', 'utf8')
const result = { tag, checks: [], errors: [], images: [] }
const browser = await engine.launch({
  headless: true,
  ...(engine === firefox && args.includes('--allow-local')
    ? {
        firefoxUserPrefs: {
          'media.peerconnection.ice.loopback': true,
          'media.peerconnection.ice.allow_loopback': true,
        },
      }
    : {}),
})
const desktop = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
})
const peers = []
const fail = e => result.errors.push((e?.message ?? String(e)).split('\n')[0].slice(0, 200))
async function open(index) {
  const isolated = lan && index > 0 && !args.includes('--together')
  const touch = isolated && engine !== firefox
  const context = isolated
    ? await browser.newContext({
        viewport: { width: index === 1 ? 320 : 390, height: 760 },
        isMobile: touch,
        hasTouch: touch,
        acceptDownloads: true,
      })
    : desktop
  const page = await context.newPage()
  page.on('pageerror', fail)
  page.on('console', message => {
    if (message.type() === 'error') fail('browser error')
  })
  page.setDefaultTimeout(10500)
  await page.route(/^https?:/, request => {
    if (request.request().url().startsWith(root)) return request.continue()
    fail('Unexpected request outside the test site')
    return request.abort()
  })
  await page.addInitScript(config => {
    window.channels = { rtc: 0, tabs: 0, servers: 0 }
    const bc = globalThis.BroadcastChannel
    if (bc)
      globalThis.BroadcastChannel = class extends bc {
        constructor(name) {
          super(name)
          window.channels.tabs++
        }
      }
    const rtc = globalThis.RTCPeerConnection
    if (rtc)
      globalThis.RTCPeerConnection = class extends rtc {
        constructor(conf) {
          super(config ? { ...conf, ...config } : conf)
          window.channels.rtc++
          window.channels.servers += conf?.iceServers?.length ?? 0
          const info = (window.transportState = { events: [], candidates: 0, aliases: 0 })
          this.addEventListener('icecandidate', ({ candidate }) => {
            if (candidate) {
              info.candidates++
              if (candidate.address?.endsWith('.local')) info.aliases++
            }
          })
          for (const field of [
            'iceconnectionstatechange',
            'signalingstatechange',
            'connectionstatechange',
          ])
            this.addEventListener(field, () =>
              info.events.push([
                this.iceConnectionState,
                this.connectionState,
                this.signalingState,
              ]),
            )
        }
      }
  }, config)
  await page.goto(root + 'studio/rollback.html#' + (index % 2 ? 'ru' : 'en'))
  const el = id => page.locator(id)
  const hit = id => (touch ? el(id).tap() : el(id).click())
  const text = id => el(id).innerText()
  await el('body[data-mode=idle]').waitFor()
  const status = async () => page.evaluate(() => window.channels)
  assert.deepEqual(await status(), { rtc: 0, tabs: 0, servers: 0 })
  await hit('#connect')
  if (lan) await hit('#lanMode')
  assert.deepEqual(await status(), { rtc: 0, tabs: 0, servers: 0 })
  const shot = async label => {
    if (await el('#outgoing').isVisible()) return
    const name = tag + '-' + index + '-' + label + '.png'
    await page.waitForTimeout(140)
    await page.screenshot({
      path: out + '/' + name,
      mask: [el('#roomCode'), el('#joinCode'), el('#answerText'), el('#offerText')],
    })
    result.images.push(name)
  }
  const past = t =>
    page.waitForFunction(
      t => +document.getElementById('confirmed').textContent.split('/')[0] >= t,
      t,
      { timeout: 35000 },
    )
  const tick = async () => +(await text('#confirmed')).split('/')[0]
  const take = async () => {
    await hit('#files')
    const [file] = await Promise.all([page.waitForEvent('download'), hit('#saveMatch')])
    const input = readMatch(read(await file.path(), 'utf8'))
    await hit('#downloads [data-close]')
    return input
  }
  const seat = { page, el, hit, text, shot, past, tick, take, status }
  peers[index] = seat
  return seat
}
let host
async function invite(index) {
  const guest = await open(index)
  await guest.shot('join')
  if (lan) {
    await host.hit('#makeOffer')
    await host.el('#outgoing').waitFor()
    const offer = await host.el('#outgoing').inputValue()
    assert.equal(JSON.parse(offer).kind, 'offer')
    await guest.el('#offerText').fill(offer)
    await guest.hit('#joinLan')
    await guest.el('#outgoing').waitFor()
    const response = await guest.el('#outgoing').inputValue()
    assert.equal(JSON.parse(response).kind, 'answer')
    await host.el('#answerText').fill(response)
    await host.hit('#applyAnswer')
  } else {
    await guest.el('#joinCode').fill(await host.text('#roomCode'))
    await guest.hit('#joinTabs')
  }
  await guest.el('#readyCount').waitFor()
  await host
    .el('#readyCount')
    .filter({ hasText: index + 1 + ' / ' + n })
    .waitFor()
  assert.equal((await guest.status()).servers, 0)
  assert((await guest.status())[lan ? 'rtc' : 'tabs'] >= 1)
  return guest
}
async function start() {
  await host.hit('#startRoom')
  await Promise.all(peers.map(({ el }) => el('body[data-mode=running]').waitFor()))
}
try {
  if (loopback) await serve()
  host = await open(0)
  await host.shot('host')
  await host.el('#seats').selectOption(String(n))
  await host.hit(lan ? '#createLan' : '#createTabs')
  for (let i = 1; i < n; i++) await invite(i)
  await host.shot('ready')
  const channels = await host.status()
  assert.equal(channels.servers, 0)
  assert.equal(channels[lan ? 'rtc' : 'tabs'], lan ? n - 1 : 1)
  result.checks.push(
    'paired ' +
      n +
      ' players after explicit start' +
      (loopback ? ' using an isolated loopback TURN fixture' : ' without ICE servers'),
  )
  await start()
  await Promise.all(peers.map((p, i) => p.hit(i % 2 ? '#switch' : '#dash')))
  await Promise.all(peers.map(p => p.past(45)))
  await Promise.all(peers.map(p => p.shot('race')))
  result.checks.push('all peers advanced using live controls')
  if (args.includes('--recover')) {
    const before = await host.tick()
    await peers.at(-1).page.close({ runBeforeUnload: false })
    await host.el('body[data-mode=lobby]').waitFor()
    await host.shot('interrupted')
    assert((await host.tick()) >= before)
    const saved = await host.tick()
    await invite(n - 1)
    await start()
    await Promise.all(peers.map(p => p.past(saved + 20)))
    result.resumed = saved
    result.checks.push('rejoined from the confirmed prefix after closing a tab')
  }
  if (args.includes('--quick')) {
    await host.hit('#roomView')
    await host.hit('#exitRoom')
    await peers[1].el('body[data-mode=lobby]').waitFor()
    await peers[1].hit('#finishLocal')
    await peers[1].el('body[data-mode=running]').waitFor()
    await peers[1].past(110)
    result.checks.push('a surviving guest continued with practice pilots after host loss')
  } else {
    await Promise.all(peers.map(p => p.el('body[data-mode=finished]').waitFor({ timeout: 42000 })))
    await host.shot('finish')
    const takes = await Promise.all(peers.map(p => p.take()))
    for (const take of takes) {
      assert.deepEqual(take, takes[0])
      assert.equal(take.tick, 1200)
      assert.equal(take.players, n)
    }
    const final = verifyMatch(source, takes[0])
    result.hash = final.hash
    result.scores = Array.from(final.fields['moth.score'].subarray(0, n))
    result.checks.push(
      'all players finished with identical recordings and independently verified checksums',
    )
    write(out + '/' + tag + '-take.json', JSON.stringify(takes[0]))
    await host.hit('#roomView')
    await start()
    await Promise.all(peers.map(p => p.past(12)))
    assert((await host.tick()) < 300)
    result.checks.push('a clean rematch started on the existing connections')
  }
} catch (error) {
  fail(error)
  result.state = []
  for (const p of peers)
    if (p && !p.page.isClosed()) {
      result.state.push(
        await p.page
          .evaluate(() => ({
            mode: document.body.dataset.mode,
            score: document.getElementById('confirmed')?.textContent,
            status: document.getElementById('status')?.textContent,
            error: document.getElementById('roomError')?.textContent,
            channels: window.channels,
            stage: window.transportState,
          }))
          .catch(() => ({})),
      )
      await p.shot('error').catch(() => {})
    }
} finally {
  await browser.close()
  if (relay) {
    relay.stdin.end()
    await closed
  }
  write(out + '/' + tag + '.json', JSON.stringify(result, null, 2))
  console.log(result)
}
if (result.errors.length) process.exitCode = 1
