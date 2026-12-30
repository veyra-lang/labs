// Listeners of different skill for the listening dive. Tests use them to set
// the medals and to check that a newcomer gets through the first water.
export const listeners = {
  // late: steps behind the song. shake: how far the hand wanders. focus: how
  // often a steady moment is used. wary: narrows the band beside an engine.
  newcomer: { late: 15, shake: 90, focus: 0.1, wary: 0.1, reach: 24 },
  regular: { late: 9, shake: 48, focus: 0.45, wary: 0.6, reach: 8 },
  skilled: { late: 4, shake: 16, focus: 0.95, wary: 1, reach: -4 },
}
const calls = 12
export function listen(vm, skill, { seed = 1, stop = 60 * 60 * 20, until, choose } = {}) {
  const { e, a, get } = vm
  let r = seed >>> 0 || 1,
    steps = 0,
    hand = 500,
    wander = 0,
    goal = 0,
    sharp = false
  const random = () => {
    r ^= r << 13
    r ^= r >>> 17
    r ^= r << 5
    return (r >>> 0) / 4294967296
  }
  while (get('mood') !== 2 && steps < stop && !until?.()) {
    if (get('mood') === 1) {
      e.diveTo(choose?.(a.waters) ?? 0)
      continue
    }
    const now = get('moment')
    let best = -1
    for (let i = 0; i < calls && i < get('songs'); i++) {
      if (a['call.stage'][i] === 2 || now < a['call.from'][i] + Math.max(-20, skill.reach)) continue
      if (best < 0) best = i
    }
    let slope = 0
    if (best >= 0) {
      const from = a['call.from'][best],
        span = a['call.span'][best]
      const at = d => e.songAt(best, Math.max(0, Math.min(1, (now + d - from) / span)))
      hand = at(-skill.late + 5)
      slope = Math.abs(at(8) - at(0))
    }
    if (steps % 22 === 0) {
      goal = (random() * 2 - 1) * skill.shake
      const engine = e.engineAt(Math.round(hand), 80) && random() < skill.wary
      sharp = best >= 0 && ((slope < 60 && random() < skill.focus) || engine)
    }
    wander += (goal - wander) * 0.1
    e.listenStep(Math.round(hand + wander), sharp)
    steps++
  }
  return { score: get('score'), legs: get('legs'), steps, spotless: get('spotless') }
}
