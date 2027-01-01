// Input and state stay independent of frame rate. A strip of snapshots is
// indexed by the exact simulation tick. A seek never truncates the future.
// Supplying new input after a seek intentionally creates a new branch.
import { audioLink } from './audio/link.mjs'
import { LiveModule } from '@veyra-lang/veyra'
import { recordTrace } from '@veyra-lang/veyra/trace'
import {
  events,
  ordered,
  readScene,
  sceneSources,
  stepRate,
  standalone,
  commandList,
  expandInputs,
  sceneMemory,
} from './scene.mjs'

const natural = (x, min, max, name) => {
  if (!Number.isSafeInteger(x) || x < min || x > max)
    throw RangeError('Expected ' + name + ' from ' + min + ' through ' + max + '.')
  return x
}
function fixedLayout(vm) {
  const m = vm.manifest
  if (m.growth) throw TypeError('Use fixed capacities for a game with random-access replay.')
  const size = m.arrays.reduce((last, a) => Math.max(last, a.offset + a.bytes), 0)
  const globals = m.globals.filter(v => !v.name.startsWith('$')).map(v => vm.exports[v.name])
  return { size, globals, width: size + 8 * globals.length }
}
// Two MiB hold about five minutes of a small game. A large scene gets room for
// 32 checkpoints, up to 32 MiB.
const historyFor = (bytes, width) =>
  bytes ?? Math.max(2 * 1048576, Math.min(32 * 1048576, 32 * width))
function checkProgram(vm, init, step, bytes) {
  const fn = vm.manifest.functions.find(f => f.name === step)
  if (fn?.params.length !== 1 || fn.params[0].type !== 'int')
    throw TypeError('Expected pub fn ' + step + '(input: int).')
  if (init && !vm.manifest.functions.some(f => f.name === init && !f.params.length))
    throw TypeError('Expected pub fn ' + init + '().')
  const { width } = fixedLayout(vm)
  if (width < 1 || width * 2 > historyFor(bytes, width))
    throw RangeError('The replay budget needs room for at least two states.')
}
class History {
  constructor(vm, { maxHistory, interval, historyTicks }) {
    const { size, width, globals } = fixedLayout(vm)
    this.globals = globals
    this.memory = size ? new Uint8Array(vm.exports.memory.buffer, 0, size) : null
    this.width = width
    this.interval = interval
    this.blocks = Math.min(
      Math.ceil(historyTicks / interval) + 1,
      Math.floor(historyFor(maxHistory, width) / width),
    )
    this.slots = new Array(this.blocks)
    this.latest = 0
    this.first = 0
    this.used = 0
    this.save(0)
  }
  save(tick) {
    if (tick % this.interval) return
    const index = (tick / this.interval) % this.blocks
    const slot = (this.slots[index] ??= {
      data: new Uint8Array(this.memory?.length ?? 0),
      values: new Float64Array(this.globals.length),
      time: -1,
    })
    if (slot.time === -1) this.used += this.width
    slot.time = tick
    if (this.memory) slot.data.set(this.memory)
    for (let i = 0; i < this.globals.length; i++) slot.values[i] = this.globals[i].value
    this.first = Math.max(this.first, tick - (this.blocks - 1) * this.interval)
  }
  dropBefore(tick) {
    // A block starts at a complete checkpoint. Its following inputs must
    // all still be in the command ring, including after a backward branch.
    const first = Math.ceil(tick / this.interval) * this.interval
    this.first = Math.max(this.first, first)
  }
  restore(tick) {
    const index = Math.floor(tick / this.interval) % this.blocks
    const saved = this.slots[index]
    if (!saved || saved.time !== tick - (tick % this.interval)) throw Error('Missing checkpoint.')
    if (this.memory) this.memory.set(saved.data)
    for (let i = 0; i < this.globals.length; i++) this.globals[i].value = saved.values[i]
    return saved.time
  }
  dispose() {
    this.slots = []
    this.globals = []
    this.memory = null
    this.used = 0
  }
}

export class TickLoop {
  #machine
  #config
  #history
  #keys
  #cursor = 0
  #base = 0
  #carry = 0
  #closed = false
  #lostPrefix = false
  #audio
  #listen(listener) {
    this.#require()
    if (this.#audio) throw Error('This clock already has an audio output.')
    this.#audio = listener
    return () => {
      if (this.#audio === listener) this.#audio = undefined
    }
  }
  constructor(source, options = {}) {
    // Keep the symbolic link off the class declaration. A computed
    // method would retain the compiler in precompiled board players.
    this[audioLink] = this.#listen
    const {
      init = 'start',
      step = 'advance',
      hz = 120,
      maxBytes = 1024 * 1024,
      maxHistory,
      historyTicks = 3600,
      interval = 30,
      commandLimit = 36000,
      budget = 300000,
      validate,
      probe,
    } = options
    natural(hz, 1, 1000, 'ticks per second')
    natural(interval, 1, 600, 'checkpoint interval')
    natural(historyTicks, interval, 1000000, 'retained ticks')
    natural(commandLimit, historyTicks + interval, 2000000, 'recorded commands')
    if (maxHistory !== undefined) natural(maxHistory, 16, 128 * 1024 * 1024, 'history bytes')
    this.#config = {
      init,
      step,
      hz,
      maxHistory,
      historyTicks,
      interval,
      budget,
      maxBytes,
      validate,
      probe,
    }
    this.#keys = options.byteInputs ? new Uint8Array(commandLimit) : new Int32Array(commandLimit)
    this.#machine = this.#newMachine(source)
    this.#history = new History(this.vm, this.#config)
  }
  #newMachine(source) {
    const { maxBytes, budget, validate, probe, init, step, maxHistory } = this.#config
    const machine = new LiveModule(source, {
      optimize: 'speed',
      maxBytes,
      budget,
      validate,
      probe: vm => {
        checkProgram(vm, init, step, maxHistory)
        return probe?.(vm)
      },
    })
    if (init) machine.call(init)
    return machine
  }
  #require() {
    if (this.#closed) throw Error('The game session was disposed.')
  }
  get vm() {
    this.#require()
    return this.#machine.vm
  }
  get source() {
    this.#require()
    return this.#machine.source
  }
  get tick() {
    return this.#base + this.#cursor
  }
  get hz() {
    return this.#config.hz
  }
  get earliest() {
    return this.#base + this.#history.first
  }
  get latest() {
    return this.#base + this.#history.latest
  }
  get fraction() {
    return this.#carry
  }
  get replayable() {
    return !this.#closed && !this.#lostPrefix && this.#base === 0
  }
  get historyBytes() {
    return this.#history.used + this.#keys.byteLength
  }
  get frameBytes() {
    return this.#history.width
  }
  get canUndo() {
    this.#require()
    return this.#machine.canUndo
  }
  get undoInfo() {
    this.#require()
    return this.#machine.undoInfo
  }
  get lastRollback() {
    this.#require()
    return this.#machine.lastRollback
  }
  reset() {
    this.#require()
    this.#machine = this.#newMachine(this.source)
    this.#cursor = 0
    this.#base = 0
    this.#lostPrefix = false
    this.#newTape()
  }
  #newTape() {
    this.#base = this.tick
    this.#cursor = 0
    this.#history.dispose()
    this.#history = new History(this.vm, this.#config)
    this.#carry = 0
    this.#audio?.('sync', this.vm)
  }
  replace(source) {
    this.#require()
    this.#machine.replace(source)
    // Transfer preserves the old initial state even at tick zero. The new
    // program may initialise it differently when replaying from scratch.
    this.#lostPrefix = true
    this.#newTape()
  }
  undo() {
    this.#require()
    if (!this.#machine.undo()) return false
    this.#restartTape()
    return true
  }
  #restartTape() {
    // The edit started this tape. If the old columns cannot hold the
    // latest state, both the VM and its input clock return to that tick.
    if (this.lastRollback.progressReverted) this.#cursor = 0
    this.#newTape()
  }
  #run(input) {
    try {
      return this.#machine.call(this.#config.step, input)
    } catch (error) {
      if (error.reverted) this.#restartTape()
      throw error
    }
  }
  step(input = 0) {
    this.#require()
    if (this.#keys.BYTES_PER_ELEMENT === 1) natural(input, 0, 255, 'input')
    else natural(input, -2147483648, 2147483647, 'input')
    const answer = this.#run(input)
    // Seeking can restore a checkpoint but cannot recover an overwritten
    // input. Only reset starts a recording with its full prefix intact.
    if (this.#cursor >= this.#keys.length) this.#lostPrefix = true
    this.#keys[this.#cursor % this.#keys.length] = input
    this.#cursor++
    this.#history.latest = this.#cursor
    if (this.#cursor > this.#keys.length) this.#history.dropBefore(this.#cursor - this.#keys.length)
    this.#history.save(this.#cursor)
    this.#audio?.('step', this.vm)
    return answer
  }
  // Following the next saved input commits one presentable step without
  // truncating the tape. A random seek only reconstructs simulation state.
  stepRecorded() {
    this.#require()
    if (this.#cursor >= this.#history.latest) return false
    this.#run(this.#keys[this.#cursor % this.#keys.length])
    this.#cursor++
    this.#carry = 0
    this.#audio?.('step', this.vm)
    return true
  }
  advance(seconds, input = 0) {
    this.#require()
    if (!Number.isFinite(seconds) || seconds < 0)
      throw RangeError('Expected a non-negative frame duration.')
    this.#carry += Math.min(0.1, seconds) * this.hz
    let n = 0
    while (this.#carry + 1e-10 >= 1) {
      this.step(typeof input === 'function' ? input(this.tick) : input)
      this.#carry = Math.max(0, this.#carry - 1)
      n++
    }
    return n
  }
  seek(tick) {
    this.#require()
    natural(tick, this.earliest, this.latest, 'seek target')
    const at = tick - this.#base
    this.#cursor = this.#history.restore(at)
    while (this.#cursor < at) {
      this.#run(this.#keys[this.#cursor % this.#keys.length])
      this.#cursor++
    }
    this.#carry = 0
    this.#audio?.('sync', this.vm)
    return this.tick
  }
  commands() {
    this.#require()
    if (!this.replayable)
      throw Error('Start a new run to record from the beginning with the current script.')
    return this.#keys.slice(0, this.#cursor)
  }
  inspect(input = 0, options = {}) {
    this.#require()
    return recordTrace(this.source, {
      frames: 144,
      ...options,
      entry: this.#config.step,
      args: [input],
      from: this.vm,
      maxBytes: this.#config.maxBytes,
      budget: this.#config.budget,
    })
  }
  dispose() {
    if (this.#closed) return
    this.#closed = true
    this.#audio?.('dispose')
    this.#audio = undefined
    this.#history.dispose()
    this.#keys = new Int32Array()
    this.#machine = null
  }
}

const facts = [
  'tick',
  'score',
  'lights',
  'required',
  'jumps',
  'falls',
  'playerX',
  'playerY',
  'playerZ',
  'vx',
  'vy',
  'vz',
  'grounded',
  'won',
  'ride',
  'home',
  'shield',
  'closed',
]
function validatePlayer(vm) {
  const e = vm.exports
  if (e.nodeCount.value < 1 || e.nodeCount.value > vm.arrays['item.x'].length || e.tick.value < 0)
    throw Error('A rule changed the scene bounds.')
  for (const key of [
    'playerX',
    'playerY',
    'playerZ',
    'vx',
    'vy',
    'vz',
    'speed',
    'gravity',
    'jumpSpeed',
  ]) {
    const v = e[key].value
    if (!Number.isFinite(v) || Math.abs(v) > 1e8)
      throw Error(key + ' has left the simulation range.')
  }
}
export class Stage {
  #scene
  #rules
  #objects
  #booleans
  #loop
  constructor(input, options = {}) {
    const level = readScene(input)
    this.#scene = level
    this.#objects = ordered(level)
    this.#loop = new TickLoop(sceneSources(level), {
      maxBytes: sceneMemory(level),
      ...options,
      byteInputs: true,
      hz: stepRate,
      init: 'start',
      step: 'advance',
      validate: validatePlayer,
    })
    this.#booleans = new Set(this.vm.manifest.globals.filter(g => g.ty === 'bool').map(g => g.name))
  }
  get vm() {
    return this.#loop.vm
  }
  get loop() {
    return this.#loop
  }
  get level() {
    return readScene(this.#scene)
  }
  get objects() {
    return structuredClone(this.#objects)
  }
  get state() {
    const e = this.vm.exports
    return Object.fromEntries(
      facts.map(k => [k, this.#booleans.has(k) ? !!e[k].value : e[k].value]),
    )
  }
  get events() {
    const a = this.vm.arrays
    const n = this.vm.exports.messageCount.value
    const items = []
    for (let i = Math.max(0, n - 32); i < n; i++) {
      const j = i & 31
      const object = a['messages.node'][j]
      items.push({
        index: i,
        kind: events[a['messages.kind'][j]],
        tick: a['messages.at'][j],
        object,
        id: this.#objects[object]?.id,
      })
    }
    return items
  }
  get won() {
    return !!this.vm.exports.won.value
  }
  step(buttons = 0) {
    if (this.won) return false
    try {
      this.#loop.step(natural(buttons, 0, 31, 'buttons'))
    } catch (error) {
      this.#failed(error)
    }
    return true
  }
  stepRecorded() {
    try {
      return this.#loop.stepRecorded()
    } catch (error) {
      this.#failed(error)
    }
  }
  #failed(error) {
    if (error.reverted) {
      this.#scene.script = this.#rules
      this.#rules = undefined
    }
    throw error
  }
  seek(tick) {
    try {
      return this.#loop.seek(tick)
    } catch (error) {
      this.#failed(error)
    }
  }
  script(text) {
    const next = readScene({ ...this.#scene, script: text })
    this.#loop.replace(sceneSources(next))
    this.#rules = this.#scene.script
    this.#scene = next
  }
  undoScript() {
    if (!this.#loop.undo()) return false
    this.#scene.script = this.#rules
    this.#rules = undefined
    return true
  }
  reset() {
    this.#loop.reset()
    this.#rules = undefined
  }
  testSource() {
    return standalone(this.#scene, this.#loop.commands(), this.state)
  }
  replay() {
    return {
      format: 'veyra.replay.1',
      scene: this.level,
      commands: commandList(this.#loop.commands()),
      state: this.state,
    }
  }
  static fromReplay(data) {
    if (!data || data.format !== 'veyra.replay.1') throw Error('Expected a Veyra replay.')
    const commands = expandInputs(data.commands)
    const game = new Stage(data.scene)
    try {
      for (const input of commands) {
        if (!game.step(input)) throw Error('A replay continues after its final event.')
      }
      const state = game.state
      if (
        !data.state ||
        Object.keys(data.state).length !== Object.keys(state).length ||
        Object.entries(state).some(([k, v]) => !Object.hasOwn(data.state, k) || v !== data.state[k])
      )
        throw Error('Replay diverged from the recorded state.')
      return game
    } catch (error) {
      game.dispose()
      throw error
    }
  }
  dispose() {
    this.#loop.dispose()
  }
}
