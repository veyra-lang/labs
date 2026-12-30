// Time attack: medals, split times, ghosts and the list of own laps.
// Only numbers here, no page and no drawing.
export const MEDALS = ['author', 'gold', 'silver', 'bronze']
export const MEDAL_NAMES = { author: 'Author', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }
const SHARE = { author: 1, gold: 1.06, silver: 1.15, bronze: 1.3 }

/** Medal times from the time of the reference lap. */
export const medals = reference =>
  Object.fromEntries(MEDALS.map(m => [m, Math.round(reference * SHARE[m] * 1000) / 1000]))

export function medal(time, reference) {
  if (!time || !reference) return null
  const at = medals(reference)
  return MEDALS.find(m => time <= at[m]) ?? null
}
/** 4 for the author medal down to 1 for bronze and 0 for none. The profile stores this number. */
export const worth = m => (m ? MEDALS.length - MEDALS.indexOf(m) : 0)
export const byWorth = n => MEDALS[MEDALS.length - n] ?? null

/** Where split times are taken: every 45 metres or so and at every line but the last. */
export function splitsOf(track, laps = 1) {
  const n = Math.max(3, Math.min(6, Math.round(track.length / 46)))
  return Array.from({ length: n * laps - 1 }, (_, k) => (track.length * (k + 1)) / n)
}

/** Times at which a rover passes the marks. Feed it the progress of every tick. */
export function watch(marks, rate = 120) {
  const times = []
  let before = null
  return {
    times,
    /** Returns the number of the mark that was passed on this tick, or -1. */
    step(progress, tick) {
      const mark = marks[times.length]
      let passed = -1
      if (mark !== undefined && progress >= mark && before !== null && before < mark) {
        times.push((tick - 1 + (mark - before) / (progress - before)) / rate)
        passed = times.length - 1
      }
      before = progress
      return passed
    },
  }
}

/** The same times from a drawn lap: poses at 30 a second with the progress in [6]. */
export function splitsFrom(line, marks, rate = 30) {
  const times = []
  for (let k = 1; k < line.length && times.length < marks.length; k++) {
    const a = line[k - 1][6]
    const b = line[k][6]
    const mark = marks[times.length]
    // The first pose is stored after four ticks, so pose k belongs to (k + 1) / 30.
    if (a < mark && b >= mark) times.push((k + (mark - a) / (b - a)) / rate)
  }
  return times
}

/** A lap that came as places on the road starts with progress 0. Put it behind the line. */
export function align(line, first, length) {
  if (!line.length || first === undefined) return line
  const from = first > length / 2 ? first - length : first
  const shift = from - line[0][6]
  return Math.abs(shift) < 1e-6 ? line : line.map(p => [...p.slice(0, 6), p[6] + shift])
}

/** A difference with a sign: −0.214, +1.300. */
export const signed = (d, digits = 3) =>
  (d < 0 ? '−' : '+') + Math.abs(Math.round(d * 1000) / 1000).toFixed(digits)

// ---- own laps ----
const KEEP = 5
/** Put a lap into the list of own laps. Returns { best, before, place } with place 0 for no entry. */
export function enter(book, track, time) {
  const list = book.times[track] ?? []
  const before = book.laps[track] || 0
  const at = list.findIndex(t => time < t)
  const place = at < 0 ? list.length : at
  if (place < KEEP) list.splice(place, 0, time)
  book.times[track] = list.slice(0, KEEP)
  const best = !before || time < before
  if (best) book.laps[track] = time
  book.runs[track] = (book.runs[track] || 0) + 1
  return { best, before, place: place < KEEP ? place + 1 : 0 }
}

/** Best laps that the game kept before Time attack existed move into the list once. */
export function inherit(book, pace) {
  for (const [track, time] of Object.entries(pace ?? {}))
    if (time > 0 && !(book.laps[track] <= time)) {
      book.laps[track] = time
      book.times[track] = [time, ...(book.times[track] ?? []).filter(t => t !== time)]
        .sort((a, b) => a - b)
        .slice(0, KEEP)
    }
  return book
}

// ---- which ghost to chase ----
export const GHOSTS = ['best', 'next', 'record', 'friend', 'author', 'none']
/**
 * What a player can chase here. `rows` are the rows of the table around the
 * player and at its top; rows without a ghost cannot be chased.
 */
export function ghostsFor({ best, author, friend, me, rows = [] }) {
  const list = []
  if (best) list.push({ id: 'best', name: 'Your best', time: best })
  const others = rows.filter(r => r.ghost && r.id !== me?.id)
  const next = others.filter(r => (best ? r.time < best : false)).sort((a, b) => b.time - a.time)[0]
  const top = [...others].sort((a, b) => a.time - b.time)[0]
  if (next && next !== top)
    list.push({ id: 'next', name: next.name, time: next.time, ghost: next.ghost })
  if (top && (!best || top.time < best))
    list.push({ id: 'record', name: top.name, time: top.time, ghost: top.ghost })
  if (friend) list.push({ id: 'friend', name: friend.name, time: friend.time })
  if (author) list.push({ id: 'author', name: 'Author', time: author })
  list.push({ id: 'none', name: 'No ghost', time: 0 })
  return list
}
/** The choice of the player if it is still there, else the own best lap, else the author. */
export const chosen = (list, want) =>
  list.find(g => g.id === want) ??
  list.find(g => g.id === 'friend') ??
  list.find(g => g.id === 'best') ??
  list.find(g => g.id === 'author') ??
  list.at(-1)
