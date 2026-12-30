// Medals of the spirit night. The night counts waves. The daily night is four
// waves with one lantern more. A newcomer holds two nights of five. A skilled
// scribe keeps it first to set the silver and the gold.
import { scribes, vigil } from './scribe.mjs'

export const nightMarks = [4, 8, 14]
export const dailyFirst = 2
export const dailyWaves = 4
export function dailyNight(vm, seed) {
  let best = 0
  for (let i = 1; i <= 3; i++) {
    vm.e.nightStart(seed, dailyFirst)
    const run = vigil(vm, scribes.skilled, {
      seed: i * 77,
      until: () => vm.get('waves') >= dailyWaves,
    })
    best = Math.max(best, run.score)
  }
  return [0.45, 0.94, 0.99].map(k => Math.round((best * k) / 10) * 10)
}
