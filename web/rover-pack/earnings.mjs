// Solo and the linked career share the same rates. Nominal lap times are
// measured with an unmodified Courier. A slower clock or idling before the
// line never earns extra. See tools/rover-economy.mjs for the raw drive.
import { CLOSE } from './drama.mjs'

// [course metres, seconds per lap] in catalog order. An approximate distance
// only affects partial Survival runs. A full finish always pays for all laps.
export const effort = [
  [186, 21.5],
  [223, 25.5],
  [231, 26.9],
  [253, 32.3],
  [257, 30],
  [236, 35.6],
  [283, 31.2],
  [260, 31.1],
  [296, 36.5],
  [407, 46.3],
  [219, 34.6],
  [266, 37.1],
  [245, 33],
  [294, 39],
  [238, 32.3],
  [348, 49.4],
  [375, 46.2],
  [258, 31.2],
  [353, 43.3],
  [455, 63.6],
  [218, 30.6],
  [247, 40.3],
  [238, 33],
  [321, 51.2],
  [336, 47.5],
  [245, 33.9],
  [328, 43.2],
  [360, 45.2],
  [349, 44.5],
  [388, 53.3],
  [235, 38.7],
  [237, 34.6],
  [270, 32.9],
  [366, 63],
  [282, 49.6],
  [288, 38.5],
  [338, 41.3],
  [330, 51.4],
  [375, 49.5],
  [475, 60.8],
  [252, 30.5],
  [155, 22.6],
  [273, 31.2],
  [296, 36.1],
  [335, 36.8],
  [305, 37.5],
  [319, 39.9],
  [377, 37.1],
  [477, 53.1],
  [499, 57.3],
  [319, 47.2],
  [313, 32.5],
  [418, 47],
  [575, 59.9],
  [611, 69.3],
  [194, 21.6],
  [882, 87.8],
  [525, 53.3],
  [524, 54.4],
  [1073, 109],
  [1318, 135],
  [377, 39.4],
  [676, 75.3],
  [585, 62.1],
  [876, 93.2],
  [336, 42.9],
  [617, 65.2],
  [942, 98.2],
  [534, 57.2],
  [1159, 123.5],
  [1223, 132.4],
]

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const coinPay = (n = 0) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
const zero = () => ({ credits: 0, xp: 0, lines: [], seconds: 0 })

// The same quote drives the setup screen and the final receipt. Key each
// line so that the wallet can display old receipts in another language.
export function raceQuote(run) {
  const { track, mode, place, finished, field = 1, skill = 1, laps = 1, out, metres = 0 } = run
  const data = effort[track]
  if (
    !data ||
    run.helped ||
    !(finished || (out && metres > 0)) ||
    !['bots', 'trial', 'quick', 'daily', 'online', 'championship'].includes(mode)
  )
    return zero()
  const [length, reference] = data
  const driven = finished ? laps : clamp(metres / length, 0, laps)
  const opponents = Math.max(0, field - 1)
  const rival = opponents > 0 && mode !== 'trial'
  const crowd = rival ? Math.log2(opponents + 1) / Math.log2(21) : 0
  const size = clamp(crowd, 0, 1.6)
  const minutes = (reference * driven) / 60
  const beaten = Math.max(0, opponents + 1 - place) / Math.max(1, opponents)
  const verifiedRanked = mode === 'online' && run.ranked && run.players > 0
  const difficulty = mode === 'bots' ? clamp(skill, 0, 2) : mode === 'daily' ? 1.2 : 1
  const r = zero()
  r.seconds = Math.round(minutes * 60)
  // Round a running total, keeping the visible components equal to the sum.
  let value = 0,
    points = 0
  function add(id, name, gold, xp = 0) {
    value += gold
    points += xp
    const credits = Math.round(value) - r.credits
    const gain = Math.round(points) - r.xp
    r.credits += credits
    r.xp += gain
    if (credits || gain) r.lines.push({ id, name, credits, xp: gain })
  }
  const base = rival ? 28 : 25
  add(
    'drive',
    !finished ? 'Distance driven' : rival ? 'Race distance' : 'Timed lap',
    base * minutes,
    (rival ? 306 : 273) * minutes,
  )
  if (rival) {
    add('field', 'Starting grid', size * 3.4 * minutes, size * 16 * minutes)
    if (difficulty > 0)
      add(
        'difficulty',
        mode === 'bots'
          ? difficulty >= 2
            ? 'Hard rivals'
            : 'Normal rivals'
          : mode === 'daily'
            ? 'Daily field'
            : 'Multiplayer',
        difficulty * 3.1 * minutes,
        difficulty * 15 * minutes,
      )
    if (finished && place > 0 && place <= field)
      add(
        'place',
        'Place ' + place,
        minutes * beaten * (5.5 + 4.5 * Math.min(1, size)),
        minutes * beaten * 56,
      )
    if (verifiedRanked && finished) add('ranked', 'Ranked race', 3 * minutes, 20 * minutes)
  }
  if (finished && rival && Number.isFinite(run.close?.gap) && run.close.gap >= 0) {
    const { kind, gap } = run.close
    if (kind === 'pass' && gap < 1.5)
      add('late', 'Late pass', CLOSE.pass + (place === 1 ? CLOSE.won : 0))
    else if (kind === 'photo' && gap <= CLOSE.photo && place === 1)
      add('photo', 'Photo finish', CLOSE.won)
  }
  add('coins', 'Track coins', coinPay(run.count?.cell))
  return r
}
export function soloRange(plan) {
  const run = { ...plan, mode: 'bots', field: plan.count, finished: true }
  return [raceQuote({ ...run, place: plan.count }).credits, raceQuote({ ...run, place: 1 }).credits]
}

// Community plans can describe arbitrarily long straights. Use both actual
// server time and road length, with no daily quota and no benefit for waiting.
// A chain of tiny PBs is worth no more than one jump to the same best time.
export function communityQuote({ time, before, length }) {
  if (!Number.isFinite(time) || !Number.isFinite(length) || time < 3 || length <= 0) return null
  const normal = length / 8.5
  const seconds = Math.min(normal, time * 1.15)
  const pace = t => Math.floor((8 * Math.max(0, normal - Math.max(normal * 0.5, t))) / 60)
  const bonus = before > time ? Math.max(0, pace(time) - pace(before)) : 0
  const distance = Math.max(1, Math.floor((30 * seconds) / 60))
  return { credits: distance + bonus, bonus, xp: Math.floor((250 * seconds) / 60) }
}
