// Three test players for Night mail. They see what the screen shows: the turn
// arrow, the sign on the next gate and the ring around the next box. They
// press the same keys, late and a little off, and never read the seed.
export const couriers = {
  newcomer: { pause: 14, slip: 0.14, aim: 2.7, nerve: 0.7, jump: 0.45, owl: 0.1 },
  regular: { pause: 9, slip: 0.06, aim: 1.7, nerve: 0.84, jump: 0.75, owl: 0.4 },
  skilled: { pause: 4, slip: 0.01, aim: 0.7, nerve: 0.98, jump: 0.98, owl: 0.9 },
}

export function carryMail(game, skill, { seed = 1, until = 99, limit = 200000, kits } = {}) {
  const { api: e, state: s, data } = game
  let n = Math.imul(seed, 2654435761) >>> 0
  const chance = () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return (n >>> 8) / 16777216
  }
  const wobble = () => chance() + chance() + chance() - 1.5
  // Which kit a sensible rider takes first.
  const taste = kits ?? [0, 4, 8, 1, 2, 5, 3, 7, 6]
  let axis = 0,
    wait = 0,
    box = -1,
    offset = 0,
    willing = true,
    gate = -1,
    hops = false,
    air = 0,
    cleared = 0,
    ticks = 0
  while (s.nightPhase !== 2 && cleared < until && ticks++ < limit) {
    if (s.phase === 5) {
      e.nightRide(1 / 60, 0, false, false)
      continue
    }
    if (s.nightPhase === 1) {
      cleared = s.nightLeg
      if (cleared >= until) break
      const tray = [...data.choice]
      const pick = tray.toSorted((a, b) => taste.indexOf(a) - taste.indexOf(b))[0]
      e.takeKit(tray.indexOf(pick))
      box = gate = -1
      continue
    }
    if (s.next !== gate) {
      gate = s.next
      hops = chance() < skill.jump
    }
    if (wait-- <= 0) {
      wait = skill.pause + Math.floor(chance() * skill.pause * 0.7)
      e.guidance()
      axis = chance() < skill.slip ? -axis : s.advice
    }
    if (s.cueBox !== box) {
      box = s.cueBox
      offset = wobble() * skill.aim
      const owl = data['post.kind'][box] === 2
      willing = chance() < (owl ? skill.owl : skill.nerve)
    }
    const owl = box >= 0 && data['post.kind'][box] === 2
    const sign = e.currentSign()
    let jump = (sign === 4 || sign === 10) && hops && e.signalWindow()
    if (owl && willing && s.cueError < 3.6 + offset && s.cueError > 0) jump = true
    // A key goes up again after a jump, as a finger does.
    air = jump ? air + 1 : 0
    e.nightStep(e.keys(axis, true, false, jump && air < 6))
    if (box >= 0 && willing && s.cueError <= 0.4 + offset && s.cueError > -6)
      if (!owl || s.height > 0.2) if (e.nightToss()) willing = false
  }
  return { cleared, postage: s.postage, delivered: s.delivered, chain: s.topChain, ticks }
}
