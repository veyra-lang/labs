// Headless runs. A run is a tape of commands, one integer per tick. It can
// come from a file, from bot.mjs or from random buttons with a seed.
import { existsSync, readFileSync as read, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compactCommands, encodeInput, expandCommands } from '../play/index.mjs'
import { gameLimits, inside, ProjectError } from './project.mjs'

export const replayFormat = 'veyra.app-replay.1'

/** A small seeded generator. The same seed gives the same run everywhere. */
export function seeded(seed) {
  let s = (Number(seed) | 0) ^ 0x6d2b79f5
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// Hold a random set of buttons for a while. It finds crashes and dead ends,
// it does not play well.
function monkey({ project, random, pointer }) {
  let left = 0,
    command = 0
  return () => {
    if (left-- <= 0) {
      left = 4 + Math.floor(random() * project.hz * 0.8)
      command = encodeInput(project, {
        actions: project.actions.filter(() => random() < 0.3).map(a => a.id),
        pointer: pointer ? { x: random(), y: random(), down: random() < 0.6 } : undefined,
      })
    }
    return command
  }
}
export async function loadBot(game, path) {
  const target = inside(game.dir, path)
  if (!existsSync(target)) throw new ProjectError('Missing file ' + path + '.', { file: path })
  const module = await import(pathToFileURL(target) + '?t=' + Date.now())
  if (typeof module.default !== 'function')
    throw new ProjectError('Export a default function from ' + path + '.', {
      file: path,
      hint: 'export default ({ input }) => ({ state }) => input("right")',
    })
  return module.default
}
export function botPlayer(game, sim, create, seed) {
  const { project } = game
  const random = seeded(seed)
  const input = (...actions) => {
    const last = actions.at(-1)
    const pointer = last && typeof last === 'object' ? actions.pop() : undefined
    return encodeInput(project, { actions: actions.filter(Boolean), pointer })
  }
  const next = create({ project, seed, random, input, sim, pointer: game.pointer })
  if (typeof next !== 'function')
    throw new ProjectError('The bot must return a function that is called on every tick.')
  return tick => {
    const command = next({ tick, state: sim.state, vm: sim.vm, sim })
    if (!Number.isInteger(command)) throw new ProjectError('Return input(...) from the bot.')
    return command
  }
}

export function readReplay(game, path) {
  let data
  try {
    data = JSON.parse(read(inside(game.dir, path), 'utf8'))
  } catch (error) {
    throw new ProjectError('Cannot read the replay ' + path + '. ' + error.message, { file: path })
  }
  if (data?.format !== replayFormat)
    throw new ProjectError('Expected "format": "' + replayFormat + '" in ' + path + '.', {
      file: path,
    })
  return { ...data, tape: expandCommands(data.commands) }
}
export function listReplays(game) {
  const dir = join(game.dir, 'replays')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter(name => name.endsWith('.json'))
    .sort()
    .map(name => 'replays/' + name)
}

/** Step a simulation to its end and collect what a reviewer needs. */
export function drive(game, sim, next, { ticks, trace = 0 }) {
  const { project } = game
  const tape = [],
    timeline = [],
    counts = Object.fromEntries(project.events.map(e => [e.id, 0])),
    range = {}
  const times = new Float64Array(ticks)
  let serial = 0,
    error = null
  const observe = () => {
    for (const v of sim.values) {
      const r = (range[v.id] ??= { min: v.value, max: v.value })
      r.min = Math.min(r.min, v.value)
      r.max = Math.max(r.max, v.value)
      r.last = v.value
    }
  }
  observe()
  if (trace) timeline.push(sim.state)
  while (tape.length < ticks && sim.result === 'running') {
    let command
    try {
      command = next(sim.tick)
      if (command === undefined) break
      const start = performance.now()
      sim.step(command)
      times[tape.length] = performance.now() - start
    } catch (cause) {
      error = { message: cause.message, tick: sim.tick, command }
      if (command === undefined) throw cause
      break
    }
    tape.push(command)
    const { playCount } = sim.vm.exports
    const kinds = sim.vm.arrays['playMessage.kind']
    for (serial = Math.max(serial, playCount.value - kinds.length); serial < playCount.value;) {
      const event = project.events[kinds[serial++ % kinds.length]]
      if (event) counts[event.id]++
    }
    observe()
    if (trace && sim.tick % trace === 0) timeline.push(sim.state)
  }
  const spent = times.slice(0, tape.length).sort()
  const at = q => spent[Math.min(spent.length - 1, Math.floor(q * spent.length))] ?? 0
  const round = n => Number(n.toFixed(4))
  const total = spent.reduce((n, t) => n + t, 0)
  return {
    outcome: error ? 'error' : sim.result,
    ticks: tape.length,
    seconds: Number((tape.length / project.hz).toFixed(3)),
    hash: sim.hash,
    state: sim.state,
    metrics: { values: range, events: counts },
    timing: {
      total: round(total),
      mean: round(tape.length ? total / tape.length : 0),
      p95: round(at(0.95)),
      max: round(spent.at(-1) ?? 0),
    },
    ...(trace ? { timeline } : {}),
    ...(error ? { error } : {}),
    tape,
  }
}

/** Choose the source of the buttons once for playtest, shot and record. */
export async function selectPlayer(game, { replay, bot, random, seed = 1 }) {
  if ([replay, bot, random].filter(Boolean).length > 1)
    throw new ProjectError('Choose one of --replay, --bot and --random.')
  if (replay) {
    const data = readReplay(game, replay)
    return {
      source: replay,
      replay: data,
      ticks: data.tape.length,
      open: () => tick => data.tape[tick],
    }
  }
  const path = bot ?? (!random && existsSync(join(game.dir, 'bot.mjs')) ? 'bot.mjs' : null)
  const create = path ? await loadBot(game, path) : monkey
  return {
    source: path ?? 'random',
    seed,
    ticks: game.project.hz * 120,
    open: (sim, n = seed) => botPlayer(game, sim, create, n),
  }
}

export function compareReplay(expected, run) {
  const changes = []
  for (const [key, value] of Object.entries(expected.state ?? {}))
    if (run.state[key] !== value) changes.push({ key, expected: value, actual: run.state[key] })
  if (expected.outcome !== run.outcome)
    changes.unshift({ key: 'outcome', expected: expected.outcome, actual: run.outcome })
  if (expected.tick !== run.ticks)
    changes.unshift({ key: 'ticks', expected: expected.tick, actual: run.ticks })
  return { ok: !changes.length && expected.hash === run.hash, changes }
}
export function toReplay(game, run) {
  return {
    format: replayFormat,
    game: game.project.name,
    hz: game.project.hz,
    outcome: run.outcome,
    tick: run.ticks ?? run.tick,
    hash: run.hash,
    state: run.state,
    commands: run.commands ?? compactCommands(run.tape),
  }
}
export function replayText(data) {
  const { commands, ...head } = data
  // One line of buttons per ten holds keeps a recording readable in a diff.
  const lines = []
  for (let i = 0; i < commands.length; i += 10)
    lines.push(
      '    ' +
        commands
          .slice(i, i + 10)
          .map(c => JSON.stringify(c))
          .join(', '),
    )
  return (
    JSON.stringify(head, null, 2).slice(0, -2) +
    ',\n  "commands": [\n' +
    lines.join(',\n') +
    '\n  ]\n}\n'
  )
}
export const maxTicks = gameLimits.commands
export const shorten = (game, path) => relative(game.dir, path) || '.'
