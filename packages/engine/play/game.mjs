import { TickLoop } from '../runtime.mjs'
import { gameLimits, readGame } from './format.mjs'
import { compactCommands, expandCommands, gameTestSource, sources } from './source.mjs'
import { readers } from './frame.mjs'

function atMost(n, max, name) {
  if (!Number.isInteger(n) || n < 1 || n > max)
    throw RangeError('Choose ' + name + ' from 1 through ' + max + '.')
  return n
}
export class Game {
  #project
  #loop
  #previous
  constructor(input, options = {}) {
    const p = (this.#project = readGame(input))
    const interval = options.interval ?? Math.ceil(p.hz / 4)
    this.#loop = new TickLoop(sources(p), {
      init: 'playReset',
      step: 'playStep',
      hz: p.hz,
      interval,
      maxBytes: atMost(options.maxBytes ?? gameLimits.bytes, gameLimits.bytes, 'memory bytes'),
      budget: atMost(options.budget ?? gameLimits.budget, gameLimits.budget, 'fuel per tick'),
      commandLimit: atMost(
        options.commandLimit ?? gameLimits.commands,
        gameLimits.commands,
        'recorded commands',
      ),
      maxHistory: options.maxHistory ?? 6 * 1024 * 1024,
      historyTicks: options.historyTicks ?? p.hz * 60,
      probe: vm => {
        readers(p, vm)
      },
      validate: (vm, entry) =>
        readers(p, vm).validate(entry === 'playReset' ? 0 : this.#loop.tick + 1),
    })
  }
  get vm() {
    return this.#loop.vm
  }
  get loop() {
    return this.#loop
  }
  get project() {
    return structuredClone(this.#project)
  }
  get tick() {
    return this.#loop.tick
  }
  get state() {
    return readers(this.#project, this.vm).state()
  }
  get result() {
    return readers(this.#project, this.vm).result()
  }
  get values() {
    return readers(this.#project, this.vm).values()
  }
  get events() {
    return readers(this.#project, this.vm).events()
  }
  frame() {
    return readers(this.#project, this.vm).frame()
  }
  step(command = 0) {
    if (this.result !== 'running') return false
    try {
      this.#loop.step(command)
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
      this.#project.source = this.#previous
      this.#previous = undefined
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
  replace(source) {
    const next = readGame({ ...this.#project, source })
    this.#loop.replace(sources(next))
    this.#previous = this.#project.source
    this.#project.source = source
  }
  undoScript() {
    if (!this.#loop.undo()) return false
    this.#project.source = this.#previous
    this.#previous = undefined
    return true
  }
  reset() {
    this.#loop.reset()
    this.#previous = undefined
  }
  replay() {
    const commands = compactCommands(this.#loop.commands())
    return { format: 'veyra.game-replay.1', project: this.project, commands, state: this.state }
  }
  testSource() {
    return gameTestSource(this.#project, this.#loop.commands(), this.state)
  }
  static fromReplay(data) {
    if (data?.format !== 'veyra.game-replay.1') throw TypeError('Expected a Veyra game replay.')
    const commands = expandCommands(data.commands)
    const game = new Game(data.project)
    try {
      for (const command of commands) {
        if (!game.step(command)) throw Error('The recording continues after the game ended.')
      }
      const state = game.state
      if (
        !data.state ||
        Object.keys(data.state).length !== Object.keys(state).length ||
        Object.entries(state).some(
          ([key, value]) => !Object.hasOwn(data.state, key) || data.state[key] !== value,
        )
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
