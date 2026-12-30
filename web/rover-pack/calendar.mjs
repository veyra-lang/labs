// What is on today. Everybody gets the same day, week and orders.
import { dice } from './race.mjs'

export const DAY = 864e5
export const today = (now = Date.now()) => Math.floor(now / DAY)
export const week = day => Math.floor((day + 3) / 7) // weeks start on Monday
export const left = (now = Date.now()) => DAY - (now % DAY)
export const pick = (list, roll) => list[Math.floor(roll() * list.length) % list.length]

/** Looks that change the light and the weather but never the physics. */
export const SKIES = {
  gold: { name: 'Golden hour', text: 'Low sun and long shadows.' },
  night: { name: 'Night run', text: 'Headlights on. Mind the edges.' },
  storm: { name: 'Thunderstorm', text: 'Rain and lightning.' },
  mist: { name: 'Morning mist', text: 'You see less than you think.' },
  aurora: { name: 'Northern lights', text: 'Look up on the straights.' },
}
const island = [
  ['gold', 'night', 'storm', 'mist'],
  ['gold', 'night', 'mist'],
  ['storm', 'mist', 'night', 'gold'],
  ['aurora', 'night', 'mist'],
  ['night', 'storm', 'gold'],
]
export const skyFor = (track, roll) => pick(island[Math.floor(track / 10)], roll)

export function daily(day) {
  // Every circuit appears once in fifty days, in a new order each time.
  const deal = dice(Math.floor(day / 50) * 104729 + 7)
  const deck = Array.from({ length: 50 }, (_, k) => k)
  for (let k = 49; k > 0; k--) {
    const j = Math.floor(deal() * (k + 1))
    ;[deck[k], deck[j]] = [deck[j], deck[k]]
  }
  const track = deck[((day % 50) + 50) % 50]
  const roll = dice(day * 2654435 + 11)
  return { day, track, sky: skyFor(track, roll), laps: 1 }
}

/** Times that earn a medal, from the time of a clean bot run. */
export const medals = reference => ({
  ace: reference * 0.945,
  gold: reference,
  silver: reference * 1.06,
  bronze: reference * 1.2,
})
export const MEDALS = ['ace', 'gold', 'silver', 'bronze']
export function medal(time, reference) {
  if (!time || !reference) return null
  const at = medals(reference)
  return MEDALS.find(m => time <= at[m]) ?? null
}

const cups = [
  ['Lantern Cup', 'Garden Quay'],
  ['Dune Cup', 'Sandbar'],
  ['Moss Cup', 'Fern Hollow'],
  ['Frost Cup', 'Blue Hour'],
  ['Ember Cup', 'Port Ember'],
]
export const TIERS = ['Rookie', 'Sport', 'Pro']
export const POINTS = [10, 8, 6, 4, 3, 2]

export function cup(region, tier) {
  const roll = dice(region * 31 + tier * 7 + 5)
  const first = region * 10
  const pool = Array.from({ length: 10 }, (_, k) => first + k)
  const races = []
  for (let k = 0; k < 4; k++) {
    const at = Math.floor(roll() * pool.length)
    const [track] = pool.splice(at, 1)
    races.push({
      track,
      sky: k === 2 ? 'gold' : k === 3 ? (region === 3 ? 'aurora' : 'night') : null,
    })
  }
  return {
    id: region + '-' + tier,
    name: cups[region][0],
    island: cups[region][1],
    region,
    tier,
    skill: tier,
    races,
    prize: 180 + 160 * tier + region * 40,
  }
}

export function weekly(at) {
  const roll = dice(at * 7919 + 3)
  const regions = [0, 1, 2, 3, 4]
  const races = regions
    .map(region => ({ region, order: roll() }))
    .sort((a, b) => a.order - b.order)
    .map(({ region }) => {
      const track = region * 10 + Math.floor(roll() * 10)
      return { track, sky: roll() < 0.75 ? skyFor(track, roll) : null }
    })
  return {
    id: 'week-' + at,
    name: 'Weekly Tour',
    island: 'All islands',
    region: -1,
    tier: 1,
    skill: 1,
    races,
    prize: 600,
    week: at,
  }
}

export function knockout(day) {
  const roll = dice(day * 48271 + 99)
  return [0, 1, 2, 3, 4].map(region => {
    const track = region * 10 + Math.floor(roll() * 10)
    return { track, sky: skyFor(track, roll), first: 20, every: 10 }
  })
}

// Parcels: how easily they break and how much of the bot's time they allow.
export const PARCELS = [
  {
    id: 'cake',
    name: 'Birthday cake',
    ask: 'It has to stay a cake, not a pudding.',
    fragile: 1.7,
    time: 1.32,
    pay: 90,
  },
  {
    id: 'eggs',
    name: 'Six fresh eggs',
    ask: 'All six, please. I will count.',
    fragile: 2,
    time: 1.36,
    pay: 95,
  },
  {
    id: 'soup',
    name: 'Hot noodle soup',
    ask: 'Good soup, but only while it is hot.',
    fragile: 1.2,
    time: 1.16,
    pay: 85,
  },
  {
    id: 'records',
    name: 'Old records',
    ask: 'They survived forty years. One more trip.',
    fragile: 1.2,
    time: 1.25,
    pay: 70,
  },
  {
    id: 'hedgehog',
    name: 'A sleeping hedgehog',
    ask: 'Drive softly. He had a long night.',
    fragile: 1.5,
    time: 1.3,
    pay: 100,
  },
  {
    id: 'lamp',
    name: 'Grandma’s lamp',
    ask: 'It never liked me, but do be careful.',
    fragile: 1.6,
    time: 1.28,
    pay: 90,
  },
  {
    id: 'tickets',
    name: 'Concert tickets',
    ask: 'The doors close soon!',
    fragile: 0.35,
    time: 1.08,
    pay: 80,
  },
  {
    id: 'painting',
    name: 'A wet painting',
    ask: 'Still wet. Do not touch the sky.',
    fragile: 1.1,
    time: 1.2,
    pay: 80,
  },
  {
    id: 'fern',
    name: 'A rare fern',
    ask: 'There are nine of these in the world.',
    fragile: 1.1,
    time: 1.24,
    pay: 75,
  },
  {
    id: 'keys',
    name: 'Forgotten keys',
    ask: 'I am standing outside. In my socks.',
    fragile: 0.25,
    time: 1.06,
    pay: 75,
  },
]

// Regulars. Each good delivery opens the next note of their story.
export const PEOPLE = [
  {
    id: 'mara',
    name: 'Mara',
    job: 'Baker',
    island: 0,
    notes: [
      'The door is blue. Mind the cat.',
      'You again! The cat has a name now. It is Seven, after your plate.',
      'I am trying a new recipe. It keeps falling. Like you on Glass Walk.',
      'It did not fall. I named it Rover Loaf. The first one is yours.',
    ],
  },
  {
    id: 'osei',
    name: 'Osei',
    job: 'Lighthouse keeper',
    island: 0,
    notes: [
      'Follow the light. It is hard to miss.',
      'I turned the lamp for you tonight. Did you see it?',
      'My daughter is coming home by the evening boat. Could you wait for a card?',
      'She read the card three times. She says hello to the little robot.',
    ],
  },
  {
    id: 'pilar',
    name: 'Pilar',
    job: 'Surf teacher',
    island: 1,
    notes: [
      'Third hut on the beach. Bring sand out, not in.',
      'You drift better than my students.',
      'I broke my board. Not your fault. A little your fault.',
      'New board! It has six painted wheels. Come and see.',
    ],
  },
  {
    id: 'dov',
    name: 'Dov',
    job: 'Quarry geologist',
    island: 1,
    notes: [
      'Careful at the edge. The view is old and so is the fence.',
      'I found a shell up here. The sea was here once. Imagine that race.',
      'Could you carry a stone back? It is 90 million years old. No hurry.',
      'The museum took it. The label says who carried it.',
    ],
  },
  {
    id: 'ines',
    name: 'Ines',
    job: 'Botanist',
    island: 2,
    notes: [
      'Greenhouse two. If you hear frogs you went too far.',
      'The fern you brought has a new leaf. It looks at the door.',
      'I am counting moths tonight. Come with your lights off.',
      'Four hundred and twelve moths. One was sitting on your flag.',
    ],
  },
  {
    id: 'tuomas',
    name: 'Tuomas',
    job: 'Sauna owner',
    island: 3,
    notes: [
      'Smoke means I am home.',
      'You steam when you stop. We have that in common.',
      'The lake sang last night. Ice does that before spring.',
      'Spring is late. I kept a warm corner for you anyway.',
    ],
  },
  {
    id: 'yuki',
    name: 'Yuki',
    job: 'Night painter',
    island: 3,
    notes: [
      'Leave it by the window. I sleep all day.',
      'I painted your tracks in the snow. You drive like handwriting.',
      'I need a blue I cannot find. Bring me whatever you see up there.',
      'The painting is done. It is called Delivery at Blue Hour.',
    ],
  },
  {
    id: 'bao',
    name: 'Bao',
    job: 'Crane operator',
    island: 4,
    notes: [
      'Look for the tallest crane. I wave.',
      'From up here you look like a beetle in a hurry.',
      'I lifted a grand piano today. My hands still shake.',
      'I asked the captain to sound the horn when you win. Listen for it.',
    ],
  },
]

export function orders(day, slot = 0) {
  const roll = dice(day * 69621 + slot * 131 + 7)
  const people = [...PEOPLE]
  const parcels = [...PARCELS]
  return [0, 1, 2].map(k => {
    const who = people.splice(Math.floor(roll() * people.length), 1)[0]
    const what = parcels.splice(Math.floor(roll() * parcels.length), 1)[0]
    const track = who.island * 10 + Math.floor(roll() * 10)
    return {
      id: day + '-' + slot + '-' + k,
      who: who.id,
      parcel: what.id,
      track,
      sky: roll() < 0.6 ? skyFor(track, roll) : null,
    }
  })
}

/** Stars and pay for one parcel. */
export function receipt(order, { parcel, time, limit, delivered }) {
  if (!delivered) return { stars: 0, tip: 0, pay: 0 }
  const kind = PARCELS.find(p => p.id === order.parcel)
  const care = parcel >= 0.97 ? 2 : parcel >= 0.75 ? 1 : 0
  const pace = time <= limit * 0.92 ? 2 : time <= limit ? 1 : 0
  const stars = 1 + care + pace
  return {
    stars,
    pay: Math.round(kind.pay * (0.5 + 0.5 * parcel)),
    tip: Math.round(kind.pay * 0.12 * (stars - 1) * (stars - 1)),
  }
}
