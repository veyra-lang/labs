import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { audition } from '../gallery/loop/player.mjs'

const source = read(new URL('../gallery/loop/sim.vey', import.meta.url), 'utf8')
import { queues, restore, snapshot, valueChanges, wires } from '../gallery/loop/data.mjs'
import { buildNative } from '../src/native-build.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const module = compile(source)
const make = () => {
  const vm = instantiate(module),
    e = vm.exports,
    a = vm.arrays
  const get = key => e[key].value
  const app = { a, e, get }
  const sizes = queues(app)
  return { ...app, sizes }
}
// An independent forward search. Try every legal next tick from every
// reachable finish time. Unlike the planner, it never builds a suffix table.
function oracle({ a, get }) {
  let open = new Map([[0, 0]])
  for (let i = 0; i < get('queued'); i++) {
    const j = key => a['job.' + key][i]
    const next = new Map()
    for (const [tick, price] of open) {
      const first = Math.max(tick, j('ready'))
      for (let at = first; at + j('width') <= j('until'); at++) {
        if (j('locked') && at !== j('start')) continue
        const finish = at + j('width')
        const total = price + Math.abs(at - j('start'))
        if (!next.has(finish) || total < next.get(finish)) next.set(finish, total)
      }
    }
    open = next
  }
  return open.size ? Math.min(...open.values()) : -1
}

test('Pocket Circuit finds the minimum total movement for 4096 schedules', () => {
  let seed = 807415
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed * n) / 4294967296)
  }
  const app = make()
  const { e, a, get } = app
  let possible = 0,
    impossible = 0
  for (let id = 0; id < 4096; id++) {
    e.loadCase(id % 4)
    for (let i = 0; i < get('queued'); i++) {
      a['job.start'][i] = random(65 - a['job.width'][i])
      a['job.locked'][i] = id % 3 === 0 ? Number(random(5) === 0) : 0
    }
    e.inspect()
    const cost = oracle(app)
    assert.equal(get('cost'), cost, 'test ' + id)
    const starts = a['job.start'].slice()
    if (cost < 0) {
      assert(!e.apply())
      assert.deepEqual(a['job.start'], starts)
      impossible++
      continue
    }
    const plan = a['job.planned'].slice()
    assert(e.apply())
    assert.equal(get('broken'), 0)
    assert.equal(get('delivered'), get('total'))
    let expense = 0,
      earliest = 0
    for (let i = 0; i < get('queued'); i++) {
      const now = a['job.start'][i]
      assert.equal(now, plan[i])
      if (a['job.locked'][i]) assert.equal(now, starts[i])
      assert(now >= earliest && now >= a['job.ready'][i])
      earliest = now + a['job.width'][i]
      assert(earliest <= a['job.until'][i])
      expense += Math.abs(now - starts[i])
    }
    assert.equal(cost, expense)
    possible++
  }
  assert(possible > 2500 && impossible > 500)
})

test('Pocket Circuit validates the complete queue before replacing any input', () => {
  const app = make(),
    { e, get, sizes } = app
  e.loadCase(2)
  const prior = snapshot(app, 0, 10)
  assert.equal(prior.starts.length, 12)
  assert.equal(get('cost'), 14)
  for (const delta of [
    { starts: [] },
    { starts: [65, ...prior.starts.slice(1)] },
    { scenario: 3 },
    { locks: [...prior.locks, 1] },
    { selected: -1 },
    { selected: 12 },
    { unit: 20 },
    { locks: ['true', ...prior.locks.slice(1)] },
    { starts: [-2, ...prior.starts.slice(1)] },
    { starts: [0.4, ...prior.starts.slice(1)] },
  ]) {
    assert.equal(restore(app, { ...prior, ...delta }, sizes), false)
    assert.deepEqual(snapshot(app, 0, 10), prior)
  }
  assert.equal(e.place(-1, 43), 0)
  assert.equal(e.place(11, 58), 0)
  assert.deepEqual(snapshot(app, 0, 10), prior)
  assert(e.apply())
  assert.equal(get('delivered'), 61)
  assert(restore(app, JSON.parse(JSON.stringify(prior)), sizes))
  assert.equal(get('cost'), 14)
})

test('all six exported VCD wires describe actual transmissions at all 64 ticks', () => {
  const { e, a, get } = make()
  for (let s = 0; s < 4; s++)
    for (const unit of [1, 10, 100]) {
      e.loadCase(s)
      for (const fixed of [false, true]) {
        if (fixed) {
          if (s === 3) e.pin(1, false)
          assert(e.apply())
        }
        const text = valueChanges(a, unit)
        assert.ok(text.includes('$timescale ' + unit + ' ns $end'))
        assert.deepEqual(
          [...text.matchAll(/\$var wire 1 [a-f] (\w+) \$end/g)].map(m => m[1]),
          wires,
        )
        let tick = -1
        const trace = []
        for (const row of text.trim().split('\n')) {
          if (row.startsWith('#')) {
            const next = Number(row.slice(1))
            assert(next > tick && next <= 64)
            while (tick < next) {
              trace.push(trace[tick] ?? {})
              tick++
            }
            trace[tick] = { ...trace[tick] }
          } else if (/^[01][a-f]$/.test(row)) trace[tick][row[1]] = Number(row[0])
        }
        assert.equal(tick, 64)
        const requests = Array.from({ length: get('queued') }, (_, i) =>
          Object.fromEntries(
            ['lane', 'start', 'width', 'until', 'ready'].map(k => [k, a['job.' + k][i]]),
          ),
        )
        const active = t => requests.filter(r => t >= r.start && t < r.start + r.width)
        const valid = requests.filter((r, i) => {
          if (r.start < r.ready || r.start + r.width > r.until) return false
          if (requests.slice(0, i).some(p => p.start + p.width > r.start)) return false
          for (let t = r.start; t < r.start + r.width; t++) if (active(t).length > 1) return false
          return true
        })
        for (let t = 0; t <= 64; t++) {
          const senders = active(t)
          assert.deepEqual(trace[t], {
            a: Number(senders.some(q => q.lane === 0)),
            b: Number(senders.some(q => q.lane === 1)),
            c: Number(senders.length > 0),
            d: Number(senders.length > 1),
            e: Number(senders.some(q => valid.includes(q))),
            f: Number(senders.some(q => t < q.ready || t >= q.until)),
          })
        }
      }
    }
})

test('the same four planning answers run outside the browser without WebAssembly', t => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-bus-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const program = join(dir, 'planner')
  buildNative(source, program)
  const { e } = make()
  for (const [id, expected] of [3, 8, 14, -1].entries()) {
    assert.equal(e.main(id), expected)
    assert.equal(Number(execFileSync(program, [String(id)])), expected)
  }
})

test('Web Audio opens only on an explicit play command and a cancelled resume cannot start sound', async t => {
  const events = []
  let resume
  class SuspendedContext {
    constructor() {
      this.state = 'suspended'
      events.push('open')
    }
    resume() {
      return new Promise(done => {
        resume = done
      })
    }
    createBuffer() {
      events.push('buffer')
    }
  }
  const old = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  Object.defineProperty(globalThis, 'AudioContext', { value: SuspendedContext, configurable: true })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'AudioContext', old)
    else delete globalThis.AudioContext
  })
  const player = audition({
    loop: true,
    change: on => events.push(on),
    error: err => assert.fail(err),
  })
  player.replace(new Float32Array(500))
  assert.deepEqual(events, [])
  const pending = player.toggle(() => new Float32Array(500))
  player.stop()
  resume()
  await pending
  assert.deepEqual(events, ['open', false])
  assert.equal(player.playing, false)
})
