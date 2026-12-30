// Everything the pack remembers about a player: level, days, goals,
// stickers, looks, rivals and regulars. Plain data in one storage key.
import { today, week, pick, medal, MEDALS, PEOPLE } from './calendar.mjs'
import { dice } from './race.mjs'

export const KEY = 'rover-rally-pack-1'

export const TRAILS = [
  { id: 'none', name: 'Clean', level: 1, colors: null },
  { id: 'acid', name: 'Acid', level: 2, colors: ['#ebff00', '#7dff3c'] },
  { id: 'ember', name: 'Ember', level: 4, colors: ['#ff5a1f', '#ffd23e'] },
  { id: 'surf', name: 'Surf', level: 6, colors: ['#16e0ff', '#2a62ff'] },
  { id: 'candy', name: 'Candy', level: 9, colors: ['#ff4fd8', '#ffe45e'] },
  { id: 'aurora', name: 'Aurora', level: 12, colors: ['#41ffb0', '#8a5cff'] },
  { id: 'magma', name: 'Magma', level: 16, colors: ['#ff2448', '#ff9d00'] },
  { id: 'prism', name: 'Prism', level: 20, colors: ['#ff3b6b', '#ffe600', '#1fe6ff'] },
  {
    id: 'gold',
    name: 'Tour gold',
    level: 0,
    colors: ['#ffd34d', '#fff6cf'],
    from: 'Win a Weekly Tour',
  },
]
export const GLOWS = [
  { id: 'none', name: 'Off', level: 1, color: null },
  { id: 'acid', name: 'Acid', level: 3, color: '#dfff00' },
  { id: 'ice', name: 'Ice', level: 5, color: '#39d6ff' },
  { id: 'rose', name: 'Rose', level: 8, color: '#ff3fa4' },
  { id: 'violet', name: 'Violet', level: 11, color: '#8b5bff' },
  { id: 'ember', name: 'Ember', level: 14, color: '#ff6a21' },
  { id: 'mint', name: 'Mint', level: 18, color: '#2dffa3' },
]
export const HORNS = [
  { id: 'stock', name: 'Stock', level: 1 },
  { id: 'duck', name: 'Duck', level: 3 },
  { id: 'ship', name: 'Ship', level: 7 },
  { id: 'tune', name: 'Little tune', level: 10 },
  { id: 'laser', name: 'Laser', level: 13 },
]

export const RANKS = ['Courier', 'Racer', 'Drifter', 'Pilot', 'Ace', 'Legend']
export const need = level => 500 + 170 * (level - 1)
export function levelOf(xp) {
  let level = 1
  let rest = xp
  while (level < 60 && rest >= need(level)) rest -= need(level++)
  return { level, rest, need: need(level), rank: RANKS[Math.min(5, Math.floor((level - 1) / 6))] }
}

const GOALS = [
  { id: 'drift', text: n => `Drift for ${n} metres`, sizes: [40, 70, 110], of: r => r.count.drift },
  {
    id: 'draft',
    text: n => `Ride a slipstream for ${n} seconds`,
    sizes: [6, 10, 15],
    of: r => r.count.draft,
  },
  { id: 'pass', text: n => `Overtake ${n} rovers`, sizes: [6, 10, 14], of: r => r.count.pass },
  {
    id: 'cell',
    text: n => `Pick up ${n} bags of food`,
    sizes: [16, 28, 40],
    of: r => r.count.cell,
  },
  { id: 'jump', text: n => `Make ${n} clean jumps`, sizes: [3, 5, 8], of: r => r.count.jump },
  {
    id: 'launch',
    text: n => `Hit ${n} perfect start${n > 1 ? 's' : ''}`,
    sizes: [1, 2, 3],
    of: r => r.count.launch,
  },
  {
    id: 'clean',
    text: n => `Drive ${n} clean lap${n > 1 ? 's' : ''}`,
    sizes: [1, 2, 3],
    of: r => r.count.clean,
  },
  { id: 'near', text: n => `Get ${n} close calls`, sizes: [2, 4, 6], of: r => r.count.near },
  {
    id: 'chain',
    text: n => `Bank a chain of ${n.toLocaleString('en-US')}`,
    sizes: [800, 1500, 2500],
    most: true,
    of: r => r.chain,
  },
  {
    id: 'win',
    text: n => `Win ${n} race${n > 1 ? 's' : ''}`,
    sizes: [1, 2, 3],
    of: r => (r.place === 1 && r.field > 1 ? 1 : 0),
  },
  {
    id: 'parcel',
    text: n => `Deliver ${n} parcel${n > 1 ? 's' : ''} with four stars`,
    sizes: [1, 2, 3],
    of: r => (r.mode === 'express' && r.stars >= 4 ? 1 : 0),
  },
  {
    id: 'daily',
    text: () => 'Win any medal in the Daily Dash',
    sizes: [1, 1, 1],
    of: r => (r.mode === 'daily' && r.medal ? 1 : 0),
  },
  {
    id: 'sky',
    text: n => `Finish ${n} race${n > 1 ? 's' : ''} at night or in a storm`,
    sizes: [1, 2, 2],
    of: r => (['night', 'storm', 'aurora'].includes(r.sky) && r.finished ? 1 : 0),
  },
]

export function goalsFor(day, level = 1) {
  const roll = dice(day * 15485863 + 5)
  const pool = GOALS.filter(g => g.id !== 'daily')
  const chosen = [GOALS.find(g => g.id === 'daily')]
  if (roll() < 0.55) chosen.length = 0
  while (chosen.length < 3) chosen.push(pool.splice(Math.floor(roll() * pool.length), 1)[0])
  const size = Math.min(2, Math.floor(level / 8))
  return chosen.map(g => ({ id: g.id, need: g.sizes[size], have: 0 }))
}
export const goalText = goal => GOALS.find(g => g.id === goal.id)?.text(goal.need) ?? ''

// Stickers. `test` sees the profile after the race and the race itself.
export const STICKERS = [
  {
    id: 'first',
    icon: 'flag',
    name: 'Rolling',
    hint: 'Finish a race.',
    test: (_, r) => r.finished,
  },
  {
    id: 'win',
    icon: 'cup',
    name: 'Front row',
    hint: 'Win a race.',
    test: (_, r) => r.place === 1 && r.field > 1,
  },
  { id: 'win25', icon: 'cup', name: 'Habit', hint: 'Win 25 races.', test: p => p.stats.wins >= 25 },
  {
    id: 'launch',
    icon: 'bolt',
    name: 'Green light',
    hint: 'Hit a perfect start.',
    test: (_, r) => r.count.launch > 0,
  },
  {
    id: 'launch10',
    icon: 'bolt',
    name: 'Quick thumbs',
    hint: 'Hit 10 perfect starts.',
    test: p => p.stats.launch >= 10,
  },
  {
    id: 'drift',
    icon: 'slope',
    name: 'Sideways',
    hint: 'Drift for 25 metres in one race.',
    test: (_, r) => r.count.drift >= 25,
  },
  {
    id: 'driftkm',
    icon: 'slope',
    name: 'One kilometre sideways',
    hint: 'Drift for 1,000 metres in total.',
    test: p => p.stats.drift >= 1000,
  },
  {
    id: 'air',
    icon: 'arrow',
    name: 'Six wheels up',
    hint: 'Stay in the air for more than half a second.',
    test: (_, r) => r.air >= 0.5,
  },
  {
    id: 'air30',
    icon: 'arrow',
    name: 'Half a minute in the sky',
    hint: 'Fly for 30 seconds in total.',
    test: p => p.stats.air >= 30,
  },
  {
    id: 'draft',
    icon: 'online',
    name: 'Right behind you',
    hint: 'Ride a slipstream for 8 seconds in one race.',
    test: (_, r) => r.count.draft >= 8,
  },
  {
    id: 'near',
    icon: 'tilt',
    name: 'A coat of paint',
    hint: 'Get 4 close calls in one race.',
    test: (_, r) => r.count.near >= 4,
  },
  {
    id: 'chain',
    icon: 'star',
    name: 'Chain reaction',
    hint: 'Bank 2,000 points in one chain.',
    test: (_, r) => r.chain >= 2000,
  },
  {
    id: 'chain5',
    icon: 'star',
    name: 'Do not blink',
    hint: 'Bank 5,000 points in one chain.',
    test: (_, r) => r.chain >= 5000,
  },
  {
    id: 'grade',
    icon: 'star',
    name: 'Style S',
    hint: 'Finish a race with an S for style.',
    test: (_, r) => r.grade === 'S',
  },
  {
    id: 'clean',
    icon: 'check',
    name: 'Not a scratch',
    hint: 'Finish a race of two laps or more without a crash.',
    test: (_, r) => r.finished && r.laps > 1 && r.count.crash === 0,
  },
  {
    id: 'last',
    icon: 'rematch',
    name: 'From last to first',
    hint: 'Win after being last on the final lap.',
    test: (_, r) => r.comeback,
  },
  {
    id: 'photo',
    icon: 'video',
    name: 'By a wheel',
    hint: 'Win by less than a tenth of a second.',
    test: (_, r) => r.place === 1 && r.margin > 0 && r.margin < 0.1,
  },
  {
    id: 'nut',
    icon: 'settings',
    name: 'Something shiny',
    hint: 'Pick up a bottle of kefir.',
    test: p => nutsOf(p) > 0,
  },
  {
    id: 'nut30',
    icon: 'settings',
    name: 'Pocketful',
    hint: 'Pick up 30 bottles of kefir, three on every circuit.',
    test: p => nutsOf(p) >= 30,
  },
  {
    id: 'nut150',
    icon: 'settings',
    name: 'Full toolbox',
    hint: 'Pick up 150 bottles of kefir, three on every circuit.',
    test: p => nutsOf(p) >= 150,
  },
  {
    id: 'daily',
    icon: 'clock',
    name: 'Good morning',
    hint: 'Win a medal in the Daily Dash.',
    test: (_, r) => r.mode === 'daily' && r.medal,
  },
  {
    id: 'ace',
    icon: 'clock',
    name: 'Ace of the day',
    hint: 'Win an ace medal in the Daily Dash.',
    test: (_, r) => r.mode === 'daily' && r.medal === 'ace',
  },
  {
    id: 'streak3',
    icon: 'check',
    name: 'Three in a row',
    hint: 'Race on three days in a row.',
    test: p => p.days.streak >= 3,
  },
  {
    id: 'streak7',
    icon: 'check',
    name: 'A whole week',
    hint: 'Race on seven days in a row.',
    test: p => p.days.streak >= 7,
  },
  {
    id: 'streak30',
    icon: 'check',
    name: 'Part of the island',
    hint: 'Race on thirty days in a row.',
    test: p => p.days.streak >= 30,
  },
  {
    id: 'knock',
    icon: 'race',
    name: 'Last one rolling',
    hint: 'Win a Knockout.',
    test: (_, r) => r.mode === 'knockout' && r.place === 1,
  },
  {
    id: 'knock5',
    icon: 'race',
    name: 'Nobody left',
    hint: 'Win five Knockouts.',
    test: p => p.knock.wins >= 5,
  },
  {
    id: 'parcel',
    icon: 'garage',
    name: 'Signed for',
    hint: 'Deliver a parcel.',
    test: (_, r) => r.mode === 'express' && r.stars > 0,
  },
  {
    id: 'five',
    icon: 'garage',
    name: 'Handle with care',
    hint: 'Earn five stars on a delivery.',
    test: (_, r) => r.mode === 'express' && r.stars === 5,
  },
  {
    id: 'friend',
    icon: 'online',
    name: 'A regular',
    hint: 'Read all four notes of one customer.',
    test: p => Object.values(p.people).some(n => n >= 4),
  },
  {
    id: 'friends',
    icon: 'online',
    name: 'Everyone knows your plate',
    hint: 'Read every note.',
    test: p => PEOPLE.every(x => p.people[x.id] >= 4),
  },
  {
    id: 'cup',
    icon: 'cup',
    name: 'Shelf space',
    hint: 'Win a cup.',
    test: p => Object.values(p.cups).includes(1),
  },
  {
    id: 'cup5',
    icon: 'cup',
    name: 'Island hopper',
    hint: 'Win a cup on every island.',
    test: p => [0, 1, 2, 3, 4].every(r => [0, 1, 2].some(t => p.cups[r + '-' + t] === 1)),
  },
  {
    id: 'pro',
    icon: 'cup',
    name: 'Turned pro',
    hint: 'Win a Pro cup.',
    test: p => [0, 1, 2, 3, 4].some(r => p.cups[r + '-2'] === 1),
  },
  {
    id: 'tour',
    icon: 'cup',
    name: 'World tour',
    hint: 'Win a Weekly Tour.',
    test: p => p.tours > 0,
  },
  {
    id: 'duel',
    icon: 'arrow',
    name: 'Seconds out',
    hint: 'Beat a rival’s duel link.',
    test: (_, r) => r.mode === 'duel' && r.won,
  },
]

export const nutsOf = p =>
  Object.values(p.nuts).reduce(
    (n, bits) => n + (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1),
    0,
  )

export function blank() {
  return {
    v: 1,
    xp: 0,
    days: { last: 0, streak: 0, best: 0, spare: 0 },
    goals: { day: 0, list: [], paid: 0 },
    daily: { day: 0, best: 0, tries: 0, medal: null },
    nuts: {},
    stickers: {},
    flow: {},
    cups: {},
    tours: 0,
    cup: null,
    express: { day: 0, slot: 0, done: {}, total: 0, tips: 0 },
    people: {},
    knock: { best: 0, wins: 0, day: 0, done: {} },
    rivals: {},
    looks: { trail: 'none', glow: 'none', horn: 'stock' },
    music: 0.55,
    glow: true,
    intro: true,
    stats: {
      races: 0,
      wins: 0,
      drift: 0,
      air: 0,
      draft: 0,
      pass: 0,
      cell: 0,
      launch: 0,
      metres: 0,
      chain: 0,
    },
    seen: {},
    ghost: null,
  }
}

const num = (v, max = 1e9) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max
const plain = v => v && typeof v === 'object' && !Array.isArray(v)

/** Read a saved profile and keep only what still makes sense. */
export function revive(text) {
  const p = blank()
  let e
  try {
    e = JSON.parse(text)
  } catch {
    return p
  }
  if (!plain(e)) return p
  const walk = (to, from, depth = 0) => {
    for (const key of Object.keys(to)) {
      const a = to[key]
      const b = from[key]
      if (b === undefined) continue
      if (typeof a === 'number') num(b) && (to[key] = b)
      else if (typeof a === 'boolean') typeof b === 'boolean' && (to[key] = b)
      else if (typeof a === 'string') typeof b === 'string' && (to[key] = b.slice(0, 40))
      else if (plain(a) && plain(b) && depth < 2) {
        if (Object.keys(a).length) walk(a, b, depth + 1)
        else
          for (const [k, v] of Object.entries(b).slice(0, 400))
            if (num(v) || typeof v === 'boolean') a[k.slice(0, 24)] = v
      }
    }
  }
  walk(p, e)
  if (plain(e.rivals))
    for (const [k, v] of Object.entries(e.rivals).slice(0, 12))
      if (plain(v) && num(v.won) && num(v.lost))
        p.rivals[k.slice(0, 16)] = { won: v.won, lost: v.lost }
  if (MEDALS.includes(e.daily?.medal)) p.daily.medal = e.daily.medal
  if (Array.isArray(e.goals?.list))
    p.goals.list = e.goals.list
      .filter(g => plain(g) && num(g.have) && num(g.need) && goalText(g))
      .slice(0, 3)
  if (
    plain(e.cup) &&
    typeof e.cup.id === 'string' &&
    num(e.cup.race, 5) &&
    Array.isArray(e.cup.points) &&
    e.cup.points.length === 6 &&
    e.cup.points.every(x => num(x, 200))
  )
    p.cup = {
      id: e.cup.id.slice(0, 16),
      race: e.cup.race,
      points: e.cup.points,
      bonus: num(e.cup.bonus) ? e.cup.bonus : 0,
    }
  if (
    plain(e.ghost) &&
    num(e.ghost.day) &&
    typeof e.ghost.link === 'string' &&
    /^[\w-]{20,6000}$/.test(e.ghost.link)
  )
    p.ghost = { day: e.ghost.day, link: e.ghost.link }
  for (const [list, key] of [
    [TRAILS, 'trail'],
    [GLOWS, 'glow'],
    [HORNS, 'horn'],
  ])
    if (!list.some(x => x.id === p.looks[key])) p.looks[key] = list[0].id
  return p
}

export const unlocked = (p, item) => (item.from ? p.tours > 0 : levelOf(p.xp).level >= item.level)

/** Start of a visit: a new day brings new goals and orders. */
export function morning(p, day = today()) {
  if (p.goals.day !== day) p.goals = { day, list: goalsFor(day, levelOf(p.xp).level), paid: 0 }
  if (p.daily.day !== day) p.daily = { day, best: 0, tries: 0, medal: null }
  if (p.express.day !== day) Object.assign(p.express, { day, slot: 0, done: {} })
  if (p.knock.day !== day) Object.assign(p.knock, { day, done: {} })
  return p
}

/** One missed day in a week does not end a streak. */
export function attend(p, day = today()) {
  const d = p.days
  if (d.last === day) return false
  const gap = day - d.last
  if (gap === 1) d.streak++
  else if (gap === 2 && d.streak > 0 && d.spare !== week(day)) {
    d.streak++
    d.spare = week(day)
  } else d.streak = 1
  d.last = day
  d.best = Math.max(d.best, d.streak)
  return true
}

/**
 * Count one finished run. `run` has: mode, track, laps, sky, place, field,
 * finished, seconds, score, chain, grade, count, nuts, medal, stars, margin,
 * comeback, won, beaten: [names], lostTo: [names].
 * Returns what to show: xp lines, level change, goals done, stickers.
 */
export function settle(p, run, day = today()) {
  morning(p, day)
  const before = levelOf(p.xp)
  const lines = []
  const pay = (name, xp) => xp > 0 && lines.push({ name, xp: Math.round(xp) })
  const fresh = attend(p, day)
  if (fresh)
    pay(
      p.days.streak > 1 ? `Day ${p.days.streak} in a row` : 'First race today',
      60 + Math.min(10, p.days.streak) * 15,
    )

  const s = p.stats
  s.races++
  if (run.place === 1 && run.field > 1) s.wins++
  for (const key of ['drift', 'air', 'draft', 'pass', 'cell', 'launch'])
    s[key] = Math.round((s[key] + (run.count[key] || 0)) * 100) / 100
  s.metres = Math.round(s.metres + (run.metres || 0))
  s.chain = Math.max(s.chain, run.chain || 0)

  pay('Style', Math.min(400, run.score / 12))
  if (run.field > 1 && run.finished)
    pay('Place ' + run.place, [150, 110, 80, 55, 40, 30][run.place - 1] ?? 20)
  const had = p.nuts[run.track] || 0
  const now = (run.nuts || []).reduce((bits, k) => bits | (1 << k), had)
  if (now !== had) {
    const n = (now ^ had).toString(2).replaceAll('0', '').length
    p.nuts[run.track] = now
    pay(n > 1 ? `${n} bottles of kefir` : 'Kefir', n * 80)
  }
  if (run.finished && run.score > (p.flow[run.track] || 0)) p.flow[run.track] = run.score

  if (run.mode === 'daily' && run.finished) {
    const d = p.daily
    d.tries++
    if (!d.best || run.finished < d.best) d.best = run.finished
    if (run.medal && (!d.medal || MEDALS.indexOf(run.medal) < MEDALS.indexOf(d.medal))) {
      const worth = { ace: 320, gold: 240, silver: 160, bronze: 90 }
      pay('Daily medal', worth[run.medal] - (d.medal ? worth[d.medal] : 0))
      d.medal = run.medal
    }
  }
  if (run.mode === 'knockout') {
    p.knock.best = Math.max(p.knock.best, run.seconds || 0)
    if (run.place === 1) {
      p.knock.wins++
      if (!p.knock.done[run.region]) pay('Knockout of the day', 140)
      p.knock.done[run.region] = true
    }
  }
  if (run.mode === 'express') {
    const e = p.express
    e.done[run.slot] = Math.max(e.done[run.slot] || 0, run.stars)
    if (run.stars) {
      e.total++
      e.tips += run.tip || 0
      pay('Delivery', 40 + run.stars * 22)
      if (run.stars >= 3 && run.who) p.people[run.who] = Math.min(4, (p.people[run.who] || 0) + 1)
    }
  }
  if (run.mode === 'duel' && run.won) pay('Duel won', 160)

  for (const name of run.beaten ?? []) (p.rivals[name] ??= { won: 0, lost: 0 }).won++
  for (const name of run.lostTo ?? []) (p.rivals[name] ??= { won: 0, lost: 0 }).lost++

  const goals = []
  for (const goal of p.goals.list) {
    const rule = GOALS.find(g => g.id === goal.id)
    if (!rule || goal.have >= goal.need) continue
    const got = rule.of(run) || 0
    goal.have = Math.min(goal.need, rule.most ? Math.max(goal.have, got) : goal.have + got)
    if (goal.have >= goal.need) {
      goals.push(goalText(goal))
      pay('Goal of the day', 120)
    }
  }
  if (p.goals.list.length && p.goals.list.every(g => g.have >= g.need) && !p.goals.paid) {
    p.goals.paid = 1
    pay('All goals today', 200)
  }

  const stickers = []
  for (const sticker of STICKERS)
    if (!p.stickers[sticker.id] && sticker.test(p, run)) {
      p.stickers[sticker.id] = day
      stickers.push(sticker)
      pay('Sticker', 50)
    }
  const gained = lines.reduce((n, l) => n + l.xp, 0)
  p.xp += gained
  const after = levelOf(p.xp)
  const gifts =
    after.level > before.level
      ? [...TRAILS, ...GLOWS, ...HORNS]
          .filter(x => x.level > before.level && x.level <= after.level)
          .map(
            x =>
              x.name + (TRAILS.includes(x) ? ' trail' : GLOWS.includes(x) ? ' underglow' : ' horn'),
          )
      : []
  return {
    lines,
    gained,
    before,
    after,
    goals,
    stickers,
    gifts,
    credits: (after.level - before.level) * 120,
  }
}

export { medal, pick }
