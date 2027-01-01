// Real browser plus 100 additional WebSocket drivers, all on loopback.
// node tools/rover-traffic-test.mjs --from=site [--webkit] [--shots=directory]
import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, webkit } from 'playwright-core'
import { WebSocket } from 'ws'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { daily, today, DAILY_RIVALS } from '../web/rover-pack/calendar.mjs'
import { dayPose } from '../web/rover-pack/day-session.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { world } from '../web/rover-server/racer.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'

const option = name =>
  process.argv.find(s => s.startsWith('--' + name + '='))?.slice(name.length + 3)
const apple = process.argv.includes('--webkit')
const shots = option('shots')
if (shots) await mkdir(shots, { recursive: true })
const game = world()
const event = daily(today(), game.list.length)
const road = game.track({ track: event.track })
const server = await preview({
  site: option('from') || process.env.VEYRA_SITE,
  lab: true,
  dailyCrowd: true,
})
const errors = [],
  clients = []
let browser, loop
function connect(i) {
  const key = ('rally-test-' + i).padStart(40, 'r')
  const row = server.records.create(hashOf(key), 'Nova ' + i, i % 8)
  server.records.setAvatar(row.id, 42 + (i % 40))
  const ws = new WebSocket(server.socket, { origin: server.origin })
  clients.push(ws)
  ws.on('error', err => errors.push(err.message))
  ws.on('message', (body, binary) => {
    if (binary) return
    const msg = JSON.parse(body)
    if (msg.op === 'hello')
      ws.send(JSON.stringify({ op: 'speak', protocol: 2, rules: RULES, print: PRINT, key }))
    if (msg.op === 'ready') ws.arrived = true
    if (msg.op === 'error') errors.push(msg.message)
  })
  return ws
}
function send(cycle) {
  for (const [i, ws] of clients.entries()) {
    if (!ws.arrived || ws.readyState !== WebSocket.OPEN) continue
    // Two near rivals and a loose field along the route. Never update the
    // actual player or insert a vehicle in the simulation.
    const along = i < 2 ? 1.8 + i * 1.25 : 6 + ((i - 2) * (road.length - 13)) / (DAILY_RIVALS - 2)
    const s = along + 0.27 * Math.sin(cycle * 0.1 + i)
    const d = i < 2 ? (i === 0 ? -0.68 : 0.72) : ((i % 5) - 2) * 0.38
    const a = road.sample(s, d),
      b = road.sample(s + 0.05, d)
    const car = { s, d, y: a.y, yaw: Math.atan2(b.x - a.x, a.z - b.z), pitch: 0, roll: 0 }
    ws.send(
      JSON.stringify({
        op: 'day',
        day: event.day,
        track: event.track,
        kind: i % 9,
        skin: i % 8,
        pose: dayPose(road, car, cycle * 24),
      }),
    )
  }
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 180))
  })
  p.setDefaultTimeout(22000)
  const tap = id =>
    p
      .locator('[data-act="' + id + '"]:visible')
      .first()
      .tap()
  const shot = async id => {
    if (shots) await p.screenshot({ path: path.join(shots, id + '.jpg'), quality: 92 })
  }
  await p.goto(server.url)
  await firstDrive(p, 'pebble')
  await p.waitForFunction(() => rally.pack.net.state.features.dayLive)
  await p.evaluate(() => {
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
    rally.profile.settings.quality = 0
  })
  await tap('daily')
  await p.waitForSelector('.day-traffic')
  await shot('daily')
  await tap('day-traffic')
  assert.ok(await p.evaluate(() => rally.pack.profile.seen.hideDaily))
  await tap('day-traffic')
  await tap('start')
  await p.waitForFunction(() => rally.screen === 'race' && rally.pack.net.me?.tag)
  await p.waitForFunction(() => rally.race.countdown <= 0)
  assert.equal(await p.evaluate(() => rally.race.local.actual.cars.length), 1)
  if (event.loaner < 0)
    assert.deepEqual(
      await p.evaluate(() => [rally.race.players[0].loadout.kind, rally.race.plan.dailyRide.kind]),
      ['pebble', 'pebble'],
    )
  for (let i = 0; i < DAILY_RIVALS; i++) connect(i)
  let cycles = 0
  while (clients.some(c => !c.arrived) && cycles < 160) {
    await delay(50)
    cycles++
  }
  assert.ok(clients.every(c => c.arrived))
  let frame = 0
  loop = setInterval(() => send(++frame), 200)
  await p.waitForFunction(
    n => rally.pack.daily.rivals === n && rally.pack.daily.visible > 1,
    DAILY_RIVALS,
  )
  const show = async id => {
    await p.waitForFunction(() => document.querySelector('.day-labels span:not([hidden]) .avatar'))
    await p.waitForTimeout(260)
    const displayed = await p.evaluate(() => ({
      count: rally.pack.daily.rivals,
      labels: [...document.querySelectorAll('.day-labels span:not([hidden])')].map(
        e => e.textContent,
      ),
      actual: rally.race.local.actual.cars.length,
      drawn: rally.pack.daily.visible,
      dots: document.querySelector('.day-dots')?.getAttribute('d')?.split('M').length - 1,
    }))
    assert.equal(displayed.actual, 1)
    assert.equal(displayed.count, DAILY_RIVALS)
    assert.ok(
      displayed.labels.length > 0 &&
        displayed.labels.length <= 4 &&
        displayed.labels.every(label => /^Nova /.test(label)),
    )
    assert.equal(displayed.dots, DAILY_RIVALS)
    console.log(id, displayed)
    await shot(id)
  }
  await show('road')
  await p.setViewportSize({ width: 844, height: 390 })
  await p.waitForTimeout(500)
  if (await p.evaluate(() => rally.screen === 'pause')) await tap('resume')
  await show('wide')
  clearInterval(loop)
  for (const ws of clients) ws.send(JSON.stringify({ op: 'day', leave: true }))
  await p.waitForFunction(() => rally.pack.daily.rivals === 0)
  await tap('pause')
  await tap('leave')
  await p.waitForFunction(() => !document.querySelector('.day-labels'))
  assert.deepEqual(errors, [])
} finally {
  clearInterval(loop)
  for (const ws of clients) ws.terminate()
  await browser?.close()
  await server.close()
}
