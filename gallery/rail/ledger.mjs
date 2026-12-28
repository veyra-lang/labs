import { instantiate } from '../../src/index.mjs'
import { agrees, check, entries, integer, parse, regression } from '../recording.mjs'

const format = 'veyra.rail.1'
export const railBytes = 256 * 1024
const maximum = 10800
const dt = 1 / 60
const columns = {
  commands: ['tick', 'buttons'],
  buttons: { 1: 'switch A', 2: 'switch B', 4: 'toggle hold', 8: 'start', 16: 'brake' },
  arrivals: ['service', 'planned', 'actual', 'heldTicks', 'arrivalTick'],
  tickets: [
    'startedOn',
    'destination',
    'lastService',
    'status',
    'platformTick',
    'readyTick',
    'boardTick',
    'arrivalTick',
  ],
  towns: ['Pine', 'Lime', 'Light'],
  states: ['riding', 'waiting', 'home', 'wrong station'],
}
const clock = n => Math.round(n * 1000)
const commands = [1, 2, 4, 8, 16]

// Ticket.ride clears on arrival. Observe the actual service while the
// rider is aboard so the ledger can still show it after the platform empties.
export class Shift {
  constructor(vm, level = 0) {
    this.vm = vm
    this.e = vm.exports
    this.a = vm.arrays
    this.reset(level)
  }
  get(name) {
    return this.e[name].value
  }
  reset(level) {
    this.e.init(level)
    this.ticks = 0
    this.inputs = []
    this.times = [0]
    this.latest = -1
    this.arrivals = new Array(18).fill(0)
    this.pauses = new Array(18).fill(0)
    this.changes = []
    this.tickets = Array.from({ length: this.get('seats') }, (_, i) => {
      const from = this.a['ticket.origin'][i],
        town = this.a['ticket.destination'][i]
      const change = town !== this.a['train.target'][from]
      if (change) this.changes.push(i)
      return {
        id: i,
        from,
        town,
        via: from,
        change,
        off: 0,
        ready: 0,
        board: 0,
        arrive: 0,
        status: 0,
      }
    })
  }
  command(bit) {
    const phase = this.get('phase')
    if (phase !== 0 && phase !== 1) return false
    if (bit === 1 || bit === 2) {
      if (!this.e.flip(bit - 1)) return false
    } else if (bit === 4) this.e.hold()
    else if (bit === 8 && phase === 0) this.e.start()
    else if (bit === 16 && phase === 1 && this.get('rescue') > 0 && this.get('braking') <= 0)
      this.e.brake()
    else return false
    // Several taps between adjacent ticks toggle the same switch by parity.
    const last = this.inputs.at(-1)
    if (last && last[0] === this.ticks) {
      last[1] ^= bit
      if (!last[1]) this.inputs.pop()
    } else this.inputs.push([this.ticks, bit])
    return true
  }
  step() {
    if (this.get('phase') !== 1) return false
    this.e.tick(dt)
    this.ticks++
    const gate = this.get('platform')
    if (gate >= 0 && this.get('departureHeld')) this.pauses[gate]++
    const state = this.a['ticket.status'],
      rides = this.a['ticket.ride']
    const elapsed = this.get('elapsed')
    this.times.push(elapsed)
    for (const t of this.tickets) {
      if (t.off && !t.ready && elapsed >= this.a['ticket.ready'][t.id]) t.ready = this.ticks
      const next = state[t.id]
      if (next === t.status) continue
      t.status = next
      if (next === 1) {
        t.off = this.ticks
        t.due = this.a['ticket.ready'][t.id]
        this.latest = t.id
      } else if (next === 0) {
        t.via = rides[t.id]
        t.board = this.ticks
        this.latest = t.id
      } else {
        t.arrive = this.ticks
        this.arrivals[t.via] = this.ticks
      }
    }
    return true
  }
  result() {
    const out = {}
    for (const k of [
      'phase',
      'moved',
      'delivered',
      'misses',
      'score',
      'seats',
      'home',
      'lost',
      'waiting',
      'connected',
      'transfers',
      'peakQueue',
      'waitForAll',
    ])
      out[k] = this.get(k)
    out.elapsedMs = clock(this.get('elapsed'))
    out.heldMs = clock(this.get('waitTime'))
    return out
  }
  capture() {
    check(this.ticks <= maximum)
    return {
      format,
      columns: structuredClone(columns),
      shift: this.get('level'),
      ticks: this.ticks,
      commands: this.inputs.map(row => row.slice()),
      result: this.result(),
      arrivals: this.arrivals.map((tick, i) => [
        i + 1,
        this.a['train.target'][i],
        this.a['train.path'][i],
        this.pauses[i],
        tick,
      ]),
      tickets: this.tickets.map(t => [
        t.from + 1,
        t.town,
        t.via + 1,
        t.status,
        t.off,
        t.ready,
        t.board,
        t.arrive,
      ]),
    }
  }
}

function validated(text) {
  const input = parse(
    text,
    format,
    ['columns', 'shift', 'ticks', 'commands', 'result', 'arrivals', 'tickets'],
    railBytes,
  )
  agrees(input.columns, columns)
  integer(input.shift, 0, 2)
  integer(input.ticks, 0, maximum)
  let previous = -1
  for (const row of entries(input.commands, input.ticks + 1)) {
    check(entries(row, 2).length === 2)
    previous = integer(row[0], previous + 1, input.ticks)
    integer(row[1], 1, 31)
  }
  entries(input.arrivals, 18)
  entries(input.tickets, 252)
  return input
}
function simulate(log, input) {
  log.reset(input.shift)
  let n = 0
  for (let tick = 0; tick <= input.ticks; tick++) {
    const pair = input.commands[n]
    if (pair?.[0] === tick) {
      n++
      for (const bit of commands) if (pair[1] & bit) check(log.command(bit))
    }
    if (tick !== input.ticks) check(log.step())
  }
}
export function verifyShift(vm, text) {
  const input = validated(text)
  const copy = new Shift(instantiate(vm.module))
  simulate(copy, input)
  agrees(input, copy.capture())
  return copy
}
export function restoreShift(log, text) {
  const tested = verifyShift(log.vm, text)
  simulate(log, tested.capture())
}

// Both alternatives visit the recorded termini in the same order. Reapply
// switches per approaching service, since holding a departure changes the
// time at which it reaches a junction. Neither run uses the slow button.
export function compareShifts(log) {
  if (log.get('phase') !== 2) return null
  const path = Array.from(log.a['train.path'])
  function run(hold) {
    const other = new Shift(instantiate(log.vm.module), log.get('level'))
    if (!hold) other.command(4)
    other.command(8)
    while (other.get('phase') === 1 && other.ticks < maximum) {
      for (const i of [0, 1]) {
        const next = other.e.nextTrain(i)
        if (next < 0) continue
        const destination = path[next]
        if (other.get(i ? 'east' : 'west') !== +(destination === (i ? 2 : 0))) other.command(1 << i)
      }
      other.step()
    }
    check(other.get('phase') === 2)
    agrees(Array.from(other.a['train.path']), path)
    return other.result()
  }
  return { hold: run(true), onTime: run(false) }
}

export function railProof(source, file) {
  const data = validated(JSON.stringify(file))
  const lines = ['init(' + data.shift + ')']
  const actions = ['assert flip(0)', 'assert flip(1)', 'hold()', 'start()', 'brake()']
  let tick = 0
  function move(until) {
    if (until > tick) lines.push('repeat ' + (until - tick) + ' { tick(1.0 / 60.0) }')
    tick = until
  }
  for (const [at, mask] of data.commands) {
    move(at)
    for (const [i, bit] of commands.entries()) if (mask & bit) lines.push(actions[i])
  }
  move(data.ticks)
  const assertions = [
    'phase',
    'moved',
    'delivered',
    'misses',
    'score',
    'seats',
    'home',
    'lost',
    'waiting',
    'connected',
    'transfers',
    'peakQueue',
  ].map(key => key + ' == ' + integer(data.result[key], -1, 100000))
  for (const [i, entry] of data.tickets.entries()) {
    const [from, town, , status] = entries(entry, 8)
    const t = 'ticket[' + i + '].'
    assertions.push(
      t +
        'origin == ' +
        (integer(from, 1, 18) - 1) +
        ' && ' +
        t +
        'destination == ' +
        integer(town, 0, 2) +
        ' && ' +
        t +
        'status == ' +
        integer(status, 0, 3),
    )
  }
  return regression(source, {
    name: 'playShift',
    title: 'recorded shift and every ticket',
    commands: lines,
    output: 'home',
    assertions,
  })
}
