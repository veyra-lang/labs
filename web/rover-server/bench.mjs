#!/usr/bin/env node
// How an online race feels, in numbers.
//
//   node web/rover-server/bench.mjs [--page=<old game>] [--players=6] [--rtt=80]
//        [--jitter=10] [--loss=1] [--fps=60] [--seconds=40] [--wire=2] [--all]
//
// Everything runs in virtual time in one process: the server, the real client
// code of the page, drivers with the reactions of people, and a network with
// delay, jitter and lost packets. TCP delivers in order, so a lost packet
// holds back everything behind it until it has been sent again.
// --page takes the folder of a published page and measures its old client.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { link } from '../rover-pack/link.mjs'
import { CLASSIC, RULES, loadout } from '../rover-pack/arena.mjs'
import { frames, streams } from './races.mjs'
import { world as rules } from './racer.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const wasm = new WebAssembly.Module(fs.readFileSync(path.join(here, 'classic/rally.wasm')))
const arena = rules()
const { sim } = arena

export function dice(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Time that only moves when the next thing happens. */
export function world() {
  let now = 1000
  let serial = 0
  let list = []
  const at = (time, fn) => {
    const e = { time: Math.max(now, time), id: ++serial, fn }
    let lo = 0
    let hi = list.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (list[mid].time <= e.time) lo = mid + 1
      else hi = mid
    }
    list.splice(lo, 0, e)
    return e.id
  }
  const cancel = id => (list = list.filter(e => e.id !== id))
  const timers = {
    setTimeout: (fn, ms = 0) => at(now + ms, fn),
    clearTimeout: cancel,
    setInterval(fn, ms) {
      const handle = { id: 0, unref() {} }
      const again = () => {
        fn()
        if (handle.id) handle.id = at(now + ms, again)
      }
      handle.id = at(now + ms, again)
      return handle
    },
    clearInterval(handle) {
      if (!handle) return
      cancel(handle.id)
      handle.id = 0
    },
    queueMicrotask: fn => at(now, fn),
    performance: { now: () => now },
  }
  return {
    at,
    timers,
    get now() {
      return now
    },
    async run(until) {
      while (list.length && list[0].time <= until) {
        const e = list.shift()
        now = e.time
        e.fn()
        // Promises of the client go on between two things that happen.
        await null
      }
      now = until
    },
  }
}

/** One direction of a connection: delay, jitter, loss, order kept. */
function pipe(w, { rtt, jitter, loss }, roll, deliver) {
  let last = 0
  const count = { bytes: 0, packets: 0 }
  return {
    count,
    send(data) {
      const size = typeof data === 'string' ? data.length : data.byteLength
      count.bytes += size
      count.packets++
      let way = rtt / 2 + Math.abs(roll() + roll() + roll() - 1.5) * jitter * 1.33
      // The next packets tell the sender what is missing, then it is sent again.
      if (roll() * 100 < loss) way += rtt * 1.25 + 40
      last = Math.max(last, w.now + way)
      const copy = typeof data === 'string' ? data : new Uint8Array(data).slice().buffer
      w.at(last, () => deliver(copy))
    },
  }
}

/** A person: sees late, steers with keys or a stick, wanders on the road. */
function person(track, seed, { kind = 'keys', assist = 0 } = {}) {
  const roll = dice(seed)
  const memory = []
  let key = 0
  let axis = 0
  let line = 0
  let goal = 0
  let until = 0
  let lift = 0
  return (car, time, dt) => {
    memory.push({ time, x: car.x, z: car.z, yaw: car.yaw, s: car.s, speed: car.speed, d: car.d })
    while (memory.length > 2 && memory[1].time <= time - 170) memory.shift()
    const seen = memory[0]
    if (time > until) {
      until = time + 400 + roll() * 1300
      goal = (roll() - 0.5) * 1.9
      lift = roll() < 0.1 ? time + 250 : 0
    }
    line += (goal - line) * Math.min(1, dt * 2)
    const ahead = 1.6 + Math.max(0, seen.speed) * 0.42
    const p = track.sample(seen.s + ahead, line)
    let want = Math.atan2(p.x - seen.x, seen.z - p.z) - seen.yaw
    want = Math.atan2(Math.sin(want), Math.cos(want)) * 2.2
    if (kind === 'keys') {
      const on = key ? 0.1 : 0.24
      key = want > on ? 1 : want < -on ? -1 : 0
      const rate = Math.min(0.1, dt) * (key ? 6.7 : 10.4)
      axis += Math.max(-rate, Math.min(rate, key - axis))
    } else
      axis +=
        (Math.max(-1, Math.min(1, want + (roll() - 0.5) * 0.06)) - axis) * Math.min(1, dt * 14)
    let bend = 0
    for (let k = 1; k < 6; k++)
      bend = Math.max(bend, Math.abs(track.sample(seen.s + k * 1.3).curve))
    const top = Math.sqrt(5.4 / (0.015 + bend))
    const input = {
      steer: Math.abs(axis) < 0.02 ? 0 : axis,
      throttle: lift > time || seen.speed > top ? 0 : 1,
      brake: seen.speed > top + 1.4 ? 1 : 0,
      recover: car.stuck > 1.2 || !!car.tipped,
    }
    if (input.brake > 0.28) input.throttle = 0
    return sim.vg(track, car, input, assist)
  }
}

const tens = v => Math.round(v * 10) / 10
const at = (list, q) =>
  list.length ? list[Math.min(list.length - 1, Math.floor(q * list.length))] : 0
const sorted = list => list.slice().sort((a, b) => a - b)

export async function measure(options = {}) {
  const o = {
    players: 6,
    humans: 0,
    rtt: 80,
    jitter: 8,
    loss: 1,
    fps: 60,
    seconds: 40,
    wire: 2,
    track: 3,
    seed: 1,
    turbo: false,
    rate: 33,
    old: null, // the old client: a module with the game of the page
    drop: null, // {player, at, back}
    flip: null, // {frame, player}: turn the wheel once, to see the input delay
    tune: {}, // of the server
    page: {}, // of the page
    ...options,
  }
  const humans = o.humans || o.players
  const w = world()
  const track = sim.So(o.track)
  // With the new rules everybody has upgrades, as in a real room.
  const parts =
    o.wire === 1
      ? Array(o.players).fill(sim.wh())
      : arena.grid({ track: o.track, own: loadout(sim.wh()), skill: 1, seed: 5, count: o.players })
  const seats = Array.from({ length: o.players }, (_, i) => ({
    name: 'P' + i,
    bot: i >= humans,
    loadout: parts[i],
    connected: true,
  }))
  const round = 77
  const desc = {
    rules: o.wire === 1 ? CLASSIC : RULES,
    mode: 'race',
    track: o.track,
    laps: 3,
    seed: 5,
    skill: 1,
    turbo: o.turbo,
    items: { cells: o.turbo },
  }
  const real = arena.race({ ...desc, players: seats.map(s => s.loadout) })
  const truth = []
  const bare = real.step
  const race = {
    ...real,
    get tick() {
      return real.tick
    },
    step(list) {
      const r = bare(list)
      truth[real.tick] = real.cars.map(c => [c.x, c.z, c.yaw])
      return r
    },
  }
  let server = 0
  const peers = []
  const make = o.wire === 1 ? frames : streams
  const drive = make({
    sim: race,
    seats,
    round,
    rate: o.rate,
    ...o.tune,
    send: data => peers.forEach(p => p.open && p.ready && p.down.send(data)),
  })
  const loaded = new Set()
  let begun = 0
  const list = []

  for (let i = 0; i < humans; i++) {
    const roll = dice(o.seed * 100 + i)
    const net = {
      rtt: Array.isArray(o.rtt) ? o.rtt[i % o.rtt.length] : o.rtt,
      jitter: o.jitter,
      loss: o.loss,
    }
    const peer = { i, open: false, ready: false, up: null, down: null }
    peers.push(peer)
    const text = m => peer.down.send(JSON.stringify(m))
    const total = { up: 0, down: 0, ups: 0, downs: 0 }
    const socket = () => {
      const s = { readyState: 0, bufferedAmount: 0, binaryType: '' }
      peer.down = pipe(w, net, roll, data => s.readyState === 1 && s.onmessage({ data }))
      peer.up = pipe(w, net, roll, data => s.readyState === 1 && hear(data))
      const { up, down } = peer
      s.send = data => up.send(data)
      s.close = () => {
        if (s.readyState === 3) return
        s.readyState = 3
        peer.open = peer.ready = false
        total.up += up.count.bytes
        total.down += down.count.bytes
        total.ups += up.count.packets
        total.downs += down.count.packets
        w.at(w.now, () => s.onclose?.())
      }
      w.at(w.now + net.rtt, () => {
        if (s.readyState) return
        s.readyState = 1
        peer.open = true
        text({ op: 'hello', protocol: 1, ...(o.old || o.wire === 1 ? {} : { upto: 2 }) })
      })
      peer.socket = s
      return s
    }
    const start = () => {
      begun = w.now + 3000
      drive.go(begun)
      for (const p of peers)
        p.down.send(JSON.stringify({ op: 'schedule', round, delay: 3000, at: begun }))
    }
    const hear = data => {
      if (typeof data !== 'string') {
        const from = performance.now()
        if (!drive.take(i, new Uint8Array(data), w.now)) throw Error('The server refused an input.')
        server += performance.now() - from
        return
      }
      const m = JSON.parse(data)
      if (m.op === 'ping') text({ op: 'pong', stamp: m.stamp, now: w.now })
      else if (m.op === 'speak') text({ op: 'ready', features: {}, online: 1, me: null })
      else if (m.op === 'join') {
        text({ op: 'session', token: 'seat' + i })
        text(message('begin'))
      } else if (m.op === 'resume') text(message('begin'))
      else if (m.op === 'loaded' || m.op === 'sync') {
        if (m.op === 'loaded') drive.resume?.(i)
        for (const part of drive.welcome(m.from)) peer.down.send(part)
        peer.ready = true
        loaded.add(i)
        if (begun) text({ op: 'schedule', round, delay: Math.max(0, begun - w.now), at: begun })
        else if (loaded.size === humans) start()
      }
    }
    const message = op => ({
      op,
      status: 'racing',
      round,
      code: 'ABCDE',
      me: i,
      host: 0,
      wire: o.wire,
      players: seats.map(s => ({ ...s })),
      track: o.track,
      laps: desc.laps,
      seed: desc.seed,
      skill: desc.skill,
      desc,
    })
    let page
    const common = {
      url: 'ws://bench',
      player: { name: 'P' + i, loadout: {} },
      onError: e => (o.quiet ? 0 : console.log('client ' + i + ': ' + e)),
    }
    if (o.old) {
      const old = o.old({ ...w.timers })
      page = old.o1({ ...common, module: wasm, socketFactory: socket })
    } else
      page = link({
        ...common,
        game: sim,
        arena,
        socket,
        timers: w.timers,
        now: () => w.now,
        tune: { timer: () => 0, ...o.page },
      })
    page.join('ABCDE')
    list.push({
      i,
      page,
      peer,
      total,
      net,
      track: [],
      cpu: [],
      turns: 0,
      driver: person(track, o.seed * 31 + i, {
        kind: i % 3 === 2 ? 'stick' : 'keys',
        assist: [0, 0, 2, 0, 1, 2][i % 6],
      }),
    })
  }

  // The pictures of every page.
  const frame = 1000 / o.fps
  for (const c of list) {
    const roll = dice(900 + c.i)
    let last = w.now
    let n = 0
    const draw = () => {
      const dt = Math.min(0.1, (w.now - last) / 1000)
      last = w.now
      const me = c.page.race?.cars[c.i]
      let input =
        me && begun && w.now > begun - 400
          ? c.driver(me, w.now, dt)
          : { throttle: 0, brake: 1, steer: 0 }
      if (o.flip && c.i === o.flip.player && begun && w.now >= begun) {
        // Against the way the wheels turn now: their speed is limited, so a turn
        // in the same direction would not show.
        if (++c.turns === o.flip.frame)
          input = { ...input, steer: me && input.steer >= me.steer ? -1 : 1 }
      }
      const from = performance.now()
      const view = c.page.advance(dt, input)
      c.cpu.push(performance.now() - from)
      if (view && begun) o.probe?.(c, view)
      if (view && begun && w.now >= begun)
        c.track.push({
          time: w.now,
          dt,
          tick: view.tick,
          cars: view.cars.map(x => [x.x, x.z, x.yaw, x.vx, x.vz, x.recovery]),
        })
      n++
      // Screens are regular, the work before a picture is not.
      w.at(1000 + c.i * 1.7 + (n + 1) * frame + roll() * 1.5, draw)
    }
    w.at(w.now + c.i * 1.7, draw)
  }
  const beat = () => {
    if (begun) {
      const from = performance.now()
      drive.step(w.now)
      server += performance.now() - from
    }
    w.at(w.now + (o.wire === 1 ? 33.34 : 8), beat)
  }
  w.at(w.now, beat)
  if (o.drop) {
    w.at(1000 + o.drop.at * 1000, () => list[o.drop.player].peer.socket.close())
  }
  await w.run(1000 + o.seconds * 1000 + 5000)
  for (const c of list) c.peer.socket.close()

  // ---- the numbers ----
  const report = {
    own: [],
    other: [],
    back: 0,
    wobble: [],
    lost: [],
    ownLost: [],
    cpu: [],
    frames: 0,
  }
  for (const c of list) {
    if (o.only !== undefined && c.i !== o.only) continue
    report.cpu.push(...c.cpu.slice(300))
    for (let k = 1; k < c.track.length; k++) {
      const a = c.track[k - 1]
      const b = c.track[k]
      if (b.tick < 60) continue
      report.frames++
      for (let j = 0; j < o.players; j++) {
        const p = a.cars[j]
        const q = b.cars[j]
        const mx = q[0] - p[0]
        const mz = q[1] - p[1]
        const dx = mx - ((p[3] + q[3]) / 2) * b.dt
        const dz = mz - ((p[4] + q[4]) / 2) * b.dt
        const miss = Math.hypot(dx, dz) * 1000
        const fx = Math.sin(q[2])
        const fz = -Math.cos(q[2])
        const speed = q[3] * fx + q[4] * fz
        const t = Math.floor(b.tick)
        const real = truth[t]?.[j]
        const then = truth[t + 1]?.[j]
        const part = b.tick - t
        const off =
          real && then
            ? Math.hypot(
                q[0] - real[0] - (then[0] - real[0]) * part,
                q[1] - real[1] - (then[1] - real[1]) * part,
              ) * 1000
            : null
        // The simulation itself moves a rover that is put back on the road.
        const was = truth[Math.floor(a.tick)]?.[j]
        const share = (Math.floor(b.tick) - Math.floor(a.tick)) / 120
        if (
          real &&
          was &&
          Math.hypot(real[0] - was[0] - q[3] * share, real[1] - was[1] - q[4] * share) > 0.15
        )
          continue
        if (p[5] > 0.9 || q[5] > 0.9) continue
        if (j === c.i) {
          report.own.push(miss)
          if (o.debug && miss > o.debug)
            console.log(
              'own',
              j,
              'tick',
              tens(b.tick),
              'step',
              tens(b.tick - a.tick),
              'mm',
              tens(miss),
              'dt',
              tens(b.dt * 1000),
            )
          if (speed > 0.5 && mx * fx + mz * fz < -0.001) report.back++
          if (speed > 2) report.wobble.push(Math.abs((mx * fx + mz * fz) / b.dt / speed - 1) * 100)
          if (off !== null) report.ownLost.push(off)
        } else {
          report.other.push(miss)
          if (off !== null && j < humans) report.lost.push(off)
        }
      }
    }
  }
  const stat = l => {
    const s = sorted(l)
    return {
      mean: tens(l.reduce((a, b) => a + b, 0) / (l.length || 1)),
      p95: tens(at(s, 0.95)),
      p99: tens(at(s, 0.99)),
      max: tens(s[s.length - 1] ?? 0),
    }
  }
  const seconds = (w.now - begun) / 1000
  const metrics = list.map(c => c.page.metrics)
  return {
    own: stat(report.own),
    other: stat(report.other),
    wobble: stat(report.wobble),
    back: report.back,
    ownTruth: stat(report.ownLost),
    otherTruth: stat(report.lost),
    down: Math.round(list.reduce((a, c) => a + c.total.down, 0) / list.length / seconds),
    up: Math.round(list.reduce((a, c) => a + c.total.up, 0) / list.length / seconds),
    downs: Math.round(list.reduce((a, c) => a + c.total.downs, 0) / list.length / seconds),
    ups: Math.round(list.reduce((a, c) => a + c.total.ups, 0) / list.length / seconds),
    cpu: stat(report.cpu.map(v => v * 1000)),
    work: tens(metrics.reduce((a, m) => a + (m.ticks || 0), 0) / report.frames),
    server: tens(server / seconds),
    checks: metrics.map(m => m.checks),
    corrections: metrics.map(m => m.corrections),
    again: metrics.map(m => m.again),
    ticks: metrics.map(m => m.ticks),
    longest: metrics.map(m => m.longest),
    views: list.map(c => c.track),
    truth,
    drive,
    tick: real.tick,
  }
}

/** Frames between a turn of the wheel and the picture that shows it. */
export async function delay(options) {
  const flip = { frame: 240, player: 0 }
  const o = { seconds: 12, quiet: true, ...options }
  const a = await measure({ ...o, flip: { frame: -1, player: 0 } })
  const b = await measure({ ...o, flip })
  const [x, y] = [a.views[0], b.views[0]]
  for (let k = 0; k < x.length; k++) {
    const [p, q] = [x[k].cars[0], y[k].cars[0]]
    if (p.some((v, i) => i < 5 && Math.abs(v - q[i]) > 1e-9)) {
      // The picture number k is the one drawn right after input number k + 1.
      return k + 1 - flip.frame
    }
  }
  return null
}

export function row(name, r) {
  const f = s => `${s.mean}/${s.p95}/${s.max}`
  return [
    name.padEnd(26),
    ('own ' + f(r.own)).padEnd(24),
    ('back ' + r.back).padEnd(9),
    ('wobble% ' + r.wobble.mean + '/' + r.wobble.p95).padEnd(18),
    ('others ' + f(r.other)).padEnd(27),
    ('truth ' + r.otherTruth.mean + '/' + r.otherTruth.p95 + '/' + r.otherTruth.max).padEnd(24),
    ('own truth ' + r.ownTruth.mean + '/' + r.ownTruth.p95).padEnd(22),
    `B/s ↓${r.down} ↑${r.up} (${r.downs}/${r.ups})`.padEnd(28),
    `cpu µs ${r.cpu.mean}/${r.cpu.p95}/${r.cpu.max}`.padEnd(26),
    `ticks ${r.work} server ms/s ${r.server}`,
  ].join(' ')
}

async function main() {
  const flag = (name, usual) => {
    const v = process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3)
    return v === undefined ? usual : typeof usual === 'number' ? Number(v) : v
  }
  let old = null
  const page = flag('page', '')
  if (page) {
    const { module } = await import('./extract.mjs')
    const code = await module(fs.readFileSync(path.join(page, 'index.html'), 'utf8'), {
      client: true,
    })
    const file = path.join(here, 'game/.old.mjs')
    fs.writeFileSync(file, code)
    old = (await import(pathToFileURL(file).href)).game
    fs.rmSync(file)
  }
  const base = {
    players: flag('players', 6),
    jitter: flag('jitter', 8),
    loss: flag('loss', 1),
    fps: flag('fps', 60),
    seconds: flag('seconds', 40),
    turbo: process.argv.includes('--turbo'),
  }
  const wire = flag('wire', 2)
  const list = String(flag('rtt', '80')).split(',').map(Number)
  for (const rtt of list) {
    if (old)
      console.log(
        row(`old client ${rtt} ms`, await measure({ ...base, rtt, wire: 1, old, turbo: false })),
      )
    if (wire !== 2)
      console.log(
        row(
          `new client, wire 1, ${rtt} ms`,
          await measure({ ...base, rtt, wire: 1, turbo: false }),
        ),
      )
    if (wire !== 1) console.log(row(`wire 2, ${rtt} ms`, await measure({ ...base, rtt, wire: 2 })))
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
