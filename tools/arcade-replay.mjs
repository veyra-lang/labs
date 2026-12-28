// Feed a sequence of controls to the same module the browser runs. The tape
// records commands, never trusted positions or a precomputed final score.
import { readFileSync as read, writeFileSync as write, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { compileArcade } from '../web/arcade/compile.mjs'
import { machine, allArenas, options } from '../web/arcade/runtime.mjs'
import { readArena } from '../web/goldsrc/import.mjs'
import assert from 'node:assert/strict'
const [op = 'run', file, ...args] = process.argv.slice(2)
const digest = value => createHash('sha256').update(value).digest('hex')
const bytes = await compileArcade(),
  maps = await allArenas(readArena)
const runtime = () => machine(bytes)
const abi = { engine: digest(bytes), levels: maps.identity }
const fixture = () => {
  const given = Object.fromEntries(args.map(x => x.split('=').map((v, i) => (i ? Number(v) : v))))
  const config = options({ map: 0, mode: 0, count: 8, seed: 42, ...given })
  const m = runtime()
  m.start(config, maps)
  assert.ok(m.e.seat(0, true, 0, 0))
  const yaw = m.a.player.yaw[0],
    frames = []
  for (let n = 0; n < 600; n++) {
    const stick = m.packet(n + 1, {
      forward: n < 320 ? 1 : 0.15,
      side: n < 170 ? 0.2 : n < 370 ? -0.6 : 0.9,
      yaw: yaw + 0.72 * Math.sin(n / 80),
      pitch: -0.05,
      keys: (n % 120 < 91 ? 1 : 0) | (n % 97 === 37 ? 2 : 0) | (n === 334 ? 32 : 0),
      gun: n < 300 ? 0 : 3,
    })
    frames.push(Buffer.from(stick).toString('base64'))
  }
  return { version: 1, abi, config, frames }
}
const run = record => {
  assert.equal(record.version, 1)
  assert.deepEqual(record.abi, abi, 'Use the same compiled game and level assets')
  assert.deepEqual(record.config, options(record.config))
  assert.ok(
    Array.isArray(record.frames) && record.frames.length > 0 && record.frames.length <= 30480,
  )
  const vm = runtime(),
    { a, e, s } = vm
  vm.start(record.config, maps)
  assert.ok(e.seat(0, true, 0, 0))
  const timeline = []
  for (const [index, wire] of record.frames.entries()) {
    assert.ok(typeof wire === 'string' && wire.length === 48)
    const raw = Buffer.from(wire, 'base64')
    assert.equal(raw.toString('base64'), wire)
    assert.ok(vm.accept(0, raw), 'Invalid command at ' + index)
    e.tick()
    if ((index + 1) % 60 === 0 || index + 1 === record.frames.length || s.result !== -2) {
      timeline.push({
        tick: s.clock,
        snapshot: digest(vm.snapshot(1)),
        shots: a.player.shots[0],
        pops: a.player.pops[0],
        score: [s.scoreA, s.scoreB],
      })
    }
    if (s.result !== -2) break
  }
  return timeline
}
if (op === 'verify') {
  assert.ok(file && statSync(file).size <= 4 * 1024 * 1024, 'Provide a tape smaller than 4 MiB')
  const record = JSON.parse(read(file, 'utf8'))
  const result = run(record)
  assert.deepEqual(result, record.timeline)
  console.log('Replay matched all', result.length, 'checkpoints', result.at(-1))
} else if (op === 'record' || op === 'run') {
  const record = fixture()
  record.timeline = run(record)
  if (op === 'record') {
    assert.ok(file, 'Pass a new file name')
    write(file, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' })
  } else assert.deepEqual(run(record), record.timeline)
  console.log(
    'Commands',
    record.frames.length,
    'checkpoints',
    record.timeline.length,
    record.timeline.at(-1),
  )
} else throw Error('Use run, record FILE or verify FILE')
