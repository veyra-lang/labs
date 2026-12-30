// Operators of different skill for the live wire. Tests use them to set the
// medals and to check that a newcomer gets through the opening.
export const operators = {
  // slip: steps early or late. blind: how often noise goes unseen. fooled: how
  // often a fake is sent. plan: reads both queues before choosing.
  newcomer: { early: 5, late: 34, blind: 0.22, fooled: 0.4, plan: 0.35 },
  regular: { early: 4, late: 18, blind: 0.06, fooled: 0.1, plan: 0.8 },
  skilled: { early: 2, late: 9, blind: 0.01, fooled: 0.02, plan: 1 },
}
const line = 8
export function operate(vm, skill, { seed = 1, stop = 60 * 60 * 30, until } = {}) {
  const { e, a, get } = vm
  let r = seed >>> 0 || 1
  const random = () => {
    r ^= r << 13
    r ^= r >>> 17
    r ^= r << 5
    return (r >>> 0) / 4294967296
  }
  let aim = null,
    steps = 0
  const at = (key, lane) => a['item.' + key][lane * line]
  const choose = () => {
    const list = [0, 1].filter(l => get(l ? 'queueB' : 'queueA') > 0)
    const good = list.filter(l => at('kind', l) !== 2 || random() < skill.fooled / 6)
    if (!good.length) return null
    if (good.length === 2 && random() < skill.plan) {
      const ends = good.map(l => {
        const start = Math.max(get('clock'), e.frontOpening(l)),
          width = at('size', l) * get('byteSteps')
        const other = at('left', 1 - l) - (start + width - get('clock'))
        return [other < 25 ? 1e5 - other : start - at('left', l) / 40, l]
      })
      return ends.sort((x, y) => x[0] - y[0])[0][1]
    }
    return good[Math.floor(random() * good.length)]
  }
  while (get('phase') !== 2 && steps < stop && !until?.()) {
    if (get('phase') === 1) {
      // A spare fuse first, then whatever is new.
      const want = [0, 1, 3, 4, 2, 5, 6, 7]
      const slots = [0, 1, 2].sort((x, y) => want.indexOf(a.stall[x]) - want.indexOf(a.stall[y]))
      e.takePart(slots[0])
      aim = null
      continue
    }
    if (!aim) {
      const lane = choose()
      if (lane !== null) {
        const seen = random() >= skill.blind
        const best = seen ? e.frontOpening(lane) : Math.max(get('edge'), get('clock'))
        const slip = -skill.early + random() * (skill.early + skill.late)
        aim = { lane, at: Math.max(get('clock') + 5, best + slip), born: at('born', lane) }
      }
    }
    if (aim && at('born', aim.lane) !== aim.born) aim = null
    if (aim && get('clock') >= aim.at) {
      e.livePress(aim.lane)
      aim = null
    }
    e.liveStep()
    steps++
  }
  return { points: get('points'), shifts: get('shifts'), steps, fuses: get('fuses') }
}
