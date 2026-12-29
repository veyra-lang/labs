// Change one held action in a private rehearsal of an existing game.
// All public ticks are one-based commands. Tick zero is the initial state.
import { Stage } from '../runtime.mjs'
import { Game } from '../play/game.mjs'
import { integer, indexInputs, playtestLimits as limits } from './actions.mjs'
import { budget } from './budget.mjs'
import { makeGoal } from './source.mjs'

export { playtestLimits } from './actions.mjs'

const stageFields = [
  ['falls', 'Falls'],
  ['lights', 'Lights'],
  ['score', 'Score'],
  ['jumps', 'Jumps'],
  ['grounded', 'Grounded'],
  ['closed', 'Gate locked'],
  ['playerX', 'Position X'],
  ['playerY', 'Height'],
  ['playerZ', 'Position Z'],
  ['vx', 'Speed X'],
  ['vy', 'Speed Y'],
  ['vz', 'Speed Z'],
].map(([id, label]) => ({ id, label }))
const outcome = state => (state.won ? 'won' : state.lost ? 'lost' : 'open')
const sample = state => ({ outcome: outcome(state), tick: state.tick, state })
const copy = value => structuredClone(value)
const chooseStep = (step, hz) =>
  integer(step ?? Math.max(1, Math.round(hz / 8)), 1, 120, 'a step spacing')
function rankTrial(original, result, key) {
  const fault = result.outcome === 'error'
  return [
    Number(fault),
    Number(!fault && result.outcome !== original.outcome),
    Number(fault ? 0 : Math.abs(result.state[key] - original.state[key])),
    Math.abs(result.tick - original.tick),
  ]
}
const rankOrder = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i]
  return 0
}

// Spread work over distinct controls first, then over the length of the clip.
// The list is bounded even when every input alternates for five minutes.
function candidates(actions, limit) {
  const allocation = actions.map(() => 0)
  for (let n = 0; n < limit;) {
    const before = n
    for (const [i, a] of actions.entries())
      if (allocation[i] < a.count && n < limit) {
        allocation[i]++
        n++
      }
    if (n === before) break
  }
  return actions.flatMap(({ id, count }, i) =>
    Array.from({ length: allocation[i] }, (_, j) => ({
      action: id,
      index:
        allocation[i] === 1
          ? Math.floor((count - 1) / 2)
          : Math.round((j * (count - 1)) / (allocation[i] - 1)),
    })),
  )
}

export class Playtest {
  #game
  #project
  #tape
  #fields
  #original
  #interval
  #shared = 0
  #busy = false
  constructor(project, commands, options = {}) {
    const meter = budget(options)
    const n = integer(commands?.length, 1, limits.ticks, 'the length of the recording')
    // No more than 61 retained snapshots. The last checkpoint must not wrap
    // over the first even at exactly 36,000 ticks (599 does not divide it).
    const interval = (this.#interval = Math.max(16, Math.min(599, Math.ceil(n / 24))))
    const settings = {
      interval,
      historyTicks: Math.min(limits.ticks - interval, Math.max(n, interval)),
      maxHistory: limits.history,
      commandLimit: limits.ticks,
    }
    const stage = project?.format === 'veyra.scene.1'
    if (!stage && project?.format !== 'veyra.game.1')
      throw TypeError('Choose a Veyra scene or game.')
    const game = (this.#game = stage ? new Stage(project, settings) : new Game(project, settings))
    try {
      this.#project = stage ? game.level : game.project
      this.#tape = indexInputs(this.#project, commands)
      const states = Math.floor(n / interval) + 1
      if (states * game.loop.frameBytes > limits.history)
        throw RangeError('Choose a shorter recording for this simulation.')
      this.#fields = stage
        ? stageFields
        : [...this.#project.values].sort((a, b) => Number(!!a.hidden) - Number(!!b.hidden))
      this.#fields = [...this.#fields, { id: 'tick', label: 'Time in ticks' }]
      const original = this.#run(this.#tape.words, meter)
      if (original.outcome === 'error')
        throw Error('The original recording stopped. ' + original.error)
      if (original.tick !== n) throw Error('The recording extends beyond the end of the game.')
      this.#original = original
      meter.finish()
    } catch (error) {
      game.dispose()
      throw error
    }
  }
  get ticks() {
    return this.#tape.words.length
  }
  get hz() {
    return this.#game.loop.hz
  }
  get actions() {
    return copy(this.#tape.actions)
  }
  get fields() {
    return copy(this.#fields)
  }
  get original() {
    return copy(this.#original)
  }
  window(action, index = 0) {
    return this.#tape.locate(action, index)
  }
  commands(change) {
    return change ? this.#tape.change(change) : this.#tape.words.slice()
  }
  #field(key) {
    const name = key ?? this.#fields[0].id
    if (!this.#fields.some(row => row.id === name)) throw RangeError('Choose an observed field.')
    return name
  }
  #batch(options, fn) {
    if (!this.#game) throw Error('This playtest has been disposed.')
    if (this.#busy) throw Error('A playtest is already running.')
    this.#busy = true
    try {
      const meter = budget(options)
      const result = fn(meter)
      return { ...result, work: meter.finish() }
    } finally {
      this.#busy = false
    }
  }
  #run(words, meter, observe) {
    const game = this.#game
    let same = 0
    while (same < words.length && words[same] === this.#tape.words[same]) same++
    // A previous variant may have overwritten the future. Only the prefix
    // shared by both branches and the original is safe to seek into.
    const anchor = observe ? 0 : Math.min(this.#shared, same)
    meter.use(anchor % this.#interval)
    game.seek(anchor)
    this.#shared = anchor
    observe?.(game.state)
    for (let i = anchor; i < words.length; i++) {
      meter.use()
      try {
        if (!game.step(words[i])) break
      } catch (error) {
        return {
          outcome: 'error',
          tick: game.loop.tick,
          error: String(error.message).slice(0, 240),
        }
      }
      if (i < same) this.#shared = i + 1
      observe?.(game.state)
    }
    return sample(game.state)
  }
  #trial(shift, meter) {
    const result = this.#run(this.commands(shift), meter)
    return { ...shift, ...result }
  }
  scan(options = {}) {
    return this.#batch(options, meter => {
      const field = this.#field(options.field)
      const step = chooseStep(options.step, this.hz)
      const cap = integer(options.probes ?? 48, 1, limits.probes, 'a probe count')
      const trials = Math.min(cap, Math.floor(meter.steps / (this.ticks + this.#interval - 1)))
      if (!trials) throw RangeError('The step limit is too small for one timing probe.')
      const actions = this.#tape.actions
      const offsets = Array.from(new Set([3 * step, step, 1])).flatMap(d => [
        [-d, -d],
        [d, d],
        [-d, 0],
        [d, 0],
        [0, -d],
        [0, d],
      ])
      const selected = candidates(
        actions,
        Math.max(Math.min(actions.length, trials), Math.floor(trials / 3)),
      )
      const groups = selected.map(pick => {
        const moves = offsets
          .map(([pressBy, releaseBy]) => this.#tape.shifted({ ...pick, pressBy, releaseBy }))
          .filter(d => !d.invalid)
        return { pick, moves }
      })
      const rows = groups.map(({ pick }) => ({
        window: this.window(pick.action, pick.index),
        tested: 0,
        changed: 0,
        example: null,
        rank: [0, 0, 0, 0],
      }))
      const iterations = Math.min(
        trials,
        groups.reduce((sum, g) => sum + g.moves.length, 0),
      )
      let done = 0
      for (let j = 0; j < offsets.length && done < iterations; j++) {
        for (const [i, { moves }] of groups.entries()) {
          if (!moves[j] || done >= iterations) continue
          const row = rows[i]
          const result = this.#trial(moves[j], meter)
          row.tested++
          if (result.outcome !== this.#original.outcome) row.changed++
          const rank = rankTrial(this.#original, result, field)
          if (!row.example || rankOrder(rank, row.rank) < 0) {
            row.example = result
            row.rank = rank
          }
          meter.advance(++done, iterations)
        }
      }
      rows.sort((a, b) => rankOrder(a.rank, b.rank) || b.changed - a.changed || b.tested - a.tested)
      return { field, step, probes: done, rows, total: actions.reduce((s, a) => s + a.count, 0) }
    })
  }
  grid(action, index, options = {}) {
    return this.#batch(options, meter => {
      const selected = this.window(action, index)
      const field = this.#field(options.field)
      const step = chooseStep(options.step, this.hz)
      let radius = integer(options.radius ?? 3, 1, limits.radius, 'a grid radius')
      const count = r => ((2 * r + 1) ** 2 - 1) * (this.ticks + this.#interval - 1)
      while (radius > 1 && count(radius) > meter.steps) radius--
      if (count(radius) > meter.steps)
        throw RangeError('The step limit is too small for a 3 by 3 grid.')
      const offsets = Array.from({ length: 2 * radius + 1 }, (_, i) => (i - radius) * step)
      const cells = []
      for (const releaseBy of offsets)
        for (const pressBy of offsets) {
          const move = this.#tape.shifted({ action, index, pressBy, releaseBy })
          let result
          if (move.invalid) result = { ...move, outcome: 'blocked' }
          else if (!pressBy && !releaseBy) result = { ...move, ...this.original }
          else result = this.#trial(move, meter)
          cells.push(result)
          meter.advance(cells.length, offsets.length ** 2)
        }
      return { window: selected, field, step, radius, offsets, cells }
    })
  }
  // A fixed-duration scan tests every integer press, including both
  // boundaries. A failure in the middle must split the winning intervals.
  sweep(action, index = 0, options = {}) {
    return this.#batch(options, meter => {
      const window = this.window(action, index)
      const hold = window.release - window.press
      const firstAllowed = Math.max(window.first, window.press - limits.offset)
      const lastAllowed = Math.min(window.last - hold, window.press + limits.offset)
      const first = integer(options.first ?? firstAllowed, firstAllowed, lastAllowed, 'the first press tick')
      const last = integer(options.last ?? lastAllowed, first, lastAllowed, 'the last press tick')
      const tested = last - first + 1
      if (tested * (this.ticks + this.#interval - 1) > meter.steps)
        throw RangeError('This sweep exceeds the replay step limit. Select a smaller first and last tick.')
      const spans = []
      let wins = 0
      for (let press = first; press <= last; press++) {
        const shift = press - window.press
        const trial = shift === 0 ? this.#original :
          this.#trial({action,index,pressBy:shift,releaseBy:shift},meter)
        if (trial.outcome === 'error') throw Error('Run stopped at press '+press+'. '+trial.error)
        if (trial.outcome === 'won') wins++
        const end = spans.at(-1)
        if (end?.outcome === trial.outcome) end.last = press
        else spans.push({first:press,last:press,outcome:trial.outcome})
        meter.advance(press-first+1,tested)
      }
      return {window,hold,first,last,tested,wins,spans,
        complete:first===window.first && last===window.last-hold}
    })
  }
  compare(change, options = {}) {
    return this.#batch(options, meter => {
      const variant = this.commands(change)
      const names = options.fields ?? [this.#fields[0].id]
      if (
        !Array.isArray(names) ||
        !names.length ||
        names.length > limits.fields ||
        new Set(names).size !== names.length
      )
        throw RangeError('Choose between one and ' + limits.fields + ' distinct measurements.')
      const tracks = names.map(key => ({
        key:
          (key === 'won' || key === 'lost') && Object.hasOwn(this.#original.state, key)
            ? key
            : this.#field(key),
        type: typeof this.#original.state[key],
        first: null,
        count: 0,
        peak: 0,
        before: new Float64Array(this.ticks + 1),
        after: new Float64Array(this.ticks + 1),
      }))
      const record = (side, words) => {
        const result = this.#run(words, meter, state => {
          for (const row of tracks) row[side][state.tick] = +state[row.key]
        })
        if (result.outcome === 'error') throw Error(result.error)
        // Freeze the last visible value after an early finish.
        for (const row of tracks) row[side].fill(+result.state[row.key], result.tick + 1)
        return result
      }
      const before = record('before', this.#tape.words)
      const after = record('after', variant)
      let first = null,
        count = 0,
        input = null
      const changes = new Uint8Array(this.ticks + 1)
      for (let i = 0; i <= this.ticks; i++) {
        if (i > 0 && variant[i - 1] !== this.#tape.words[i - 1]) input ??= i
        for (const row of tracks) {
          if (!Object.is(row.before[i], row.after[i])) {
            row.first ??= i
            row.count++
            row.peak = Math.max(row.peak, Math.abs(row.before[i] - row.after[i]))
            changes[i]++
          }
        }
        if (changes[i]) {
          first ??= i
          count++
        }
      }
      return { ticks: this.ticks, before, after, tracks, first, count, input, changes }
    })
  }
  views(change, tick, options = {}) {
    return this.#batch(options, meter => {
      integer(tick, 0, this.ticks, 'a preview tick')
      const at = words => {
        const result = this.#run(words.subarray(0, tick), meter)
        if (result.outcome === 'error') throw Error(result.error)
        if (this.#project.format === 'veyra.game.1')
          return { type: 'game', frame: copy(this.#game.frame()) }
        // Keep only the render lanes and the public observations. This
        // snapshot cannot run code, invoke the VM or mutate the next tick.
        const items = {}
        const count = this.#project.nodes.length
        for (const lane of ['item.x', 'item.y', 'item.z', 'item.active', 'item.enabled'])
          items[lane] = this.#game.vm.arrays[lane].slice(0, count)
        return { type: 'stage', state: result.state, items }
      }
      const variant = this.commands(change)
      return { tick, before: at(this.#tape.words), after: at(variant) }
    })
  }
  capture(change, options = {}) {
    return this.#batch(options, meter => {
      const field = this.#field(options.field)
      const words = this.commands(change)
      const result = this.#run(words, meter)
      if (result.outcome === 'error') throw Error(result.error)
      const replay = this.#game.replay()
      const used = words.subarray(0, result.tick)
      const test = this.#game.testSource()
      const goal = makeGoal(this.#project, used, this.#original.state, field)
      return { result, replay, test, goal }
    })
  }
  dispose() {
    if (this.#busy) throw Error('Cannot dispose a running playtest.')
    this.#game?.dispose()
    this.#game = null
  }
}
