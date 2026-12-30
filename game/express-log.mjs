import { deliveries } from './express.mjs'

// A terminal flight is a score only once, and never during playback.
// Timings are ticks of the 120 Hz flight solver, independent of display rate.
export function courierBook(storage = () => localStorage) {
  const key = 'skyline.express.v1'
  const n = deliveries.length
  const kept = new WeakSet()
  const valid = (x, limit) => (Number.isSafeInteger(x) && x > 0 && x <= limit ? x : 0)
  const rows = Array.from({ length: n }, () => ({ ticks: 0, stars: 0, flights: 0 }))
  let saved = true
  function read() {
    try {
      const data = JSON.parse(storage().getItem(key) || 'null')
      if (data?.version !== 1 || !Array.isArray(data.rows)) return
      for (const [i, row] of rows.entries()) {
        const best = valid(data.rows[i]?.ticks, 21600)
        if (!best) break
        row.ticks = row.ticks ? Math.min(best, row.ticks) : best
        row.stars = Math.max(1, row.stars, valid(data.rows[i].stars, 3))
        row.flights = Math.max(1, row.flights, valid(data.rows[i].flights, 1e6))
      }
    } catch {
      saved = false
    }
  }
  read()
  function frontier() {
    const next = rows.findIndex(r => !r.ticks)
    return next < 0 ? n : next + 1
  }
  function can(id) {
    return Number.isInteger(id) && id >= 1 && id <= frontier()
  }
  function finish(sim) {
    if (
      !sim.post ||
      sim.playback ||
      kept.has(sim.tape) ||
      !can(sim.post.id) ||
      sim.f.postId.value !== sim.post.id
    )
      return null
    const stars = sim.f.postRank(sim.postRestarts)
    if (!stars || !valid(sim.steps, 21600)) return null
    read()
    kept.add(sim.tape)
    const row = rows[sim.post.id - 1]
    const first = !row.ticks
    const better = first || sim.steps < row.ticks
    if (better) row.ticks = sim.steps
    row.stars = Math.max(stars, row.stars)
    row.flights = Math.min(1e6, row.flights + 1)
    try {
      storage().setItem(key, JSON.stringify({ version: 1, rows }))
      saved = true
    } catch {
      saved = false
    }
    return { better, first, stars, saved, ticks: row.ticks }
  }
  return {
    can,
    finish,
    frontier,
    rows,
    get saved() {
      return saved
    },
    get total() {
      return rows.reduce((a, r) => a + r.stars, 0)
    },
  }
}
