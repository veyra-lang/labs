// Everything the pack remembers about a player: level, laps, medals, days,
// achievements and looks. Plain data in one storage key.
import { today, week } from './calendar.mjs'
import { award, nutsOf, xpOf } from './achievements.mjs'
import { CLOSE } from './drama.mjs'
import { FIRST_KIND, MEDALS, drivenBy, enter, insert, ms, worth } from './attack.mjs'

export const DEFAULT_SOLO = 21 // player and twenty bots
export { BOOK as KEY } from './slots.mjs'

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
    name: 'Gold',
    level: 0,
    colors: ['#ffd34d', '#fff6cf'],
    from: 'Win a medal on every circuit',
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

export function blank() {
  return {
    v: 2,
    xp: 0,
    days: { last: 0, streak: 0, best: 0, spare: 0 },
    laps: {}, // best lap of every circuit, in seconds
    roads: {}, // the version of each circuit that these laps belong to: see tracks.mjs
    past: {}, // best laps and races on older versions: 'circuit@version'
    times: {}, // the five best laps of every circuit
    by: {}, // the kinds of rovers that drove them, in the same order
    won: {}, // races won with every kind of rover
    runs: {}, // finished laps of every circuit
    tops: {}, // best medal of every circuit: 1 bronze to 4 author
    feats: {}, // counters for achievements
    nuts: {},
    stickers: {}, // achievements by id, with the day
    tours: 0,
    looks: { trail: 'none', glow: 'none', horn: 'stock' },
    jobs: { index: 0, count: 0, tracks: {}, first: false },
    modules: {}, // Collected types. Each rover owns its paid modules separately.
    victories: {}, // Unique circuits won, not medal times.
    flags: {}, // pennants that were bought: 'shape:duck'
    today: { day: 0, tries: 0, medal: 0 }, // the challenge of the day
    tries: [], // its five best times
    triedBy: [], // and the rovers
    dailyBest: {}, // best time of every day that was driven
    dailyMedal: {}, // and the medal: 1 bronze to 4 author
    chase: '', // the ghost that the player likes to race
    rivals: 0.6, // how good the bots are, 0 to 2: follows the results
    music: 0.55,
    glow: true,
    intro: true,
    diagnostics: 1,
    spots: true, // what the lidar shows: see scout.mjs
    corners: true,
    line: true,
    solo: { track: 0, count: DEFAULT_SOLO, laps: 0, skill: 3, rule: 'classic' },
    touch: {
      stick: false,
      buttons: false,
      swap: false,
      latch: false,
      size: 1,
      buzz: false,
      saver: false,
      awake: true,
    },
    slid: false, // has held one slide: the hint in the race is done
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
    },
    seen: {},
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
  // Change the old factory preset once. Keep explicitly chosen fields on later visits.
  if (p.solo.count === 31 && !p.seen.botCount) p.solo.count = DEFAULT_SOLO
  if (![0, 1, 2, 3].includes(p.diagnostics)) p.diagnostics = 1
  p.jobs.index = Math.trunc(p.jobs.index)
  p.jobs.count = Math.trunc(p.jobs.count)
  // No repeat first-race award for an existing driver on upgrade.
  if (!plain(e.jobs) && (p.stats.races > 0 || p.feats.finish > 0)) p.jobs.first = true
  if (
    (Number.isInteger(e.avatar) && e.avatar >= 0 && e.avatar < 135) ||
    (typeof e.avatar === 'string' &&
      e.avatar.length <= 11000 &&
      /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(e.avatar))
  )
    p.avatar = e.avatar
  if (![0, 1, 2].includes(p.touch.size)) p.touch.size = 1
  if (plain(e.times))
    for (const [k, v] of Object.entries(e.times).slice(0, 400))
      if (/^\d{1,3}$/.test(k) && Array.isArray(v))
        p.times[k] = v.filter(t => num(t, 3600) && t > 0).slice(0, 5)
  const kinds = v => v.slice(0, 5).map(k => (/^[a-z]{2,16}$/.test(k) ? k : FIRST_KIND))
  p.by = {}
  if (plain(e.by))
    for (const k of Object.keys(p.times)) if (Array.isArray(e.by[k])) p.by[k] = kinds(e.by[k])
  if (Array.isArray(e.tries)) p.tries = e.tries.filter(t => num(t, 3600) && t > 0).slice(0, 5)
  if (Array.isArray(e.triedBy)) p.triedBy = kinds(e.triedBy)
  for (const [list, key] of [
    [TRAILS, 'trail'],
    [GLOWS, 'glow'],
    [HORNS, 'horn'],
  ])
    if (!list.some(x => x.id === p.looks[key])) p.looks[key] = list[0].id
  return p
}

export const unlocked = (p, item) =>
  item.from ? p.tours > 0 || !!p.stickers.all : levelOf(p.xp).level >= item.level

/** A day of the daily challenge. One missed day in a week does not end a streak. */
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

/** Experience for a medal. A better one pays the difference. */
const MEDAL_XP = [0, 60, 100, 160, 240]
const PLACE_XP = [150, 110, 80, 55, 40, 30]
/** Credits for a medal, on a circuit and in the challenge of the day. */
export const MEDAL_PAY = [0, 40, 60, 90, 120]
export const DAILY_PAY = [0, 60, 100, 150, 200]
/** Credits for the first finish of the day: more for every day in a row, up to a week. */
export const streakPay = streak => 10 * Math.min(7, streak)
const YEAR = 370

/** Turn to the challenge of a day. Yesterday's tries go, its best time stays. */
export function turnTo(p, day) {
  if (p.today.day !== day) {
    p.today = { day, tries: 0, medal: 0 }
    p.tries = []
    p.triedBy = []
  }
  return p.today
}
/** How long the row is now: a row that can still go on, or 0. */
export function streakNow(p, day) {
  const d = p.days
  const gap = day - d.last
  return gap <= 1 || (gap === 2 && d.spare !== week(day)) ? d.streak : 0
}
function enterDay(p, day, lap, now, kind) {
  const time = ms(lap)
  const t = turnTo(p, day)
  t.tries++
  const before = p.dailyBest[day] || 0
  const had = p.dailyMedal[day] || 0
  if (time) {
    p.triedBy = drivenBy(p.tries, p.triedBy)
    insert(p.tries, p.triedBy, time, kind)
  }
  const best = time > 0 && (!before || time < before)
  if (best) p.dailyBest[day] = time
  if (now > had) p.dailyMedal[day] = t.medal = now
  for (const book of [p.dailyBest, p.dailyMedal])
    for (const old of Object.keys(book).slice(0, -YEAR)) delete book[old]
  return { best, before, had, first: attend(p, day) }
}

// One denomination throughout the game. Race credits include the finish.
export const PRIZE = [60, 45, 35, 26, 22, 21]
export const FINISH_PAY = 15
export const FIRST_PAY = 45
export const placePay = place => PRIZE[place - 1] ?? FINISH_PAY
export const LEVEL_PAY = 120
export const coinPay = (n = 0) => (Number.isSafeInteger(n) && n > 0 ? n : 0)

// Advance a single goal automatically. One finish may complete exactly one job.
// Goals need neither an online connection nor a claim button or daily reset.
export const JOBS = [
  { id: 'laps', name: 'Complete 5 laps', goal: 5, pay: 45 },
  { id: 'collect', name: 'Collect 30 gold coins', goal: 30, pay: 60 },
  { id: 'visit', name: 'Finish on 3 circuits', goal: 3, pay: 80 },
  { id: 'distance', name: 'Drive 1,500 m', goal: 1500, pay: 90 },
  { id: 'podium', name: 'Take 2 podiums', goal: 2, pay: 95 },
]
export function jobOf(p) {
  if (!p.jobs.first)
    return { id: 'first', name: 'Finish your first race', count: 0, goal: 1, pay: FIRST_PAY }
  const job = JOBS[p.jobs.index % JOBS.length]
  return { ...job, count: Math.min(job.goal, p.jobs.count) }
}
// A driver out in survival only receives the place award and XP. A quit, a
// test drive, a bot takeover and a user-created circuit never advance a job.
export function work(p, run, world) {
  const j = jobOf(p)
  if (
    !run.finished ||
    run.helped ||
    !['bots', 'daily', 'trial', 'online', 'quick'].includes(run.mode) ||
    !Number.isInteger(run.track) ||
    run.track < 0 ||
    run.track >= world.circuits
  )
    return null
  const job = p.jobs
  // Keep the welcome goal achievable for players who prefer Time attack.
  let points = 1
  if (j.id === 'laps') points = run.laps
  if (j.id === 'collect') points = coinPay(run.count.cell)
  if (j.id === 'visit') {
    points = job.tracks[run.track] ? 0 : 1
    job.tracks[run.track] = true
  }
  if (j.id === 'distance') points = Math.floor(run.metres || 0)
  if (j.id === 'podium') points = run.field >= 3 && run.place > 0 && run.place <= 3 ? 1 : 0
  job.count = Math.min(j.goal, j.count + Math.max(0, Math.trunc(points) || 0))
  if (job.count < j.goal) return null
  if (j.id === 'first') job.first = true
  else job.index++
  job.count = 0
  job.tracks = {}
  return { name: j.id === 'first' ? 'First finish' : 'Goal completed', credits: j.pay }
}

/**
 * Count one finished run. `run` has: mode ('trial', 'daily', 'bots' or 'online'), track,
 * place, field, laps, finished, metres, count, nuts, medal, chase, margin,
 * comeback, out (the lap in which the rover was out), players (other people in the race), kind (the rover) and close (the
 * last metres, from drama.mjs).
 * `world` has: circuits (how many there are), region(track), kinds (how many
 * rovers there are) and full (how many of them have every upgrade).
 * Returns what to show: xp lines, level change, own best, achievements.
 */
export function settle(p, run, world, day = today()) {
  const before = levelOf(p.xp)
  const lines = []
  const pay = (name, xp) => xp > 0 && lines.push({ name, xp: Math.round(xp) })
  const { feats, stats: s } = p
  const more = (key, n = 1) => (feats[key] = (feats[key] || 0) + n)
  const most = (key, n) => (feats[key] = Math.max(feats[key] || 0, Math.round(n * 100) / 100))
  const alone = run.mode === 'trial' || (run.mode === 'daily' && run.field === 1)
  // A rover that is out has no time, but it drove the race to its end.
  const through = run.finished || run.out
  const payout = []
  const earn = (name, credits) => credits > 0 && payout.push({ name, credits })

  for (const key of ['drift', 'air', 'draft', 'pass', 'cell', 'launch'])
    s[key] = Math.round((s[key] + (run.count[key] || 0)) * 100) / 100
  s.metres = Math.round(s.metres + (run.metres || 0))
  for (const key of ['drift', 'air', 'draft', 'near']) most(key, run.count[key] || 0)
  if (through) {
    more('finish')
    pay(alone ? 'Lap' : 'Race', alone ? 40 : 80)
  }

  let entry = null
  if (run.mode === 'daily' && through) {
    const now = worth(run.medal)
    const { had, ...rest } = enterDay(p, run.day, run.finished, now, run.kind)
    entry = rest
    if (rest.first) {
      pay('Daily challenge', 75)
      entry.pay = streakPay(p.days.streak)
      earn('Daily streak', entry.pay)
    }
    if (now > had) {
      pay(run.medal[0].toUpperCase() + run.medal.slice(1) + ' medal', MEDAL_XP[now] - MEDAL_XP[had])
      earn('Daily medal', DAILY_PAY[now] - DAILY_PAY[had])
      entry.medal = run.medal
    }
  } else if (alone && run.finished) {
    entry = enter(p, run.track, run.finished, run.kind)
    if (entry.best && entry.before) {
      more('faster')
      pay('New best lap', 60)
    }
    const now = worth(run.medal)
    const had = p.tops[run.track] || 0
    if (now > had) {
      p.tops[run.track] = now
      pay(run.medal[0].toUpperCase() + run.medal.slice(1) + ' medal', MEDAL_XP[now] - MEDAL_XP[had])
      earn('Medal upgrade', MEDAL_PAY[now] - MEDAL_PAY[had])
      entry.medal = run.medal
      entry.had = MEDALS[MEDALS.length - had] ?? null
    }
    const { chase } = run
    if (chase && ms(run.finished) < chase.time) {
      if (chase.id === 'friend') more('friend')
      if (chase.gaps.length && chase.gaps.every(g => g < 0)) more('green')
    }
  }
  if (!alone) {
    s.races++
    const won = run.place === 1 && run.field > 1 && !!run.finished
    if (won) {
      s.wins++
      if (run.track < world.circuits) p.victories[run.track] = true
      p.won[run.kind ?? FIRST_KIND] = (p.won[run.kind ?? FIRST_KIND] || 0) + 1
    }
    if (through) pay('Place ' + run.place, PLACE_XP[run.place - 1] ?? 20)
    if (through && run.place <= 3 && run.field > 3) more('podium')
    feats.row = won ? (feats.row || 0) + 1 : 0
    most('rowBest', feats.row)
    if (won && run.comeback) more('last')
    if (won && run.margin > 0 && run.margin <= CLOSE.photo) more('photo')
    if (won && run.close?.kind === 'pass') more('late')
    if (run.finished && run.laps > 1 && run.count.crash === 0) more('clean')
    if (run.finished && run.players > 0) more('online')
  }

  const had = p.nuts[run.track] || 0
  const found = (run.nuts || []).reduce((bits, k) => bits | (1 << k), had)
  if (found !== had) {
    const n = (found ^ had).toString(2).replaceAll('0', '').length
    p.nuts[run.track] = found
    pay(n > 1 ? `${n} big coins` : 'Big coin', n * 80)
  }

  const stickers = award(p, world, day)
  for (const item of stickers) pay(item.name, xpOf(item))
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
  earn('Level up', (after.level - before.level) * LEVEL_PAY)
  return {
    payout,
    lines,
    gained,
    before,
    after,
    entry,
    stickers,
    gifts,
    credits: payout.reduce((n, item) => n + item.credits, 0),
  }
}

export { nutsOf }
