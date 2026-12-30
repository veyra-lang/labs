// Medals for the night descent. The descent counts filled orders. The daily roll
// has twelve pictures and a skilled diver takes it first.
import { dive, divers } from './diver.mjs'

export const descentMarks = [12, 24, 40]
export const dailyRoll = 12
export const zones = ['Sunlit shelf', 'Twilight', 'Midnight', 'Abyss', 'Trench']
export const zoneAt = orders => Math.min(zones.length - 1, Math.floor(orders / 6))
export function dailyMarks(vm, seed) {
  let best = 0
  for (let i = 1; i <= 3; i++) {
    vm.e.descend(seed)
    const run = dive(vm, divers.skilled, { seed: i * 77, until: () => vm.get('rung') >= dailyRoll })
    best = Math.max(best, run.score)
  }
  return [0.45, 0.78, 0.97].map(k => Math.round((best * k) / 50) * 50)
}
