// Scribes of different skill for the spirit night. They draw a sign, wait for
// the hand and choose what to strike. Tests use them to set the medals.
export const scribes = {
  // pace: seconds for one sign. slips: share of signs that fail. plan: how
  // often the sign that strikes most is found.
  newcomer: { pace: 1.6, slips: 0.22, plan: 0.25, roar: 0.35 },
  regular: { pace: 1.15, slips: 0.1, plan: 0.6, roar: 0.8 },
  skilled: { pace: 0.85, slips: 0.03, plan: 0.95, roar: 1 },
}
const host = 16
export function vigil(vm, skill, { seed = 1, stop = 60 * 60 * 20, until } = {}) {
  const { e, a, get } = vm
  let r = seed >>> 0 || 1,
    steps = 0,
    hand = 0,
    sign = -1
  const random = () => {
    r ^= r << 13
    r ^= r >>> 17
    r ^= r << 5
    return (r >>> 0) / 4294967296
  }
  const choose = () => {
    const value = [0, 0, 0, 0]
    let near = -1,
      far = -1,
      crowd = 0
    for (let i = 0; i < host; i++) {
      if (!a['spirit.alive'][i]) continue
      const way = a['spirit.way'][i],
        front = e.shows(i)
      crowd++
      if (front < 0) continue
      value[front] += 1 + (way > 620 ? 3 : 0) + way / 1000
      if (way > far) {
        far = way
        near = front
      }
    }
    if (near < 0) return -1
    if (get('breath') >= e.breathFull() && (far > 560 || crowd > 5) && random() < skill.roar)
      return 4
    if (random() < skill.plan) return value.indexOf(Math.max(...value))
    return near
  }
  while (get('phase') !== 2 && steps < stop && !until?.()) {
    if (get('phase') === 1) {
      const want = [0, 1, 5, 4, 2, 3, 7, 6]
      const best = [0, 1, 2].sort((x, y) => want.indexOf(a.tray[x]) - want.indexOf(a.tray[y]))
      e.takeCharm(best[0])
      sign = -1
      continue
    }
    if (sign < 0) {
      sign = choose()
      hand = Math.round(60 * skill.pace * (0.75 + random() * 0.5))
    } else if (--hand <= 0) {
      if (random() >= skill.slips) e.strike(sign)
      sign = -1
    }
    e.nightStep()
    steps++
  }
  return { waves: get('waves'), score: get('fame'), steps, life: get('life') }
}
