// Plain JavaScript answers for the navigation tests. They share no code with
// the kernel and take the slow, obvious way.
export function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** grid: { width, depth, weight[], floor[], climb, diagonal } */
export function neighbours(grid, i) {
  const { width, depth, weight, floor, climb, diagonal } = grid
  const x = i % width,
    z = Math.floor(i / width),
    found = []
  const at = (u, v) => (u < 0 || v < 0 || u >= width || v >= depth ? -1 : v * width + u)
  const flat = (a, b) => !floor || Math.abs(floor[a] - floor[b]) <= climb
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const n = at(x + dx, z + dz)
      if ((!dx && !dz) || n < 0 || !weight[n] || !flat(i, n)) continue
      if (dx && dz) {
        const free = [at(x + dx, z), at(x, z + dz)].filter(
          s => weight[s] && flat(s, i) && flat(s, n),
        ).length
        const needed = { never: 3, open: 2, one: 1, always: 0 }[diagonal]
        if (free < needed) continue
      }
      found.push([n, (dx && dz ? 41 : 29) * (weight[i] + weight[n])])
    }
  return found
}
/** Dijkstra without a heap: look at every cell for the next one. */
export function dijkstra(grid, starts) {
  const total = grid.width * grid.depth
  const cost = Array(total).fill(Infinity),
    done = Array(total).fill(false)
  for (const s of starts) cost[s] = 0
  for (;;) {
    let i = -1
    for (let k = 0; k < total; k++)
      if (!done[k] && cost[k] < Infinity && (i < 0 || cost[k] < cost[i])) i = k
    if (i < 0) return cost
    done[i] = true
    for (const [n, step] of neighbours(grid, i)) cost[n] = Math.min(cost[n], cost[i] + step)
  }
}
/** Does a segment between two points in cell units touch the inside of a wall? */
export function clear(grid, [ax, az], [bx, bz]) {
  const { width, depth, weight } = grid
  for (let z = 0; z < depth; z++)
    for (let x = 0; x < width; x++) {
      if (weight[z * width + x]) continue
      // Clip the segment to the closed cell. Touching a corner counts, since
      // the default rule does not let an agent squeeze past one.
      let lo = 0,
        hi = 1
      for (const [p, d, min] of [
        [ax, bx - ax, x],
        [az, bz - az, z],
      ]) {
        if (Math.abs(d) < 1e-12) {
          if (p < min - 1e-9 || p > min + 1 + 1e-9) hi = -1
          continue
        }
        const one = (min - 1e-9 - p) / d,
          two = (min + 1 + 1e-9 - p) / d
        lo = Math.max(lo, Math.min(one, two))
        hi = Math.min(hi, Math.max(one, two))
      }
      if (lo <= hi) return false
    }
  return true
}
/** The shortest polyline over all cell centres, as a length in cells. */
export function anyAngle(grid, start, goal) {
  const { width, weight } = grid
  const nodes = [...weight.keys()].filter(i => weight[i])
  const centre = i => [(i % width) + 0.5, Math.floor(i / width) + 0.5]
  const best = new Map(nodes.map(i => [i, Infinity])),
    open = new Set(nodes)
  best.set(start, 0)
  while (open.size) {
    let i = -1
    for (const k of open) if (i < 0 || best.get(k) < best.get(i)) i = k
    if (best.get(i) === Infinity) return Infinity
    if (i === goal) return best.get(i)
    open.delete(i)
    const p = centre(i)
    for (const k of open) {
      const q = centre(k),
        length = best.get(i) + Math.hypot(q[0] - p[0], q[1] - p[1])
      if (length < best.get(k) && clear(grid, p, q)) best.set(k, length)
    }
  }
  return Infinity
}
export function randomGrid(random, width, depth, walls, weights = 1) {
  return Array.from({ length: width * depth }, () =>
    random() < walls ? 0 : 1 + Math.floor(random() * weights),
  )
}
