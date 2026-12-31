// Achievements: what they ask for and how far a player is.
// The profile remembers earned ones by id, so an id never changes its meaning
// for a player who has it. `have` reads the profile only, after the race was counted.
const over = (map, least) => Object.values(map).filter(v => v >= least).length
const feat = key => p => p.feats[key] || 0
export const nutsOf = p =>
  Object.values(p.nuts).reduce(
    (n, bits) => n + (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1),
    0,
  )

/**
 * kind: time, race, drive, road. rare: 1 has an edge light, 2 is foil.
 * when: only then it can be earned; else nobody sees it.
 */
export const ACHIEVEMENTS = [
  {
    id: 'daily',
    kind: 'time',
    name: 'First medal',
    hint: 'Win a medal in Time attack.',
    need: 1,
    have: p => over(p.tops, 1),
  },
  {
    id: 'medal10',
    kind: 'time',
    name: 'Ten medals',
    hint: 'Win a medal on 10 circuits.',
    need: 10,
    have: p => over(p.tops, 1),
  },
  {
    id: 'gold10',
    kind: 'time',
    rare: 1,
    name: 'Golden ten',
    hint: 'Win gold on 10 circuits.',
    need: 10,
    have: p => over(p.tops, 3),
  },
  {
    id: 'all',
    kind: 'time',
    rare: 2,
    name: 'Full set',
    hint: 'Win a medal on every circuit.',
    need: w => w.circuits,
    have: p => over(p.tops, 1),
  },
  {
    id: 'ace',
    kind: 'time',
    rare: 1,
    name: 'Author',
    hint: 'Beat an author time.',
    need: 1,
    have: p => over(p.tops, 4),
  },
  {
    id: 'author10',
    kind: 'time',
    rare: 2,
    name: 'Ten authors',
    hint: 'Beat 10 author times.',
    need: 10,
    have: p => over(p.tops, 4),
  },
  {
    id: 'faster',
    kind: 'time',
    name: 'Faster',
    hint: 'Beat your own best lap 10 times.',
    need: 10,
    have: feat('faster'),
  },
  {
    id: 'green',
    kind: 'time',
    name: 'All ahead',
    hint: 'Stay ahead of a ghost at every split and at the finish.',
    need: 1,
    have: feat('green'),
  },
  {
    id: 'duel',
    kind: 'time',
    name: 'Beat a friend',
    hint: 'Beat a lap that a friend sent you.',
    need: 1,
    have: feat('friend'),
  },
  {
    id: 'win',
    kind: 'race',
    name: 'First win',
    hint: 'Win a race.',
    need: 1,
    have: p => p.stats.wins,
  },
  {
    id: 'win25',
    kind: 'race',
    rare: 1,
    name: '25 wins',
    hint: 'Win 25 races.',
    need: 25,
    have: p => p.stats.wins,
  },
  {
    id: 'podium10',
    kind: 'race',
    name: 'Top three',
    hint: 'Finish in the top three 10 times.',
    need: 10,
    have: feat('podium'),
  },
  {
    id: 'row3',
    kind: 'race',
    rare: 1,
    name: 'Three in a row',
    hint: 'Win three races in a row.',
    need: 3,
    have: feat('rowBest'),
  },
  {
    id: 'last',
    kind: 'race',
    rare: 2,
    name: 'Last to first',
    hint: 'Be last on the final lap and win.',
    need: 1,
    have: feat('last'),
  },
  {
    id: 'late',
    kind: 'race',
    rare: 1,
    name: 'Last metres',
    hint: 'Overtake in the last 3 seconds of a race and win.',
    need: 1,
    have: feat('late'),
  },
  {
    id: 'kinds3',
    kind: 'race',
    name: 'Three rovers',
    hint: 'Win a race with 3 different rovers.',
    need: 3,
    have: p => over(p.won, 1),
    when: w => w.kinds > 1,
  },
  {
    id: 'kinds',
    kind: 'race',
    rare: 2,
    name: 'Every rover',
    hint: 'Win a race with every rover.',
    need: w => w.kinds,
    have: p => over(p.won, 1),
    when: w => w.kinds > 1,
  },
  {
    id: 'photo',
    kind: 'race',
    rare: 1,
    name: 'Photo finish',
    hint: 'Win by 0.12 s or less.',
    need: 1,
    have: feat('photo'),
  },
  {
    id: 'clean',
    kind: 'race',
    name: 'No hits',
    hint: 'Finish a race of two laps or more without a crash.',
    need: 1,
    have: feat('clean'),
  },
  {
    id: 'online',
    kind: 'race',
    name: 'Real rivals',
    hint: 'Finish an online race against another player.',
    need: 1,
    have: feat('online'),
  },
  {
    id: 'online50',
    kind: 'race',
    rare: 2,
    name: '50 online',
    hint: 'Finish 50 online races against other players.',
    need: 50,
    have: feat('online'),
  },
  {
    id: 'launch',
    kind: 'drive',
    name: 'Perfect start',
    hint: 'Press the throttle just before the green light.',
    need: 1,
    have: p => p.stats.launch,
  },
  {
    id: 'drift',
    kind: 'drive',
    name: 'Sideways',
    hint: 'Drift 25 m in one race.',
    need: 25,
    unit: 'm',
    have: feat('drift'),
  },
  {
    id: 'driftkm',
    kind: 'drive',
    rare: 1,
    name: 'One kilometre',
    hint: 'Drift 1,000 m in total.',
    need: 1000,
    unit: 'm',
    have: p => p.stats.drift,
  },
  {
    id: 'air',
    kind: 'drive',
    name: 'Six wheels up',
    hint: 'Fly for half a second in one race.',
    need: 0.5,
    unit: 's',
    have: feat('air'),
  },
  {
    id: 'draft',
    kind: 'drive',
    name: 'Slipstream',
    hint: 'Follow close behind a rival for 8 s in one race.',
    need: 8,
    unit: 's',
    have: feat('draft'),
  },
  {
    id: 'near',
    kind: 'drive',
    name: 'Close call',
    hint: 'Pass 4 rivals by a hair in one race.',
    need: 4,
    have: feat('near'),
  },
  {
    id: 'first',
    kind: 'road',
    name: 'First finish',
    hint: 'Finish a lap or a race.',
    need: 1,
    have: feat('finish'),
  },
  {
    id: 'islands',
    kind: 'time',
    name: 'Five islands',
    hint: 'Finish a lap on five islands.',
    need: 5,
    have: (p, w) => new Set(Object.keys(p.laps).map(w.region)).size,
  },
  {
    id: 'nut30',
    kind: 'road',
    name: '30 big coins',
    hint: 'Pick up 30 big coins. Every circuit has 3.',
    need: 30,
    have: nutsOf,
  },
  {
    id: 'nut150',
    kind: 'road',
    rare: 2,
    name: 'Every big coin',
    hint: 'Pick up the big coins of every circuit.',
    need: w => w.circuits * 3,
    have: nutsOf,
  },
  {
    id: 'km42',
    kind: 'road',
    rare: 1,
    name: 'Marathon',
    hint: 'Drive 42.2 km.',
    need: 42.2,
    unit: 'km',
    have: p => p.stats.metres / 1000,
  },
  {
    id: 'full',
    kind: 'road',
    rare: 1,
    name: 'Fully upgraded',
    hint: 'Buy every upgrade for one rover.',
    need: 1,
    have: (p, w) => w.full,
    when: w => w.full >= 0,
  },
  {
    id: 'full2',
    kind: 'road',
    rare: 2,
    name: 'Two of them',
    hint: 'Buy every upgrade for a second rover.',
    need: 2,
    have: (p, w) => w.full,
    when: w => w.full >= 0,
  },
  {
    id: 'streak7',
    kind: 'road',
    name: 'Seven days',
    hint: 'Finish the daily challenge 7 days in a row. You may miss one day.',
    need: 7,
    have: p => p.days.best,
  },
]

/** The achievements that a player can earn, and the ones earned already. */
export const wall = (p, world) =>
  ACHIEVEMENTS.filter(a => p.stickers[a.id] || !a.when || a.when(world))

/** Earned in modes that are gone. Only players who have them see them. */
export const EARLIER = {
  nut: 'Something shiny',
  launch10: 'Quick thumbs',
  air30: 'Half a minute up',
  chain: 'Chain reaction',
  chain5: 'Do not blink',
  grade: 'Style S',
  streak3: 'Three days',
  streak30: 'Thirty days',
  knock: 'Last one rolling',
  knock5: 'Nobody left',
  parcel: 'Signed for',
  five: 'Handle with care',
  friend: 'A regular',
  friends: 'Everyone knows you',
  cup: 'Shelf space',
  cup5: 'Island hopper',
  pro: 'Turned pro',
  tour: 'World tour',
}

const needOf = (a, world) => (typeof a.need === 'function' ? a.need(world) : a.need)
/** One achievement for a screen: { got, have, need, share }. */
export function progress(a, p, world) {
  const need = needOf(a, world)
  const got = !!p.stickers[a.id]
  const have = got ? need : Math.min(need, a.have(p, world))
  return { got, have, need, share: need ? have / need : 0 }
}
/** "7 of 10", "18 of 25 m", or an empty string where there is nothing to count. */
export function progressText({ got, have, need }, unit = '') {
  if (got || need === 1) return ''
  const digits = need < 10 && unit ? 1 : unit === 'km' ? 1 : 0
  const n = v => (digits ? v.toFixed(digits) : Math.floor(v).toLocaleString('en-US'))
  return `${n(have)} of ${n(need)}${unit ? ' ' + unit : ''}`
}
/** Experience for an achievement. */
export const xpOf = a => [100, 150, 250][a.rare ?? 0]
/** Give out what is earned. Returns the new ones. */
export function award(p, world, day) {
  const fresh = []
  for (const a of wall(p, world))
    if (!p.stickers[a.id] && a.have(p, world) >= needOf(a, world)) {
      p.stickers[a.id] = day
      fresh.push(a)
    }
  return fresh
}
export const earlier = p =>
  Object.entries(EARLIER)
    .filter(([id]) => p.stickers[id])
    .map(([id, name]) => ({ id, name, past: true }))
/** The three that are closest to done: what to aim for next. */
export const nearest = (p, world, n = 3) =>
  wall(p, world)
    .map(a => ({ a, ...progress(a, p, world) }))
    .filter(x => !x.got)
    .sort((x, y) => y.share - x.share || x.need - y.need)
    .slice(0, n)
