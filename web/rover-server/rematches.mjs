// The same two players are welcome to race all evening. Limit the amount
// of Elo one pair can trade in a short time, even if it queues in a larger
// field. Only internal player ids, no device/network ids or opponent history
// on a public profile. The cache is bounded and goes away on server restart.
export const WINDOW = 15 * 60 * 1000
export const PAIR_WEIGHTS = [1, 1, 1, 0.5, 0.5]
const key = (a, b) => (a < b ? a + '-' + b : b + '-' + a)
export function rematches(now, limit = 16384) {
  const pairs = new Map()
  const recent = (a, b) => {
    const stamp = now() - WINDOW
    const id = key(a, b)
    const hits = pairs.get(id)
    if (!hits) return []
    while (hits.length && hits[0] <= stamp) hits.shift()
    if (!hits.length) pairs.delete(id)
    return hits
  }
  const weight = (a, b) => (!a || !b || a === b ? 0 : (PAIR_WEIGHTS[recent(a, b).length] ?? 0))
  // Freeze at the lights, so the terms in the ready check won't get worse
  // and a race crossing a clock boundary still has one value for both drivers.
  const forGrid = people => people.map(a => people.map(b => weight(a, b)))
  function count(people, matrix) {
    for (let i = 0; i < people.length; i++)
      for (let k = 0; k < i; k++) {
        if (!matrix[i][k]) continue
        const a = people[i],
          b = people[k],
          id = key(a, b)
        const list = recent(a, b)
        list.push(now())
        pairs.delete(id)
        pairs.set(id, list)
      }
    while (pairs.size > limit) pairs.delete(pairs.keys().next().value)
  }
  return {
    weight,
    forGrid,
    count,
    get size() {
      return pairs.size
    },
  }
}
