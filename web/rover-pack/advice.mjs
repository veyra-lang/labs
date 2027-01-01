import { distanceOf } from './course/catalog.mjs'
import { EVENTS } from './course/events.mjs'

// One short line about every circuit: what it is, for the list, and how to drive it,
// for the page before the start. The long texts stand in course/plans/*.mjs; when a circuit
// changes its idea, change its line here too.

/** By the number of the circuit. At most 24 letters, so that it fits a tile on a phone. */
const WHAT = [
  // Garden Quay
  'Two banks, one hairpin',
  'A jump over itself',
  'A slalom through glass',
  'Two planks over water',
  'Three roundabouts',
  'Four hairpins, gravel',
  'High wet banks',
  'A slipway, then a jump',
  'Stairs up, drops down',
  'Long, with five bumps',
  // Sandbar
  'Two tides',
  'Boards on deep sand',
  'Over the deck of a wreck',
  'Up in hairpins, one dive',
  'Five dunes',
  'A spiral into a pit',
  'Two fast straights',
  'A floating road in wind',
  'Belts up and down',
  'Three coves, three sides',
  // Fern Hollow
  'A narrow log bridge',
  'Gutters like rails',
  'A slalom between trunks',
  'Five ways over a brook',
  'Six drops down a creek',
  'Mud, and a dry rim',
  'A knot with two bridges',
  'A great pipe',
  'A climb and a blind leap',
  'A floating causeway',
  // Blue Hour
  'Eight square corners',
  'Open ice, three strips',
  'Two dry tracks in slush',
  'A toboggan run',
  'Jumps from floe to floe',
  'Bumps and puddles',
  'A tram crosses the road',
  'A ledge in the wind',
  'Three jumps',
  'Up a tower, then a leap',
  // Port Ember
  'Swinging containers',
  'Gates in an alley',
  'A drawbridge',
  'Over or between stacks',
  'Gates on a green wave',
  'Bends that lean outwards',
  'Pipes on two levels',
  'A drag strip',
  'Ferry, tram and bridge',
  'All of it at once',
]
/** Where the first sentence of the hint is too long or says too little alone. */
const HOW = {
  1: 'Leave the bridge straight for a clean drop',
  3: 'Be straight before the plank, then do not lift',
  4: 'Inside is shorter, outside is dry and banked',
  6: 'High up on the banks the road is dry',
  7: 'Leave the last bend fast, the slope does the rest',
  10: 'When one road is wet, the other is dry',
  19: 'Know which bridge is next before you see it',
  21: 'Left wheels in the gutter and keep the gas',
  23: 'Only one of the crossings is worth full gas',
  31: 'Go from one strip of snow to the next',
  32: 'Wait behind, cross once where the tracks meet',
  38: 'Jump the first, roll the second, fly the third',
  41: 'The gates have one beat: find it in the first lap',
  42: 'Come fast enough for a road and for a jump',
  49: 'You know every piece, now all of them at once',
}

export const what = id => {
  const metres = distanceOf(id)
  if (!metres) return WHAT[id] ?? ''
  const distance = metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(2)} km`
  return `${distance} · ${EVENTS[id].show}`
}
/** `hint` is the long text of the circuit. At most 50 letters: one line at 390 px. */
export const how = (id, hint = '') => HOW[id] ?? /^[^.]*/.exec(hint)[0]
