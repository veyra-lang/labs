// Days, the light of a race and the challenge of the day.
// No browser code: a server that keeps the table of the day reads the same file.
import { dice } from './race.mjs'

export const DAY = 864e5
export const today = (now = Date.now()) => Math.floor(now / DAY)
export const week = day => Math.floor((day + 3) / 7) // weeks start on Monday
export const left = (now = Date.now()) => DAY - (now % DAY)
export const pick = (list, roll) => list[Math.floor(roll() * list.length) % list.length]

/** Looks that change the light and the weather but never the physics. */
export const SKIES = {
  gold: { name: 'Golden hour' },
  night: { name: 'Night' },
  storm: { name: 'Thunderstorm' },
  mist: { name: 'Mist' },
  aurora: { name: 'Northern lights' },
}
const island = [
  ['gold', 'night', 'storm', 'mist'],
  ['gold', 'night', 'mist'],
  ['storm', 'mist', 'night', 'gold'],
  ['aurora', 'night', 'mist'],
  ['night', 'storm', 'gold'],
  ['aurora', 'night'],
]
/** A light for a circuit, or its own one. */
export const skyFor = (region, roll) =>
  island[region] && roll() < 0.6 ? pick(island[region], roll) : null

// ---- the challenge of the day ----
/** One thing that is different today. The race itself applies it: see `rule` in race.mjs. */
export const RULES = {
  plain: { name: 'One lap', laps: 1 },
  two: { name: 'Two laps', laps: 2 },
  endless: { name: 'Endless turbo', laps: 1 },
  noturbo: { name: 'No turbo', laps: 1 },
  nobrake: { name: 'No brakes', laps: 1 },
}
/** Rovers that everybody gets for a day. Parts as in the garage of the game. */
export const LOANERS = [
  { name: 'Stock rover', parts: { tires: 0 } },
  { name: 'Road rover', parts: { tires: 0, motor: 2, wing: true } },
  { name: 'Mud rover', parts: { tires: 1, motor: 1 } },
  { name: 'Ice rover', parts: { tires: 2, motor: 1 } },
  { name: 'Snow rover', parts: { tires: 3, motor: 1, guard: true } },
]
/** Rovers of LOANERS that suit an island, the likely one twice. */
const suits = [
  [0, 1, 1],
  [2, 4, 1],
  [2, 2, 0],
  [3, 4, 0],
  [0, 1, 2],
  [3, 3, 4],
]
/**
 * The same for everybody, from the date alone: circuit, light, rover and rule.
 * `loaner` is a place in LOANERS, or -1 for the own rover of the player.
 * `circuits` is the length of the list of circuits. Page and server must pass the same number.
 */
export function daily(day, circuits) {
  // Every circuit appears once before one returns, in a new order each time.
  const deal = dice(Math.floor(day / circuits) * 104729 + 7)
  const deck = Array.from({ length: circuits }, (_, k) => k)
  for (let k = circuits - 1; k > 0; k--) {
    const j = Math.floor(deal() * (k + 1))
    ;[deck[k], deck[j]] = [deck[j], deck[k]]
  }
  const track = deck[day % circuits]
  const roll = dice(day * 2654435 + 11)
  const region = Math.min(island.length - 1, Math.floor(track / 10))
  const sky = pick(island[region], roll)
  // A rule never comes twice in a row: two days share a short deck.
  const names = Object.keys(RULES)
  const rule = names[(day * 2 + Math.floor(day / names.length)) % names.length]
  // Two days of three everybody drives the same rover, mostly one that suits the road.
  const loaner = day % 3 === 2 ? -1 : pick(suits[region], roll)
  return { day, track, sky, rule, laps: RULES[rule].laps, loaner }
}
