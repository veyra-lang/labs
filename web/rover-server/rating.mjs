// Each pair is an Elo game. Keep the denominator fixed across all real
// seats so a repeated pairing cannot increase the weight of a fresh one.
export const factor = played => (played < 10 ? 56 : 32)
export const probability = (mine, other) => 1 / (1 + 10 ** ((other - mine) / 400))
const bounded = r => Math.max(100, r)

export function project(me, field, rivals) {
  let win = 0,
    loss = 0,
    full = 0,
    half = 0
  const k = factor(me.played)
  for (const other of field) {
    if (other === me) continue
    const weight = rivals.weight(me.player, other.player)
    const expected = probability(me.rating, other.rating)
    win += weight * (1 - expected)
    loss -= weight * expected
    if (weight === 1) full++
    if (weight === 0.5) half++
  }
  const delta = sum =>
    Math.round(bounded(me.rating + (k * sum) / Math.max(1, field.length - 1))) -
    Math.round(me.rating)
  return { first: delta(win), last: delta(loss), k, full, half, count: field.length - 1 }
}
export function result(field, a) {
  const k = factor(a.rated)
  let expected = 0,
    score = 0,
    active = 0,
    half = 0,
    beaten = 0
  const opponents = field.length - 1
  for (const b of field) {
    if (a === b) continue
    const weight = a.weights?.[b.player] ?? 1
    if (!weight) continue
    const won = a.place === b.place ? 0.5 : a.place < b.place ? 1 : 0
    expected += weight * probability(a.rating, b.rating)
    score += weight * won
    active++
    if (weight === 0.5) half++
    if (won === 1) beaten++
  }
  const value = opponents ? bounded(a.rating + (k * (score - expected)) / opponents) : a.rating
  return { value, k, opponents, active, half, beaten, score, expected }
}
export const rate = field => field.map(a => result(field, a).value)
export function explain({ k, opponents, active, half, beaten, score, expected }) {
  return { k, opponents, active, half, beaten, score, expected: Math.round(expected * 1000) / 1000 }
}
