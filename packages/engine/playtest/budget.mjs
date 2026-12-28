import { integer, playtestLimits } from './actions.mjs'

// A caller can lower, but never raise, the sandbox-wide batch limits.
// Check time at every trial and within long runs. Hosts can also stop the
// worker during compilation and expensive operations inside an individual tick.
export function budget({
  steps = playtestLimits.steps,
  milliseconds = playtestLimits.milliseconds,
  signal,
  progress,
} = {}) {
  integer(steps, 1, playtestLimits.steps, 'a replay budget')
  integer(milliseconds, 1, playtestLimits.milliseconds, 'a time budget')
  if (progress !== undefined && typeof progress !== 'function')
    throw TypeError('Expected a progress callback.')
  const start = performance.now()
  let used = 0
  function guard() {
    if (signal?.aborted) throw Error('Playtest cancelled.')
    if (performance.now() - start > milliseconds)
      throw RangeError('Playtest time limit reached. Try a shorter run.')
  }
  guard()
  return {
    steps,
    use(ticks = 1) {
      if (used + ticks > steps) throw RangeError('Playtest step limit reached. Try a shorter run.')
      if ((used & 63) === 0 || ticks !== 1) guard()
      used += ticks
    },
    advance(done, total) {
      guard()
      progress?.({ done, total, steps: used })
      guard()
    },
    finish() {
      guard()
      return { steps: used, milliseconds: performance.now() - start }
    },
  }
}
