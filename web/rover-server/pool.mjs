// Spreads races over the cores of the machine. One more thread checks runs.
import os from 'node:os'
import { ingress } from './ingress.mjs'
import { checkCareer } from './progress/replay.mjs'
import { Worker } from 'node:worker_threads'

const FILE = new URL('./racer.mjs', import.meta.url)

/**
 * The same shape as `inline` below:
 *   open({ desc, seats, round, wire }, on)
 *     -> { go(at), take(seat, data), welcome({ seat, to, from, resume }), close() }
 *   check(run) -> Promise<{ time, bestLap, ticks } | null>
 * on = { all(data), one(to, data), bad(seat), over(results, tick), lost() }
 */
export async function pool({ threads = Math.max(1, os.availableParallelism() - 1), log } = {}) {
  let serial = 0
  let closed = false
  const races = new Map()
  const checks = new Map()
  const start = kind =>
    new Promise((resolve, reject) => {
      const worker = new Worker(FILE, { workerData: { races: kind } })
      const slot = { worker, races: 0, busy: 0, kind }
      if (kind === 'drive') {
        slot.inputs = ingress(data => worker.postMessage({ op: 'inputs', data }, [data.buffer]))
      }
      worker.on('message', m => {
        if (m.op === 'ready') return resolve(slot)
        if (m.op === 'load') return void (slot.busy = m.busy)
        if (m.op === 'checked') {
          checks.get(m.id)?.(m.result)
          return void checks.delete(m.id)
        }
        const race = races.get(m.id)
        if (!race) return
        if (m.op === 'all') race.on.all(m.data)
        else if (m.op === 'one') race.on.one(m.to, m.data)
        else if (m.op === 'bad') race.on.bad(m.seat)
        else if (m.op === 'crossed') race.on.crossed?.(m.index, m.seconds)
        else if (m.op === 'over') {
          end(m.id)
          race.on.over(m.results, m.tick)
        }
      })
      worker.on('error', error => {
        log?.('A race thread failed: ' + (error?.stack ?? error))
        reject(error)
      })
      worker.on('exit', async () => {
        slot.inputs?.close()
        if (closed) return
        // The races of this thread are gone. A new one takes its place.
        for (const [id, race] of races)
          if (race.slot === slot) {
            races.delete(id)
            race.on.lost()
          }
        if (kind === 'check') {
          for (const done of checks.values()) done(null)
          checks.clear()
        }
        try {
          const next = await start(kind)
          if (kind === 'check') {
            checker = next
            if (races.size) checker.worker.postMessage({ op: 'playing', on: true })
          } else slots[slots.indexOf(slot)] = next
        } catch {
          log?.('A race thread could not start again.')
        }
      })
    })
  const end = id => {
    const race = races.get(id)
    if (!race) return
    race.slot.races--
    races.delete(id)
    if (!races.size && !closed) checker.worker.postMessage({ op: 'playing', on: false })
  }
  const slots = await Promise.all(Array.from({ length: threads }, () => start('drive')))
  let checker = await start('check')
  return {
    threads,
    get races() {
      return races.size
    },
    get waiting() {
      return checks.size
    },
    get busy() {
      return Math.max(...slots.map(s => s.busy))
    },
    open(m, on) {
      const id = ++serial
      const slot = slots.reduce((a, b) => (b.races < a.races ? b : a))
      slot.races++
      races.set(id, { slot, on })
      if (races.size === 1) checker.worker.postMessage({ op: 'playing', on: true })
      const post = message => {
        slot.inputs.flush()
        slot.worker.postMessage({ id, ...message })
      }
      post({ op: 'open', ...m })
      return {
        go: at => post({ op: 'go', at }),
        take(seat, data) {
          if (m.wire === 2) slot.inputs.add(id, seat, data)
          else post({ op: 'take', seat, data: new Uint8Array(data) })
        },
        welcome: how => post({ op: 'welcome', ...how }),
        close() {
          post({ op: 'close' })
          end(id)
        },
      }
    },
    check(run) {
      const id = ++serial
      return new Promise(resolve => {
        checks.set(id, resolve)
        checker.worker.postMessage({ op: 'check', id, run })
      })
    },
    async close() {
      closed = true
      for (const slot of slots) slot.inputs.close()
      await Promise.all([...slots, checker].map(s => s.worker.terminate()))
    },
  }
}

/** The same in this thread, for tests: call `step` as time goes on. */
export function inline(racer, options = {}) {
  let serial = 0
  const races = new Map()
  let answer = null
  const host = racer({
    ...options,
    post(m) {
      if (m.op === 'checked') return void (answer = m.result)
      const on = races.get(m.id)
      if (m.op === 'all') on?.all(m.data)
      else if (m.op === 'one') on?.one(m.to, m.data)
      else if (m.op === 'bad') on?.bad(m.seat)
      else if (m.op === 'crossed') on?.crossed?.(m.index, m.seconds)
      else if (m.op === 'over') {
        races.delete(m.id)
        on?.over(m.results, m.tick)
      }
    },
  })
  return {
    threads: 0,
    busy: 0,
    waiting: 0,
    get races() {
      return races.size
    },
    step: () => host.step(),
    open(m, on) {
      const id = ++serial
      races.set(id, on)
      host.hear({ op: 'open', id, ...m })
      return {
        go: at => host.hear({ op: 'go', id, at }),
        take: (seat, data) => host.hear({ op: 'take', id, seat, data }),
        welcome: how => host.hear({ op: 'welcome', id, ...how }),
        close() {
          races.delete(id)
          host.hear({ op: 'close', id })
        },
      }
    },
    async check(run) {
      if (run.career) return checkCareer(options.world, run.career)
      host.hear({ op: 'check', id: ++serial, run })
      return answer
    },
    async close() {},
  }
}
