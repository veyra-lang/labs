// Days, the light of a race and the challenge of the day.
// No browser code: a server that keeps the table of the day reads the same file.
import { KINDS, kindOf } from './kinds.mjs'
import { FIRST_GP, regionOf } from './course/catalog.mjs'
import { author } from './rivals.mjs'
import { dice } from './race.mjs'
import { CIRCUITS as CLOSING } from './survival/list.mjs'
import { tidy } from './upgrades.mjs'

export const DAY = 864e5
export const today = (now = Date.now()) => Math.floor(now / DAY)
export const week = day => Math.floor((day + 3) / 7) // weeks start on Monday
export const left = (now = Date.now()) => DAY - (now % DAY)
export const pick = (list, roll) => list[Math.floor(roll() * list.length) % list.length]

/** Light of a day. Storm and mist also bring their weather. */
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
  ['gold', 'night', 'storm', 'mist'],
  ['gold', 'night', 'mist', 'aurora'],
]
/** A light for a race with rivals, or none. Storms and mist come with the weather of the race. */
export const skyFor = (region, roll) => {
  const list = (island[region] ?? []).filter(sky => sky !== 'storm' && sky !== 'mist')
  return list.length && roll() < 0.6 ? pick(list, roll) : null
}

// ---- the challenge of the day ----
/** One thing that is different today. The race itself applies it: see `rule` in race.mjs. */
export const RULES = {
  plain: { name: 'One lap', laps: 1 },
  two: { name: 'Two laps', laps: 2 },
  endless: { name: 'Endless turbo', laps: 1 },
  noturbo: { name: 'No turbo', laps: 1 },
  nobrake: { name: 'No brakes', laps: 1 },
}
/** Circuits that suit the survival rule, with their laps: { id: laps }. */
export { CLOSING }
/**
 * Races with rivals, one day a week. The place gives the medal, the time of a win the
 * place in the table. `field` is the number of rovers.
 */
export const RACES = {
  survival: { name: 'Survival', field: 6 },
}
export const ruleOf = id => RULES[id] ?? RACES[id] ?? RULES.plain
const SATURDAY = 2 // of day % 7: day 0 was a Thursday
/**
 * Rovers that everybody gets for a day: a kind (kinds.mjs), upgrades as in
 * upgrades.mjs, and `parts` for the game as it was before those two.
 */
const lent = (word, kind, parts, build) => ({
  name: word + ' ' + KINDS.find(k => k.id === kind)?.name,
  kind,
  parts,
  build: tidy(build), // whole: the sound and the pictures read every line of it
})
export const LOANERS = [
  lent('Stock', 'courier', { tires: 0 }, { turbine: 1 }),
  lent(
    'Road',
    'pebble',
    { tires: 0, motor: 2, wing: true },
    { tire: 'slick', engine: 'petrol', stage: 1, turbine: 2, gears: 1, wing: 1 },
  ),
  lent(
    'Mud',
    'barrow',
    { tires: 1, motor: 1 },
    { tire: 'mud', engine: 'diesel', stage: 1, turbine: 2, springs: 1 },
  ),
  lent('Ice', 'cupid', { tires: 2, motor: 1 }, { tire: 'spikes', stage: 2, turbine: 2, tank: 1 }),
  lent(
    'Snow',
    'loaf',
    { tires: 3, motor: 1, guard: true },
    { tire: 'winter', engine: 'v8', turbine: 2, springs: 1 },
  ),
]
const STOCK = {
  tires: 0,
  motor: 0,
  battery: 0,
  wing: false,
  guard: false,
  gear: 0.5,
  springs: 0.5,
  bias: 0.5,
}
/** What a player drives on such a day: the own colours, nothing else of the own rover. */
export function loan({ kind, parts, build }, own) {
  const { damage: _, ...looks } = own
  return { ...looks, ...STOCK, ...parts, kind, build: { ...build } }
}
/** Rovers of LOANERS that suit an island, the likely one twice. */
const suits = [
  [0, 1, 1],
  [2, 4, 1],
  [2, 2, 0],
  [3, 4, 0],
  [0, 1, 2],
  [3, 3, 4],
]
// Keep already published times on the same roads and under their original
// rules, including the 15-minute grace period for unfinished runs at midnight.
export const DAILY_GRID = 20820 // 2027-01-02 UTC
export const DAILY_RIVALS = 100

/** Preserve the actual body and its livery. The page and the verifier derive
 * the handling independently from the same circuit, never from a claimed build.
 * On the page this goes to physics only. The renderer keeps the player's parts. */
export function dayKit(d, own, road) {
  if (d.loaner >= 0) return loan(LOANERS[d.loaner], own)
  if (d.day < DAILY_GRID) {
    if (!own?.build?.module) return own
    const { module: _, ...build } = own.build
    return { ...own, build }
  }
  return loan(
    { kind: kindOf(own), build: author(road) },
    {
      skin: own.skin,
      ...(own.flag ? { flag: own.flag } : {}),
    },
  )
}

/**
 * The same for everybody, from the date alone: circuit, light, rover and rule.
 * `loaner` is a place in LOANERS, or -1 for the own rover of the player.
 * `circuits` is the length of the list of circuits. Page and server must pass the same number.
 * On a Saturday it can be a race with rivals: see RACES.
 */
export function daily(day, circuits, closing = CLOSING) {
  const modern = day >= DAILY_GRID
  if (!modern) circuits = Math.min(FIRST_GP, circuits)
  const position = modern ? day - DAILY_GRID : day
  // Every circuit appears once before one returns, in a new order each time.
  const deal = dice(Math.floor(position / circuits) * 104729 + (modern ? 354 : 7))
  const deck = Array.from({ length: circuits }, (_, k) => k)
  for (let k = circuits - 1; k > 0; k--) {
    const j = Math.floor(deal() * (k + 1))
    ;[deck[k], deck[j]] = [deck[j], deck[k]]
  }
  // A Saturday with a circuit that does not suit a race changes places with another day.
  const first = day - (day % circuits)
  const saturday = k => (first + k) % 7 === SATURDAY
  for (let k = 0; k < circuits; k++) {
    if (modern || !saturday(k) || closing[deck[k]]) continue
    for (let n = 1; n < circuits; n++) {
      const j = (k + n) % circuits
      if (saturday(j) || !closing[deck[j]]) continue
      ;[deck[k], deck[j]] = [deck[j], deck[k]]
      break
    }
  }
  const track = deck[position % circuits]
  const race = !modern && day % 7 === SATURDAY && closing[track] > 0
  const roll = dice(day * 2654435 + 11)
  const region = regionOf(track)
  // Longer circuits run their authored weather and daylight sequence.
  const sky = track >= FIRST_GP ? null : pick(island[region], roll)
  // A rule never comes twice in a row: two days share a short deck.
  const names = Object.keys(RULES)
  let rule = race ? 'survival' : names[(day * 2 + Math.floor(day / names.length)) % names.length]
  if (track >= FIRST_GP && (rule === 'two' || rule === 'nobrake')) rule = 'plain'
  const loaner = modern || day % 3 === 2 ? -1 : pick(suits[region], roll)
  return { day, track, sky, rule, laps: race ? closing[track] : RULES[rule].laps, loaner }
}
