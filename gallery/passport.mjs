// One player record shared by every game on this site. The rules here are plain
// data in and data out. Nothing depends on a page, a frame or the wall clock.
// A blocked or damaged store costs the player this tab's history, never a run.
import { games, tasks, badges } from './passport-book.mjs'

export const passportKey = 'veyra.passport.1'
export const oneDay = 86400000
// The first shared day. Daily runs count up from here.
export const firstDay = 20817
export const utcDay = (ms = Date.now()) => Math.floor(ms / oneDay)
export const dayNumber = day => day - firstDay + 1

const count = (v, top = 1e9) => (Number.isSafeInteger(v) && v >= 0 && v <= top ? v : 0)
const day = v => (Number.isSafeInteger(v) && v > 0 && v < 1e6 ? v : 0)
const plain = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})

// A small integer hash. The same day gives the same list in every browser.
export function scramble(a, b = 0) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return (h ^ (h >>> 15)) >>> 0
}
export function dailySeed(game, date) {
  let h = 2166136261
  for (const c of game) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  // Simulations take a positive 31-bit number.
  return (scramble(h, date) & 0x7ffffffe) + 1
}

// Every group of tasks is dealt like a deck, so a player meets all of a group
// before one comes back. A later group steps over a game that is already used.
function dealt(group, date) {
  const list = tasks.filter(t => t.group === group)
  if (!list.length) return []
  const round = Math.floor(date / list.length)
  const deck = list.map((_, i) => i)
  for (let i = deck.length - 1; i > 0; i--) {
    const j = scramble(round * 64 + i, 77 + group) % (i + 1)
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  const at = ((date % list.length) + list.length) % list.length
  return deck.map((_, i) => list[deck[(at + i) % deck.length]])
}
export function challengesFor(date) {
  const picked = []
  for (const group of [0, 1, 2]) {
    const free = dealt(group, date).find(t => !picked.some(p => p.game === t.game))
    if (free) picked.push(free)
  }
  return picked
}

export function levelAt(xp) {
  let level = 1,
    left = xp,
    need = 80
  while (left >= need) {
    left -= need
    level++
    need += 40
  }
  return { level, into: left, need, share: left / need }
}
const ranks = ['Visitor', 'Regular', 'Traveller', 'Navigator', 'Specialist', 'Master', 'Legend']
export const rankAt = level => ranks[Math.min(ranks.length - 1, Math.floor((level - 1) / 5))]

export const fresh = () => ({
  v: 1,
  xp: 0,
  runs: {},
  stars: {},
  best: {},
  feats: {},
  streak: { last: 0, days: 0, best: 0, grace: 0 },
  today: { day: 0, hits: {}, done: [], medals: {} },
  sweeps: 0,
  gold: 0,
  badges: {},
  last: '',
})

export function restore(text) {
  const page = fresh()
  let old
  try {
    if (typeof text !== 'string' || text.length > 200000) return page
    old = JSON.parse(text)
  } catch {
    return page
  }
  if (plain(old).v !== 1) return page
  page.xp = count(old.xp)
  page.sweeps = count(old.sweeps)
  page.gold = count(old.gold)
  page.last = Object.hasOwn(games, String(old.last)) ? old.last : ''
  for (const id of Object.keys(games)) {
    const run = plain(plain(old.runs)[id])
    if (count(run.n)) page.runs[id] = { n: count(run.n), won: count(run.won) }
    const stars = plain(plain(old.stars)[id])
    for (const [level, n] of Object.entries(stars))
      if (/^\d{1,3}$/.test(level) && count(n, 3)) (page.stars[id] ??= {})[level] = n
    const best = plain(plain(old.best)[id])
    for (const [mode, n] of Object.entries(best))
      if (/^[a-z]{1,16}$/.test(mode) && Number.isFinite(n)) (page.best[id] ??= {})[mode] = n
  }
  for (const [key, n] of Object.entries(plain(old.feats)))
    if (/^[a-z]+:[a-z]{1,20}$/.test(key) && count(n)) page.feats[key] = n
  const s = plain(old.streak)
  page.streak = { last: day(s.last), days: count(s.days), best: count(s.best), grace: day(s.grace) }
  const t = plain(old.today)
  page.today.day = day(t.day)
  const known = new Set(tasks.map(x => x.id))
  for (const [id, n] of Object.entries(plain(t.hits)))
    if (known.has(id) && count(n)) page.today.hits[id] = n
  if (Array.isArray(t.done)) page.today.done = [...new Set(t.done.filter(id => known.has(id)))]
  for (const [id, n] of Object.entries(plain(t.medals)))
    if (games[id] && count(n, 3)) page.today.medals[id] = n
  for (const b of badges) if (day(plain(old.badges)[b.id])) page.badges[b.id] = old.badges[b.id]
  return page
}

export function openDay(page, date) {
  if (page.today.day !== date && date > page.today.day)
    page.today = { day: date, hits: {}, done: [], medals: {} }
  return page
}

// One missed day in any seven is forgiven. A clock that moves backwards
// changes nothing.
export function markDay(streak, date) {
  const gap = date - streak.last
  if (streak.last && gap <= 0) return false
  if (streak.last && gap === 1) streak.days++
  else if (streak.last && gap === 2 && (!streak.grace || date - 1 - streak.grace >= 7)) {
    streak.grace = date - 1
    streak.days++
  } else streak.days = 1
  streak.last = date
  streak.best = Math.max(streak.best, streak.days)
  return true
}
// A streak on screen is one that can still be continued today.
export function streakNow({ last, days, grace }, date) {
  const gap = date - last
  if (!last || gap < 0) return 0
  if (gap <= 1) return days
  return gap === 2 && (!grace || date - 1 - grace >= 7) ? days : 0
}

export function meets(rule, game, event, detail) {
  if (rule.game !== '*' && rule.game !== game) return false
  if (rule.event !== event) return false
  if (rule.mode && rule.mode !== detail.mode) return false
  if (rule.feat && rule.feat !== detail.id) return false
  if (rule.stars && !(detail.stars >= rule.stars)) return false
  if (rule.medal && !(detail.medal >= rule.medal)) return false
  return true
}

const finished = new Set(['won', 'lost', 'medal'])
export function apply(page, date, game, event, detail = {}) {
  const news = { xp: 0, tasks: [], badges: [], level: 0, streak: 0 }
  if (!Object.hasOwn(games, game)) return news
  openDay(page, date)
  const before = levelAt(page.xp).level
  const run = (page.runs[game] ??= { n: 0, won: 0 })
  page.last = game
  if (finished.has(event)) run.n++
  if (event === 'won') {
    run.won++
    const stars = Math.max(0, Math.min(3, detail.stars | 0))
    if (detail.level > 0) {
      const shelf = (page.stars[game] ??= {})
      const old = shelf[detail.level] ?? 0
      news.xp += old ? 6 : 30
      if (stars > old) {
        news.xp += 10 * (stars - old)
        shelf[detail.level] = stars
      } else if (!old) shelf[detail.level] = 1
    } else news.xp += 20
  } else if (event === 'lost') news.xp += 4
  else if (event === 'medal') {
    const medal = Math.max(0, Math.min(3, detail.medal | 0))
    // A better medal pays for the difference. A repeat pays a little.
    const held = detail.mode === 'daily' ? (page.today.medals[game] ?? -1) : -1
    news.xp += held < 0 ? 15 + 20 * medal : medal > held ? 20 * (medal - held) : 4
    if (detail.mode === 'daily') {
      page.today.medals[game] = Math.max(0, held, medal)
      if (medal === 3 && held < 3) page.gold++
    }
  } else if (event === 'feat' && /^[a-z]{1,20}$/.test(detail.id)) {
    const key = game + ':' + detail.id
    page.feats[key] = (page.feats[key] ?? 0) + Math.max(1, detail.n | 0)
  }
  if (Number.isFinite(detail.score) && /^[a-z]{1,16}$/.test(detail.mode ?? '')) {
    const shelf = (page.best[game] ??= {})
    const old = shelf[detail.mode]
    const better = old === undefined || (detail.low ? detail.score < old : detail.score > old)
    if (better) {
      shelf[detail.mode] = detail.score
      news.record = old !== undefined
    }
  }
  if (finished.has(event) && markDay(page.streak, date)) news.streak = page.streak.days
  if (date === page.today.day)
    for (const task of challengesFor(date)) {
      if (page.today.done.includes(task.id) || !meets(task, game, event, detail)) continue
      const hits =
        (page.today.hits[task.id] ?? 0) + Math.max(1, event === 'feat' ? detail.n | 0 : 1)
      page.today.hits[task.id] = Math.min(hits, task.times ?? 1)
      if (hits < (task.times ?? 1)) continue
      page.today.done.push(task.id)
      news.tasks.push(task)
      news.xp += 60
      if (page.today.done.length === 3) {
        page.sweeps++
        news.xp += 60
      }
    }
  page.xp += news.xp
  for (const badge of badges) {
    if (page.badges[badge.id] || !badge.when(facts(page), { game, event, detail })) continue
    page.badges[badge.id] = date
    page.xp += 40
    news.xp += 40
    news.badges.push(badge)
  }
  const now = levelAt(page.xp).level
  if (now > before) news.level = now
  return news
}

export function facts(page) {
  const played = Object.values(page.runs).filter(r => r.n > 0).length
  const stars = id => Object.values(page.stars[id] ?? {}).reduce((a, b) => a + b, 0)
  return {
    page,
    played,
    all: Object.keys(games).length,
    won: Object.values(page.runs).reduce((sum, r) => sum + r.won, 0),
    stars: Object.keys(games).reduce((sum, id) => sum + stars(id), 0),
    level: levelAt(page.xp).level,
    feat: key => page.feats[key] ?? 0,
    starsIn: stars,
  }
}

// What to open next: an unfinished task, then a daily run in the game the
// player already knows, then a game they have not tried.
export function suggest(page, date, here = '') {
  const done = page.today.day === date ? page.today.done : []
  const open = challengesFor(date).filter(t => !done.includes(t.id))
  const near = open.find(t => t.game === here) ?? open[0]
  if (near) return { kind: 'task', game: near.game, text: near.text, to: near.to ?? '' }
  const medals = page.today.day === date ? page.today.medals : {}
  const ids = Object.keys(games)
  const known = ids.filter(id => page.runs[id]?.n && games[id].daily && !(medals[id] >= 3))
  known.sort((a, b) => page.runs[b].n - page.runs[a].n || ids.indexOf(a) - ids.indexOf(b))
  if (known.length)
    return { kind: 'daily', game: known[0], text: 'Play the daily run', to: '?daily=1' }
  const unseen = ids.filter(id => !page.runs[id]?.n)
  const id = unseen.length
    ? unseen[scramble(date, 5) % unseen.length]
    : ids[scramble(date, 6) % ids.length]
  return { kind: 'new', game: id, text: games[id].line, to: '' }
}

// The first passport credits levels cleared before it existed. It reads the
// campaign saves and leaves them alone.
export function adoptSaves(page, store) {
  for (const id of Object.keys(games)) {
    let levels = {}
    try {
      const map = JSON.parse(store.getItem('veyra.' + id + '.campaign.1') ?? 'null')
      if (map?.v === 1 && count(map.done, 50)) for (let i = 1; i <= map.done; i++) levels[i] = 1
      const book = JSON.parse(store.getItem('veyra.fable.' + id + '.1') ?? 'null')
      if (book?.version === 1 && Array.isArray(book.stars))
        book.stars.slice(0, 50).forEach((n, i) => {
          if (count(n, 3)) levels[i + 1] = n
        })
    } catch {
      levels = {}
    }
    const n = Object.keys(levels).length
    if (!n) continue
    page.stars[id] = levels
    page.runs[id] = { n, won: n }
    page.xp += 10 * n
  }
  return page
}

export function openPassport(store = () => globalThis.localStorage, clock = () => Date.now()) {
  let memory = null,
    safe = true
  const listeners = new Set()
  function read() {
    let text = null,
      shelf
    try {
      shelf = store()
      text = shelf.getItem(passportKey)
    } catch {
      safe = false
    }
    if (text === null) memory ??= safe ? adoptSaves(fresh(), shelf) : fresh()
    else memory = restore(text)
    return openDay(memory, utcDay(clock()))
  }
  function write(page) {
    memory = page
    try {
      store().setItem(passportKey, JSON.stringify(page))
      safe = true
    } catch {
      safe = false
    }
  }
  return {
    get saved() {
      return safe
    },
    get day() {
      return utcDay(clock())
    },
    read,
    // The only call a game makes. It never throws into a frame loop.
    report(game, event, detail = {}) {
      try {
        // Another tab may have written since. Start from what is stored.
        const page = read()
        const news = apply(page, utcDay(clock()), game, event, detail)
        write(page)
        for (const f of listeners) f(news, page)
        return news
      } catch (err) {
        console.warn('Passport', err)
        return { xp: 0, tasks: [], badges: [], level: 0, streak: 0 }
      }
    },
    watch(f) {
      listeners.add(f)
      return () => listeners.delete(f)
    },
  }
}
export const passport = openPassport()
