// Each line is a unique delivery manifest. Operators are physical
// actions at the stops, digits are lanes across the street, 1 to 7.
const keys = 'CUJLDBSPTVGX'
export const counters = [
  'Collect',
  'Pump',
  'Jump',
  'Duck',
  'Dash',
  'Lift',
  'Guard',
  'Skater',
  'Pair',
  'Vent',
  'Defend',
  'Chief',
  'Finish',
]
export const districts = ['Canary Yard', 'Lime docks', 'Noodle rush', 'Maple Mesa', 'Neon fair']
const cards = [
  ['Orange slip', 'C4 S4 U4 S4 C4', 23],
  ['Cherry pick', 'S4 C3 U3 C5 S4', 23],
  ['Pop top', 'C5 J5 S4 C3 U4', 23],
  ['Narrow neck', 'U3 C4 L4 C6 S5', 23],
  ['Lemon sprints', 'C3 S5 D5 U4 S3', 22],
  ['Skate club', 'S5 C4 P3 C5 S4', 24],
  ['Yard sale', 'J3 U5 S4 L4 C2', 23],
  ['Hop to it', 'B4 C3 S3 J5 U4', 25],
  ['Last straw', 'D6 U5 P4 L3 C3', 23],
  ['Double shift', 'C4 J6 S5 U4 T4', 25],

  ['First catch', 'S4 L5 C3 B4 U6', 24],
  ['Mint harbour', 'P3 U3 D5 S6 J3', 24],
  ['Cold locker', 'C5 V3 C4 L6 S4', 25],
  ['Low water', 'L6 C4 S3 L2 T5', 25],
  ['Foam runners', 'D5 P4 C2 J4 S6', 23],
  ['Shipping lane', 'U3 L2 B3 P5 D6', 23],
  ['Salt spray', 'P5 J3 C6 V4 C2', 24],
  ['Crab walk', 'T3 U5 L5 D3 P2', 26],
  ['Citrus dive', 'B3 U6 S5 B4 V4', 26],
  ['Meet the pier', 'L4 V5 J2 C3 T6', 24],

  ['Steam vent', 'V4 C3 S5 D6 L4', 23],
  ['Night watch', 'U5 S3 G4 J4 C6', 26],
  ['Hot counter', 'J6 P2 U4 B5 P3', 22],
  ['Takeaway', 'S3 D6 J3 T4 U5', 23],
  ['Rolling broth', 'D4 V2 L5 D4 S3', 22],
  ['Bamboo lid', 'B5 T3 L3 C6 V5', 24],
  ['Open late', 'P2 C6 G5 D3 U2', 24],
  ['Steam tunnel', 'L3 P6 L4 U2 G3', 25],
  ['Spice freight', 'T5 J2 D3 B6 T4', 24],
  ['The head chef', 'C2 S4 J6 U3 X4', 28],

  ['Syrup road', 'S6 G4 C6 U3 D5', 23],
  ['Stack attack', 'J2 S6 J5 P4 V2', 23],
  ['Desert glaze', 'C6 D3 V4 D2 G5', 23],
  ['Sinkhole', 'L3 T6 D2 S5 B4', 22],
  ['Table service', 'G4 P3 U6 L4 J2', 24],
  ['Hard candy', 'B3 V5 C2 P6 G4', 25],
  ['Thirst trap', 'V6 D4 T3 G5 S4', 25],
  ['Maple moon', 'P3 B4 S6 L2 X3', 25],
  ['High pass', 'J5 T3 B4 V2 D6', 22],
  ['Last orders', 'D2 L4 G6 T3 X5', 30],

  ['Jet stream', 'P5 U3 B6 L4 T2', 21],
  ['Quick change', 'D3 V6 J2 G4 P6', 23],
  ['Electric fruit', 'T6 D2 V5 U4 B3', 22],
  ['Pocket change', 'G3 B6 D3 P5 G2', 26],
  ['Midnight duo', 'T2 J6 V3 T5 S3', 22],
  ['Lock and roll', 'V5 L2 X4 C6 D3', 25],
  ['Grand stand', 'B6 G4 L6 V4 X2', 28],
  ['Mixed crate', 'J2 X4 D6 B2 T5', 26],
  ['Lucky break', 'X5 U3 P6 V2 G5', 28],
  ['The closing bell', 'V4 T2 J6 L3 X4', 26],
]
export const orders = cards.map(([name, pattern, par], index) => {
  const chapter = Math.floor(index / 10)
  const stops = pattern.split(' ').map((word, i) => {
    const lane = +word[1] - 4,
      job = keys.indexOf(word[0])
    if (lane < -3 || lane > 3 || job < 0) throw Error('Unknown counter')
    return { lane, job, tint: (job + lane + 3 + i + chapter) % 4 }
  })
  return { id: index + 1, name, chapter, place: districts[chapter], par, stops, pattern }
})
export function ringIn(vm, card, skin = 0, gun = 0) {
  const { e } = vm
  if (orders[card?.id - 1] !== card || !e.newOrder(card.id, card.par)) throw Error('Invalid ticket')
  for (const [i, s] of card.stops.entries()) {
    if (!e.orderLane(i, s.lane, s.job, s.tint)) throw Error('Unknown stop')
  }
  if (!e.serveOrder(skin, gun)) throw Error('Could not open service')
}
