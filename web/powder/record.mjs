// Local, portable inputs. A file cannot supply positions, geometry or
// executable code. Every claimed result is replayed on a fresh module.
import { runtime } from './runtime.mjs'
export const recordLimit = 65536
function finalState(game) {
  const { state: s, data } = game
  return {
    result: data['moment.outcome'][s.tip],
    design: data['moment.design'][s.tip],
    collisions: data['moment.hits'][s.tip],
    receipt: data['moment.receipt'][s.tip],
  }
}
export function archive(game, rules) {
  const { state: s, data } = game
  if (!s.tip) throw Error('empty')
  return (
    JSON.stringify({
      format: 'veyra.light.1',
      rules,
      course: s.course,
      mode: s.mode,
      guide: s.guideEnd,
      branch: s.branched ? s.forkTick : -1,
      commands: Array.from(data.buttons.subarray(0, s.tip)),
      ...finalState(game),
    }) + '\n'
  )
}
function demand(ok, error = 'format') {
  if (!ok) throw Error(error)
}
export function restore(binary, text, rules) {
  demand(typeof text === 'string' && text.length <= recordLimit, 'size')
  let take
  try {
    take = JSON.parse(text)
  } catch {
    throw Error('format')
  }
  demand(take && take.format === 'veyra.light.1')
  demand(take.rules === rules, 'rules')
  const { course, mode, guide, branch, commands } = take
  demand(Array.isArray(commands) && commands.length > 0 && commands.length <= 8100)
  const fields = [
    'format',
    'rules',
    'course',
    'mode',
    'guide',
    'branch',
    'commands',
    'result',
    'design',
    'collisions',
    'receipt',
  ]
  demand(
    Object.keys(take).length === fields.length && fields.every(key => Object.hasOwn(take, key)),
  )
  for (const name of [
    'course',
    'mode',
    'guide',
    'branch',
    'result',
    'design',
    'collisions',
    'receipt',
  ])
    demand(Number.isInteger(take[name]) && (take[name] | 0) === take[name])
  demand(
    mode >= 0 &&
      mode <= 2 &&
      guide >= 0 &&
      guide <= commands.length &&
      branch >= -1 &&
      branch <= commands.length,
  )
  demand(!(mode === 2 && guide > 0))
  const game = runtime(binary)
  const e = game.api
  demand(e.prepare(course, mode === 2 ? 2 : 0))
  for (const [index, word] of commands.entries()) {
    demand(
      Number.isInteger(word) && word >= 0 && word < 512 && e.recorded(word, index < guide),
      'input',
    )
  }
  demand(e.seal(take.receipt, branch, mode === 1), 'score')
  const result = finalState(game)
  for (const name of Object.keys(result)) demand(result[name] === take[name], 'score')
  return game
}
