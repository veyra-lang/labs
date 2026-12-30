// Medals of the spirit night. The night counts waves. The daily night is five
// waves and a skilled scribe keeps it first.
import { scribes, vigil } from './scribe.mjs'

export const nightMarks = [4, 8, 14]
export const dailyFirst = 3
export const dailyWaves = 5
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
  return [0.25, 0.68, 0.92].map(k => Math.round((best * k) / 50) * 50)
}
