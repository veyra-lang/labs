// Medals for the storm watch. The watch counts hours. The daily storm is four
// hours long and a skilled keeper sits through it first.
import { keep, keepers } from './keeper.mjs'

export const stormMarks = [3, 6, 9]
export const dailyFirst = 2
export const dailyHours = 4
export function dailyStorm(vm, seed) {
  let best = 0
  for (let i = 1; i <= 3; i++) {
    vm.e.stormStart(seed, dailyFirst)
    const run = keep(vm, keepers.skilled, {
      seed: i * 77,
      until: () => vm.get('hours') >= dailyHours,
    })
    best = Math.max(best, run.score)
  }
  return [0.35, 0.72, 0.93].map(k => Math.round((best * k) / 50) * 50)
}
