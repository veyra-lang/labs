// Local, portable inputs. A file cannot supply positions, geometry or
// executable code. Every claimed result is replayed on a fresh module.
import { planDescent } from './almanac.mjs'
import { runtime } from './runtime.mjs'
export const recordLimit = 65536
// The previous scene used exactly these 50 trails and four classic slopes.
// Earlier releases only knew the classic format. All versions must pass
// the same command-by-command replay and final state checks below.
const signalLight = 'ca0a59147a2ce4098f4b32a4d37becbc0191fb015e8e2af6e5a5163e4937acbe'
const foxLight = 'b11965df3bdc86f28f64047ee86827ebdc9c08df60d84de0294e7b49bb446005'
const legacyLight = '42fb146779ec40f8286e753206c03732d5d77ed45e2839dbc38776219e1b3486'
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
      format: s.expedition ? 'veyra.signals.1' : 'veyra.light.1',
      ...(s.expedition ? { expedition: s.expedition } : {}),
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
  const trail = take?.format === 'veyra.signals.1'
  demand(take && (trail || take.format === 'veyra.light.1'))
  demand(
    take.rules === rules ||
      take.rules === signalLight ||
      (!trail && (take.rules === foxLight || (take.rules === legacyLight && take.course < 3))),
    'rules',
  )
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
  if (trail) fields.push('expedition')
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
  if (trail) {
    demand(planDescent(game, take.expedition, mode === 2 ? 2 : 0))
    demand(game.state.course === course)
  } else demand(e.prepare(course, mode === 2 ? 2 : 0))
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
