// Only the verifier knows another driver's time. Links carry an author tag,
// not a claim, a credential or a fragment of a private replay.
import { splitsFrom } from '../attack.mjs'
import { driverTag } from './meta.mjs'

const clean = { id: 'none', name: 'Solo', label: 'No ghost' }
const real = row =>
  row?.time > 0 && Number.isSafeInteger(row.ghost) && row.ghost > 0 && !!driverTag(row.tag)
export function goals(data, local = 0, requested = '') {
  const { me, next, champion, rival } = data?.targets ?? {}
  const best = local && (!me?.time || local < me.time) ? local : me?.time || local || 0
  const list = [clean]
  function add(id, label, row) {
    if (!real(row)) return
    const same = list.find(g => g.ghost === row.ghost)
    if (same) return same
    const goal = { ...row, id, label }
    list.push(goal)
    return goal
  }
  let own
  if (best) {
    const localBest = local && (!me || local <= me.time + 0.0005)
    if (localBest) {
      own = { id: 'best', name: 'Your best', label: 'Personal', time: best }
      list.push(own)
    } else own = add('personal', 'Personal', me)
  }
  const nearby = next?.time < best && add('next', 'Next faster', next)
  const target = add('challenge', 'Challenge', rival)
  if (champion?.tag !== me?.tag) add('record', 'World record', champion)
  // No first-run shadow. A direct challenge remains available as a choice.
  const pick = best
    ? requested && target?.tag === requested
      ? target
      : nearby || own || clean
    : clean
  return { list, pick, best }
}

export function targetLine(goal, got, track, marks) {
  if (
    !real(goal) ||
    got?.view?.track !== track ||
    got.tag !== goal.tag ||
    got.view.laps !== 1 ||
    got.view.daily ||
    !Number.isFinite(got.time) ||
    Math.abs(got.time - goal.time) > 0.0006 ||
    !Array.isArray(got.path) ||
    !got.path.length
  )
    return null
  return { ...goal, line: got.path, splits: splitsFrom(got.path, marks) }
}
