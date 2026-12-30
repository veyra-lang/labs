// Days, and the light of a race.
export const DAY = 864e5
export const today = (now = Date.now()) => Math.floor(now / DAY)
export const week = day => Math.floor((day + 3) / 7) // weeks start on Monday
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
]
/** A light for a circuit, or its own one. */
export const skyFor = (region, roll) =>
  island[region] && roll() < 0.6 ? pick(island[region], roll) : null
