// Radio keepers of different skill for the storm watch. Tests use them to set
// the medals and to check that a newcomer gets through the first hour.
export const keepers = {
  // dial: kHz per step. wait: steps before a new thought. lines: bearings
  // before a boat goes. aim: how far off the finger lands on the chart.
  // guess: how often two lines are enough. triage: the most urgent ship first.
  // plan: how often the best help is chosen between two hours.
  newcomer: { dial: 1.4, wait: 125, lines: 3, aim: 0.06, guess: 0, triage: 0, plan: 0 },
  regular: { dial: 2.6, wait: 45, lines: 3, aim: 0.026, guess: 0.35, triage: 0.6, plan: 0.3 },
  skilled: { dial: 4.5, wait: 16, lines: 3, aim: 0.01, guess: 0.85, triage: 1, plan: 1 },
}
const calls = 8
// Help in order of worth: boats, engines, patches, ears, flares.
const worth = [0, 1, 4, 6, 2, 3, 5, 7]
export function keep(vm, skill, { seed = 1, stop = 60 * 60 * 25, until } = {}) {
  const { e, a, get } = vm
  let r = seed >>> 0 || 1,
    steps = 0,
    goal = -1,
    busy = 0
  const sent = new Array(calls).fill(0)
  const random = () => {
    r ^= r << 13
    r ^= r >>> 17
    r ^= r << 5
    return (r >>> 0) / 4294967296
  }
  // Where the first two lines cross.
  function crossing(k) {
    const line = i => [a['station.x'][i], a['station.y'][i], a['wreck.a' + i][k]]
    const [x0, y0, p] = line(0),
      [x1, y1, q] = line(1)
    const n0 = [Math.cos(p), Math.sin(p)],
      n1 = [Math.cos(q), Math.sin(q)]
    const c0 = n0[0] * x0 + n0[1] * y0,
      c1 = n1[0] * x1 + n1[1] * y1,
      det = n0[0] * n1[1] - n0[1] * n1[0]
    return [(c0 * n1[1] - c1 * n0[1]) / det, (n0[0] * c1 - n1[0] * c0) / det]
  }
  const open = k => a['wreck.stage'][k] === 1
  function think() {
    // A boat first, when one is free and a ship is placed.
    if (e.freeBoats() > 0) {
      let best = -1,
        value = 1e9
      for (let k = 0; k < calls; k++) {
        if (!open(k) || sent[k] > steps) continue
        const need = random() < skill.guess && a['wreck.lines'][k] === 2 ? 2 : skill.lines
        if (a['wreck.lines'][k] < need || a['wreck.kind'][k] === 3) continue
        const v = skill.triage > random() ? a['wreck.left'][k] : k * 100
        if (v < value) [best, value] = [k, v]
      }
      if (best >= 0) {
        const [x, y] = crossing(best)
        const off = () => (random() + random() - 1) * skill.aim
        if (e.launch(x + off(), y + off()) >= 0) sent[best] = steps + 700
        return
      }
    }
    let best = -1,
      value = 1e9
    for (let k = 0; k < calls; k++) {
      if (!open(k) || (sent[k] > steps && a['wreck.lines'][k] >= 2)) continue
      const done = a['wreck.lines'][k] >= 3 && a['wreck.age'][k] < 600 && a['wreck.kind'][k] !== 3
      if (done) continue
      const v = skill.triage > random() ? a['wreck.left'][k] : k * 100 + (k === goal ? -1000 : 0)
      if (v < value) [best, value] = [k, v]
    }
    goal = best
  }
  while (get('phase') !== 2 && steps < stop && !until?.()) {
    if (get('phase') === 1) {
      const rank = [...a.shelf].map(k => worth.indexOf(k))
      const best = rank.indexOf(Math.min(...rank))
      e.takeAid(random() < skill.plan ? best : Math.floor(random() * 3))
      sent.fill(0)
      goal = -1
      continue
    }
    if (busy-- <= 0) {
      const held = goal >= 0 && open(goal) && a['wreck.lines'][goal] < 3
      if (!held || random() < 0.12) think()
      busy = skill.wait * (0.6 + 0.8 * random())
    }
    if (goal >= 0 && open(goal)) {
      const gap = a['wreck.khz'][goal] - get('khz')
      if (Math.abs(gap) > 1.2)
        e.dialTo(get('khz') + Math.max(-skill.dial, Math.min(skill.dial, gap)))
    }
    e.stormStep()
    steps++
  }
  return {
    hours: get('hours'),
    score: get('fame'),
    souls: get('souls'),
    steps,
    losses: get('losses'),
  }
}
