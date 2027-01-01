// Sign-in dates are independent of race results, daily challenge days and
// competitive win streaks. A skipped day never pays and never adds a visit.
import { week } from './calendar.mjs'

export const VISIT_CREDITS = 3
export const VISIT_XP = 10

export const visitGlows = [
  { id: 'sunrise', name: 'Sunrise', visit: 3, from: 'Visit 3 days in a row', color: '#ffbd3c' },
  {
    id: 'corona',
    name: 'Solar crown',
    visit: 30,
    from: 'Visit 30 days in a row',
    color: '#ffdbff',
  },
]
export const visitTrails = [
  {
    id: 'comet',
    name: 'Comet',
    visit: 7,
    from: 'Visit 7 days in a row',
    colors: ['#56f4ff', '#5764ff', '#ff65ec'],
  },
  {
    id: 'corona',
    name: 'Solar crown',
    visit: 30,
    from: 'Visit 30 days in a row',
    colors: ['#fff589', '#ff56ac', '#913fff'],
  },
]
export const visitGifts = [
  { ...visitGlows[0], label: 'Sunrise underglow' },
  { ...visitTrails[0], label: 'Comet trail' },
  { ...visitTrails[1], label: 'Solar crown trail & underglow' },
]

export function visitState(raw) {
  const valid = n => Number.isSafeInteger(n) && n > 0 && n <= 10000000
  if (
    !valid(raw?.last) ||
    !valid(raw.streak) ||
    !valid(raw.best) ||
    raw.streak > raw.best ||
    raw.best > raw.last
  )
    return { last: 0, streak: 0, best: 0, skipped: 0, mask: 0 }
  const { last, streak, best } = raw
  const bits = (last + 3) % 7
  const mask = Number.isInteger(raw.mask) && raw.mask >= 0 ? raw.mask & ((2 << bits) - 1) : 0
  const skipped = valid(raw.skipped) && raw.skipped < last ? raw.skipped : 0
  return { last, streak, best, skipped, mask: mask | (1 << bits) }
}
export function nextVisit(raw, day) {
  const prev = visitState(raw)
  if (!Number.isSafeInteger(day) || day <= prev.last || day > 10000000) return null
  const gap = day - prev.last
  // The missed date owns the allowance. Skipping Sunday uses the
  // previous week even when the driver returns on Monday.
  const covered =
    gap === 2 && prev.streak > 0 && (!prev.skipped || week(day - 1) !== week(prev.skipped))
  const streak = gap === 1 || covered ? prev.streak + 1 : 1
  const first = week(day) !== week(prev.last)
  return {
    last: day,
    streak,
    best: Math.max(prev.best, streak),
    skipped: covered ? day - 1 : prev.skipped,
    mask: (first ? 0 : prev.mask) | (1 << ((day + 3) % 7)),
  }
}
export function markVisit(book, wallet, day, grant) {
  const current = visitState(book.visits)
  const next = nextVisit(current, day)
  if (!next) return false
  book.visits = next
  // Preserve the initial balance. Returning after a broken streak also
  // starts at day one. Earned styles never lock again.
  if (next.streak < 2) return true
  const items = visitGifts
    .filter(g => g.visit === next.streak && current.best < g.visit)
    .map(g => g.label)
  const row = grant(book, wallet.credits, {
    mode: 'visit',
    credits: VISIT_CREDITS,
    xp: Math.max(0, Math.min(VISIT_XP, 1e9 - book.xp)),
    items,
  })
  if (row) {
    row.visitDay = day
    wallet.credits = row.balance
  }
  return true
}
