#!/usr/bin/env node
// Private localhost only. The child chooses its port, owns all storage and
// exposes no additional production route. Progress on stderr, JSON on stdout.
import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir, availableParallelism } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { clients } from './players.mjs'
import { record, seed } from './record.mjs'
import { monitor, now, round, summarize } from './stats.mjs'
import { HZ } from '../../web/rover-pack/wire.mjs'

function options() {
  const string = { type: 'string' }
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      seats: string,
      grid: string,
      threads: string,
      hz: string,
      seconds: string,
      finish: { type: 'boolean' },
    },
  })
  if (positionals.length !== 1)
    throw Error(
      'Usage: node tools/rover-load/run.mjs PLAYERS [--seats=30] [--grid=30] [--threads=3] [--hz=30] [--seconds=8 | --finish]',
    )
  const drivers = Number(positionals[0]),
    seats = Number(o.seats ?? 30),
    grid = Number(o.grid ?? seats)
  const rooms = drivers / seats,
    hz = Number(o.hz ?? 30),
    seconds = Number(o.seconds ?? 8)
  const threads = Number(o.threads ?? (rooms <= 12 ? 1 : rooms <= 200 ? 3 : 4))
  if (
    ![2, 6, 30].includes(seats) ||
    ![2, 6, 30].includes(grid) ||
    grid < seats ||
    !Number.isInteger(rooms) ||
    rooms < 1 ||
    rooms > 500 ||
    rooms * grid > 1020
  )
    throw Error('Use complete grids of 2, 6 or 30, up to 500 rooms and 1020 total rovers')
  if (![30, 60].includes(hz) || !Number.isInteger(threads) || threads < 1 || threads > 5)
    throw Error('Use 30 or 60 Hz and 1..5 race threads')
  if (
    !Number.isInteger(seconds) ||
    seconds < 6 ||
    seconds > 12 ||
    (o.finish && o.seconds !== undefined)
  )
    throw Error('Use --finish or a 6..12 second sample')
  return {
    drivers,
    rooms,
    seats,
    grid,
    threads,
    period: HZ / hz,
    seconds: o.finish ? null : seconds,
  }
}

async function preflight(count) {
  if (count > 360 && availableParallelism() < 6)
    throw Error('For this grid use an isolated benchmark machine with at least 6 available CPUs')
  const sample = monitor()
  let clear = 0
  for (let i = 0; i < 30; i++) {
    await pause(1000)
    const { idle, freeMiB } = sample()
    clear =
      idle > (count > 360 ? 0.52 : 0.3) && freeMiB > (count > 360 ? 1800 : 1024) ? clear + 1 : 0
    if (clear === 3) return
  }
  throw Error('Not enough free CPU or memory. No server started.')
}

async function run(config) {
  const { drivers, threads, rooms, seats, grid, seconds } = config
  const started = now()
  await preflight(rooms * grid)
  const fixture = await record(config)
  const keys = Array.from({ length: drivers }, () => randomUUID().replaceAll('-', ''))
  const traffic = clients(config, fixture, keys)
  const data = mkdtempSync(join(tmpdir(), 'rover-load-'))
  const samples = []
  let child,
    pump,
    watch,
    fatal,
    ready,
    prepared,
    committed,
    done = false,
    stalls = 0,
    pressure = 0,
    last = now()
  const stop = e => {
    fatal ??= e
  }
  const interrupted = () => stop(Error('Interrupted'))
  process.on('SIGINT', interrupted)
  process.on('SIGTERM', interrupted)
  const guard = () => {
    if (fatal || traffic.error) throw fatal ?? traffic.error
  }
  const until = async (test, limit, title) => {
    const due = now() + limit * 1000
    while (!test()) {
      guard()
      if (now() > due) throw Error('Timeout waiting for ' + title)
      await pause(20)
    }
    guard()
  }
  try {
    child = fork(new URL('./server.mjs', import.meta.url), [], {
      execArgv: ['--disable-warning=ExperimentalWarning'],
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    })
    child.on('error', stop)
    child.on('exit', () => {
      if (!done) stop(Error('Server stopped unexpectedly'))
    })
    child.on('message', m => {
      if (m.error) stop(Error(m.error))
      if (m.port) ready = m
      if (m.prepared) prepared = m.prepared
      if (m.committed !== undefined) committed = m.committed
      const s = m.sample
      if (!s) return
      last = now()
      samples.push(s)
      if (s.memory > 1300 || s.queued > 800000 || s.refused)
        stop(Error('Server RSS, queue or connection limit reached'))
      stalls = s.loop > 600 ? stalls + 1 : 0
      if (stalls >= 2) stop(Error('Sustained server delay'))
    })
    child.send({ keys, threads, data, seed })
    const sample = monitor()
    watch = setInterval(() => {
      const { idle, freeMiB } = sample()
      pressure = idle < 0.08 || freeMiB < 720 ? pressure + 1 : 0
      if (pressure >= 3 || freeMiB < 270) stop(Error('Host under pressure'))
      if (ready && now() - last > 5000) stop(Error('No server samples'))
    }, 1000)

    await until(() => ready, 25, 'server')
    console.error('Opening', drivers, 'local sockets in', rooms, 'rooms')
    await traffic.connect(ready, guard)
    await until(() => traffic.stats.ready === drivers, 15, 'handshake')
    await traffic.stage('create', guard)
    await until(() => traffic.rooms.every(room => room.ready), 20, 'ready')
    child.send('grid')
    await until(() => prepared === rooms, 5, 'room seeds')
    pump = setInterval(() => {
      try {
        traffic.pump()
      } catch (e) {
        stop(e)
      }
    }, 3)
    await traffic.stage('start', guard)
    await until(() => traffic.stats.started === drivers, 25, 'schedules')
    await until(() => now() >= traffic.last, 15, 'start lights')
    console.error('All drivers active')
    const begin = traffic.traffic()
    const end = seconds
      ? begin.at + seconds * 1000
      : traffic.first + Math.min(...fixture.finish) * 1000
    await until(() => now() >= end, 90, 'measurement window')
    const after = traffic.traffic()
    if (!seconds) {
      await until(() => traffic.stats.finished === drivers, 75, 'finish')
      child.send('audit')
      await until(() => committed !== undefined, 6, 'career audit')
      if (committed !== drivers) throw Error('Some career changes failed to commit')
    }
    const active = samples.filter(s => s.at - s.ms >= begin.at && s.at <= after.at)
    if (active.length < 3 || active.some(s => s.online !== drivers || s.racing !== rooms))
      throw Error('Incomplete active grid')
    const span = (after.at - begin.at) / 1000
    const rate = k => round((after[k] - begin[k]) / span)
    const peak = k => round(Math.max(...samples.map(s => s[k])))
    return {
      config,
      print: ready.print,
      seed,
      wallSeconds: round((now() - started) / 1000),
      activeSeconds: round(span),
      startSpreadMs: round(traffic.last - traffic.first),
      cpuCores: summarize(active.map(s => s.cpu)),
      serverPeakMiB: peak('memory'),
      clientMiB: round(process.memoryUsage.rss() / 1048576),
      serverQueueBytes: peak('queued'),
      loopPeakMs: peak('loop'),
      serverTxBytesPerSec: rate('tx'),
      serverRxBytesPerSec: rate('rx'),
      inputsPerSec: rate('inputs'),
      ...traffic.report(),
      committed: committed ?? null,
    }
  } finally {
    done = true
    clearInterval(watch)
    clearInterval(pump)
    traffic.close()
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const closed = new Promise(resolve => child.once('exit', resolve))
      if (child.connected) child.send('stop')
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
      await closed
      clearTimeout(timer)
    }
    process.off('SIGINT', interrupted)
    process.off('SIGTERM', interrupted)
    rmSync(data, { recursive: true, force: true })
  }
}

try {
  console.log(JSON.stringify(await run(options()), null, 2))
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
