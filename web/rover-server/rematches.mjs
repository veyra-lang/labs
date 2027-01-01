// The same two players are welcome to race all evening. Limit the amount
// of Elo one pair can trade in a short time, even if it queues in a larger
// field. Only internal player ids, no device/network ids or opponent history
// on a public profile. SQLite retains the rolling window across restarts.
export const WINDOW = 15 * 60 * 1000
export const PAIR_WEIGHTS = [1, 1, 1, 0.5, 0.5]
const key = (a, b) => (a < b ? a + '-' + b : b + '-' + a)
// This side table is disposable. Older servers can still open the same
// database after a rollback. No driver names, tags or addresses here.
export function history({ db, one, run, now }) {
  db.exec(`CREATE TABLE IF NOT EXISTS ranked_pairs(
   id INTEGER PRIMARY KEY, a INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
   b INTEGER NOT NULL REFERENCES players ON DELETE CASCADE, made INTEGER NOT NULL, CHECK(a<b));
   CREATE INDEX IF NOT EXISTS ranked_pair_at ON ranked_pairs(a,b,made DESC);
   CREATE INDEX IF NOT EXISTS ranked_pair_b ON ranked_pairs(b);
   CREATE INDEX IF NOT EXISTS ranked_pair_expiry ON ranked_pairs(made);`)
  let checked = -Infinity
  const sweep = () => {
    const at = now()
    if (at - checked < 10000 && at >= checked) return
    run('DELETE FROM ranked_pairs WHERE made<=?', at - WINDOW)
    checked = at
  }
  sweep()
  const weight = (x, y) => {
    if (!x || !y || x === y) return 0
    const { n } = one(
      'SELECT COUNT(*) n FROM ranked_pairs WHERE a=? AND b=? AND made>?',
      Math.min(x, y),
      Math.max(x, y),
      now() - WINDOW,
    )
    return PAIR_WEIGHTS[n] ?? 0
  }
  // Called *inside* the result transaction. Even a zero-weight repeat
  // counts as a race, but only the latest five can affect the next one.
  function record(x, y, at) {
    const a = Math.min(x, y),
      b = Math.max(x, y)
    run('INSERT INTO ranked_pairs(a,b,made) VALUES(?,?,?)', a, b, at)
    run(
      `DELETE FROM ranked_pairs WHERE id IN
     (SELECT id FROM ranked_pairs WHERE a=? AND b=? ORDER BY made DESC,id DESC LIMIT -1 OFFSET ?)`,
      a,
      b,
      PAIR_WEIGHTS.length,
    )
  }
  return { weight, record, sweep }
}
// In-memory equivalent for the standalone simulation harness.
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
