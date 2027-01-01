// Receipts are historical display data only. No price, ownership or amount
// awarded by the server is derived from a receipt supplied by the player.
const allowed = new Set([
  'trial',
  'daily',
  'bots',
  'quick',
  'online',
  'championship',
  'map',
  'visit',
])
const integer = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e9
const label = s => typeof s === 'string' && s.length > 0 && s.length <= 80
const LIMIT = 12
function valid(row) {
  if (
    !row ||
    !allowed.has(row.mode) ||
    !Number.isSafeInteger(row.track) ||
    row.track < 0 ||
    row.track > 2 ** 40 ||
    ![row.balance, row.total, row.credits, row.gained, row.time, row.place].every(integer) ||
    row.balance < row.credits ||
    row.total < row.gained ||
    !(row.gained || row.credits)
  )
    return false
  const equal = (lines, key, total) =>
    Array.isArray(lines) &&
    lines.length <= 64 &&
    lines.every(o => label(o?.name) && integer(o[key])) &&
    lines.reduce((s, o) => s + o[key], 0) === total
  return (
    equal(row.payout, 'credits', row.credits) &&
    equal(row.lines, 'xp', row.gained) &&
    Array.isArray(row.items) &&
    row.items.length <= 64 &&
    row.items.every(label)
  )
}
export const historyOf = a =>
  Array.isArray(a)
    ? a
        .slice(0, LIMIT)
        .filter(valid)
        .map(row => ({
          mode: row.mode,
          track: row.track,
          place: row.place,
          time: row.time,
          balance: row.balance,
          total: row.total,
          credits: row.credits,
          gained: row.gained,
          items: row.items.slice(),
          ...(row.mode === 'visit' &&
          integer(row.visitDay) &&
          row.visitDay > 0 &&
          row.visitDay <= 1e7
            ? { visitDay: row.visitDay }
            : {}),
          payout: row.payout.map(({ name, credits }) => ({ name, credits })),
          lines: row.lines.map(({ name, xp }) => ({ name, xp })),
        }))
    : []
export function remember(p, run, payout, settled, balance, unlocks = []) {
  const credits = payout.reduce((n, x) => n + x.credits, 0)
  if (!credits && !settled.gained) return null
  const row = {
    mode: run.mode,
    track: run.track,
    place: run.place || 0,
    time: Math.round((run.finished || 0) * 1000),
    balance,
    total: p.xp,
    credits,
    gained: settled.gained,
    payout,
    lines: settled.lines,
    items: [
      ...settled.gifts,
      ...settled.stickers.map(a => a.name + ' sticker'),
      ...unlocks.map(a => a + ' module'),
    ],
  }
  p.history = [row, ...(p.history ?? []).slice(0, LIMIT - 1)]
  return row
}
// Keep the displayed sum exact even at the storage ceiling.
export function withRoom(lines, room) {
  const out = []
  for (const { name, credits } of lines) {
    if (room <= 0) break
    const n = Math.min(room, credits)
    if (n > 0) out.push({ name, credits: n })
    room -= n
  }
  return out
}
