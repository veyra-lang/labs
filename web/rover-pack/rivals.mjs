// What the bots wear. Plain data and no browser code: the same numbers give the
// same field, so a replay and a server see what the player saw.
import { LINES, TIRES, plain, tidy } from './upgrades.mjs'
import { dice } from './race.mjs'

// How a bot spends its money: the lines it likes, with weights.
const MINDS = [
  { engine: 'electric', turbine: 3, tank: 2, intake: 1, gears: 1, wing: 1 },
  { engine: 'petrol', stage: 3, gears: 3, kit: 2, turbine: 1, frame: 1 },
  { engine: 'diesel', stage: 3, springs: 3, frame: 1, turbine: 1, kit: 1 },
  { engine: 'v8', stage: 3, turbine: 2, wing: 2, gears: 1, intake: 1 },
  { engine: 'electric', frame: 3, wing: 3, springs: 2, stage: 1, turbine: 1 },
  { engine: 'electric', kit: 3, springs: 2, stage: 2, turbine: 2, tank: 1 },
]
// Lines that make a rover faster. The others are for the eye: they do not count for how
// strong a rover is, and bots get them from their own dice, so that the field drives as before.
const SHOW = LINES.filter(l => l.steps[0].cost)
const SPEED = LINES.filter(l => !l.steps[0].cost)
const MOST = Object.fromEntries([['stage', 3], ...LINES.map(l => [l.id, l.steps.length])])

/** How many steps a build has. The turbine counts double: it does the most. */
export function steps(build) {
  const b = tidy(build)
  let n = b.stage + (b.engine === 'electric' ? 0 : 1) + b.turbine
  for (const l of SPEED) n += b[l.id]
  return n
}

/**
 * The tires that suit a circuit, the best first: grip and drag over its roads.
 * hold(tire) gives the mean grip when the weather changes the roads.
 */
export function suited(track, hold = null) {
  const share = Array(9).fill(0)
  for (const n of track.nodes) share[n.surf ?? n.surface] += 1 / track.nodes.length
  const score = t =>
    share.reduce(
      (sum, part, k) => {
        const deep = k >= 3 && k <= 5 ? 0.14 * t.sink : 0
        return sum + part * ((hold ? 0 : Math.min(1.15, t.grip[k])) - deep * 2 - t.roll * 3)
      },
      hold ? Math.min(1.15, hold(t)) : 0,
    )
  return TIRES.map(t => ({ id: t.id, score: score(t) }))
    .sort((a, b) => b.score - a.score)
    .map(t => t.id)
}

/**
 * The builds of `count` rivals. skill: 0, 1 or 2. mine: the build of the player,
 * so that the field grows with the garage. track, hold: for tires that suit it.
 */
export function rivals(count, skill = 1, seed = 1, mine = plain(), track = null, hold = null) {
  const roll = dice(Math.imul(seed | 0, 48271) + 77)
  const have = steps(mine)
  const good = track ? suited(track, hold) : ['road']
  const first = Math.floor(roll() * MINDS.length)
  return Array.from({ length: count }, (_, i) => {
    const mind = MINDS[(first + i) % MINDS.length]
    // One rival is a little poorer than the player and one is richer, by skill.
    const budget = Math.max(0, Math.round(have * (0.72 + 0.14 * skill) + (i % 3) - 1 + skill * 1.6))
    const b = plain()
    let left = budget
    if (left > 0) {
      b.turbine = 1
      left--
    }
    // Another engine is worth its money only for somebody who has some.
    if (budget >= 6 && mind.engine !== 'electric') {
      b.engine = mind.engine
      left--
    }
    const wishes = Object.keys(mind).filter(key => key !== 'engine')
    for (let guard = 0; left > 0 && guard < 90; guard++) {
      const open = [...wishes, ...SPEED.map(l => l.id)].filter(key => b[key] < MOST[key])
      if (!open.length) break
      const sum = open.reduce((a, key) => a + (mind[key] ?? 0.4) / (1 + b[key]), 0)
      let at = roll() * sum
      const key = open.find(k => (at -= (mind[k] ?? 0.4) / (1 + b[k])) <= 0) ?? open[0]
      b[key]++
      left--
    }
    // Good drivers look at the road before they choose their tires.
    b.tire = roll() < 0.35 + 0.3 * skill ? good[0] : roll() < 0.5 ? good[1] : 'road'
    // A rich bot looks like one: noses, shells, lamps.
    const luck = dice(Math.imul(seed | 0, 69621) + 31 * i + 5)
    for (const l of SHOW)
      b[l.id] = Math.max(
        0,
        Math.min(4, Math.round((budget / 30) * 4 * (0.4 + luck()) - 0.6 * luck())),
      )
    return tidy(b)
  })
}

/** The rover that drives the author lap of a circuit: good parts, nobody's best. */
export const author = track =>
  tidy({
    ...plain(),
    tire: suited(track)[0],
    stage: 1,
    turbine: 3,
    tank: 1,
    intake: 1,
    gears: 1,
    springs: 1,
    wing: 1,
    kit: 1,
    frame: 1,
  })
