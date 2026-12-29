// An immutable recording enters a disposable worker. Only bounded observations
// and the requested function can leave it. The original tape is never rewritten.
import { Stage } from '@veyra-lang/engine/runtime'
import { sampleScene } from '@veyra-lang/engine/templates'
import { expandInputs, sceneSources } from '@veyra-lang/engine/scene'
import { Game, expandCommands, gameSources } from '@veyra-lang/engine/play'
import { Playtest } from '@veyra-lang/engine/playtest'
import { summarizeRuns } from '@veyra-lang/engine/compare'
import { focus, patchFunction } from '@veyra-lang/veyra/context'

function orchard() {
  const game = new Stage(sampleScene('orchard'))
  try {
    for (const word of expandInputs([
      [2, 89],
      [18, 100],
      [2, 177],
    ]))
      game.step(word)
    return game.replay()
  } finally {
    game.dispose()
  }
}
function unpack(input) {
  const tape = input === null ? orchard() : JSON.parse(input)
  const stage = tape?.format === 'veyra.replay.1'
  if (!stage && tape?.format !== 'veyra.game-replay.1')
    throw Error('Attach a Studio board or stage recording.')
  const Host = stage ? Stage : Game
  const run = Host.fromReplay(tape)
  try {
    const source = stage ? run.level : run.project
    const commands = stage ? expandInputs(tape.commands) : expandCommands(tape.commands)
    return {
      Host,
      source,
      commands,
      state: run.state,
      kind: stage ? 'stage' : 'board',
      hz: run.loop.hz,
    }
  } finally {
    run.dispose()
  }
}
function keysOf(state, fields) {
  const keys = fields ?? Object.keys(state).slice(0, 16)
  if (
    !Array.isArray(keys) ||
    !keys.length ||
    keys.length > 16 ||
    new Set(keys).size !== keys.length ||
    keys.some(name => typeof name !== 'string' || !Object.hasOwn(state, name))
  )
    throw Error('Select up to 16 different fields from the recording.')
  return keys
}
function pick(state, keys) {
  return Object.fromEntries(keys.map(k => [k, state[k]]))
}
function snapshot(run, tick, fields) {
  const { Host, source, commands, state } = run
  if (!Number.isInteger(tick) || tick < 0 || tick > commands.length)
    throw Error('Select a tick within this recording.')
  const keys = keysOf(state, fields)
  const copy = new Host(source)
  try {
    for (let i = 0; i < tick; i++) if (!copy.step(commands[i])) throw Error('An input was refused.')
    return { tick, command: tick ? commands[tick - 1] : null, state: pick(copy.state, keys) }
  } finally {
    copy.dispose()
  }
}
// Return a compact receipt even if many fields changed. A caller can
// request the first unexpected tick to inspect that failure in detail.
function checkChanges(requested, patch, result) {
  const { ticks, tracks, stopA, stopB } = result
  const stoppedAt = [stopA, stopB]
  const value = n => (Object.is(n, -0) ? '-0' : n)
  const changed = []
  let unexpected = 0,
    firstUnexpected = null
  for (const row of tracks) {
    if (row.first === null) continue
    const diff = {
      name: row.key,
      first: row.first,
      ticks: row.count,
      before: value(row.firstValues[0]),
      after: value(row.firstValues[1]),
      final: row.final.map(value),
    }
    if (requested.includes(row.key)) changed.push(diff)
    else {
      unexpected++
      if (!firstUnexpected || row.first < firstUnexpected.first) firstUnexpected = diff
    }
  }
  const missing = requested.filter(key => !changed.some(row => row.name === key))
  const ok = !missing.length && !unexpected && stoppedAt[0] === stoppedAt[1]
  return {
    ok,
    target: patch.target,
    checks: patch.checks,
    changed: patch.changed,
    fieldsChecked: tracks.length,
    ticks,
    changes: changed,
    stoppedAt,
    ...(ok
      ? {}
      : {
          diagnostic: {
            code: 'V_REPLAY_EXPECTATION',
            message:
              'A requested change was absent, another observation changed or a run stopped early.',
          },
          missing,
          unexpected,
          firstUnexpected,
        }),
  }
}

export async function inspect(input, tool, args) {
  const run = unpack(input)
  const { Host, source, commands, state, kind, hz } = run
  if (tool === 'game_summary') {
    return {
      ok: true,
      kind,
      title: source.name,
      hz,
      ticks: commands.length,
      final: state,
      objects: kind === 'stage' ? source.nodes.length : source.objects.length,
    }
  }
  if (tool === 'game_at') return { ok: true, ...snapshot(run, args.tick, args.fields) }
  if (tool === 'game_timing' || tool === 'game_sweep') {
    const lab = new Playtest(source, commands)
    try {
      if (tool === 'game_sweep') {
        const { work, ...result } = lab.sweep(args.action, args.index ?? 0, {
          first: args.first,
          last: args.last,
        })
        return { ok: true, hz, ...result, steps: work.steps }
      }
      const available = Array.from(
        new Set([...lab.fields.map(row => row.id), 'won', 'lost']),
      ).filter(key => Object.hasOwn(state, key))
      if (!args.action)
        return { ok: true, actions: lab.actions, fields: available, ticks: lab.ticks, hz }
      const change = {
        action: args.action,
        index: args.index ?? 0,
        pressBy: args.pressBy ?? 0,
        releaseBy: args.releaseBy ?? 0,
      }
      const w = lab.window(change.action, change.index)
      const suggested = [
        'playerX',
        'playerY',
        'playerZ',
        'vx',
        'vy',
        'vz',
        'score',
        'won',
        'lost',
        ...available,
      ]
      const fields =
        args.fields ??
        Array.from(new Set(suggested.filter(key => available.includes(key)))).slice(0, 16)
      const result = lab.compare(change, { fields })
      return {
        ok: true,
        window: w,
        change,
        fields,
        firstInput: result.input,
        firstObservation: result.first,
        changedFields: result.tracks
          .filter(t => t.first !== null)
          .map(t => ({ name: t.key, first: t.first, ticks: t.count })),
        changedTicks: result.count,
        original: result.before,
        proposed: result.after,
      }
    } finally {
      lab.dispose()
    }
  }
  const stage = kind === 'stage'
  const units = stage ? sceneSources(source) : gameSources(source)
  const { name: file, source: script } = units.pop()
  const common = { file, dependencies: units, maxBytes: 16777216 }
  if (tool === 'game_rule') {
    const result = await focus(script, {
      ...common,
      target: args.target,
      goal: args.goal,
      maxChars: args.maxChars ?? 4000,
    })
    // Only the plain text section the compiler selected is returned.
    return result
  }
  if (tool !== 'game_compare') throw Error('Unknown replay operation.')
  const expected = args.only
  if (expected?.length) keysOf(state, expected)
  const keys = expected === undefined ? keysOf(state, args.fields) : Object.keys(state)
  const patch = await patchFunction(script, {
    ...common,
    target: args.target,
    revision: args.revision,
    find: args.find,
    replacement: args.replacement,
    tests: args.tests,
  })
  if (!patch.ok) return patch
  const edited = { ...source, [stage ? 'script' : 'source']: patch.source }
  const result = summarizeRuns(
    commands,
    () => new Host(source),
    () => new Host(edited),
    { fields: keys },
  )
  if (expected !== undefined) return checkChanges(expected, patch, result)
  return {
    ok: true,
    target: patch.target,
    checks: patch.checks,
    changed: patch.changed,
    fields: keys,
    changedFields: result.tracks
      .filter(t => t.first !== null)
      .map(t => ({ name: t.key, first: t.first, ticks: t.count })),
    first: result.firstFrame,
    changedTicks: result.count,
    final: result.finalFrame,
    stoppedAt: [result.stopA, result.stopB],
  }
}
