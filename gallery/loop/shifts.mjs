// Medals for the live wire. Live wire counts shifts. The daily circuit is
// four shifts: a newcomer finishes about every second one. A skilled operator
// plays it first to set the silver and the gold.
import { operate, operators } from './operator.mjs'

export const liveMarks = [3, 6, 10]
export const dailyFirst = 1
export const dailyShifts = 4
export function liveDay(vm, seed) {
  let best = 0
  for (let i = 1; i <= 5; i++) {
    vm.e.liveStart(seed, dailyFirst)
    const run = operate(vm, operators.skilled, {
      seed: i * 77,
      until: () => vm.get('shifts') >= dailyShifts,
    })
    best = Math.max(best, run.points)
  }
  return [0.55, 0.88, 0.98].map(k => Math.round((best * k) / 10) * 10)
}
