// Author an arena in engine metres with +Y up, camera forward along -Z.
// Source player positions describe body centres. Snap feet to stable support.
import assert from 'node:assert/strict'
const round = n => Math.round(n * 10000) / 10000

export function gameplay(map, grid, unit = 40) {
  const { nx, nz, x0, z0, cell, offsets, spans } = grid
  function column(x, z) {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell)
    if (i < 0 || i >= nx || j < 0 || j >= nz) return []
    const k = i + j * nx,
      list = []
    for (let n = offsets[k]; n < offsets[k + 1]; n++) list.push([spans[2 * n], spans[2 * n + 1]])
    return list
  }
  function bounds(x, z, low, high) {
    let base = low,
      roof = high
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const r = (i * j !== 0 ? 0.7071 : 1) * unit * 0.34
        const gap = column(x + r * i, z + r * j).find(
          ([a, b]) => a <= low + 0.02 && b >= high - 0.02,
        )
        if (!gap) return false
        base = Math.max(base, gap[0])
        roof = Math.min(roof, gap[1])
      }
    return high <= roof + 0.02 && low >= base - 0.02
  }
  function nearest(x, z, score, search = 6) {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell)
    let result = null,
      best = Infinity
    function visit(a, b) {
      const d = (a - x) ** 2 + (b - z) ** 2
      if (d >= best) return
      for (const [low, high] of column(a, b)) {
        const price = d + score(a, b, low, high)
        if (price < best) {
          best = price
          result = [a, low, b]
        }
      }
    }
    visit(x, z)
    for (let rx = -search; rx <= search; rx++)
      for (let rz = -search; rz <= search; rz++)
        visit(x0 + (rx + i + 0.5) * cell, z0 + (rz + j + 0.5) * cell)
    assert.ok(result, 'No free space near the requested location')
    return result
  }
  function stand(x, y, z) {
    return nearest(x, -y, (a, b, low, high) => {
      if (high - low < unit * 1.8 || !bounds(a, b, low, low + unit * 1.8)) return Infinity
      return (low - z) ** 2
    }).map(v => round(v / unit))
  }
  const spawns = map.spawns.map(([x, y, z, team]) => [...stand(x, y, z - 39), 1 - team])
  const sites = [
    stand(-373, 2250, 16),
    stand(-667, -547, 128),
    stand(-880, 1460, 0),
    stand(-192, 796, 0),
    stand(-360, -260, 128),
  ]
  const ladders = []
  for (const b of map.bodies.filter(b => b.kind === 'func_ladder')) {
    const [x, y] = b.middle
    const base = b.lo[2],
      goal = b.hi[2]
    const [cx, lo, cz] = nearest(x, -y, (a, d, l, h) => {
      if (
        h < goal + 0.87 * unit ||
        l > base + 16 ||
        !bounds(a, d, Math.max(l, base), goal + 0.87 * unit)
      )
        return Infinity
      return Math.max(0, base - l - 20) ** 2
    })
    ladders.push([cx, Math.min(base, lo), cz, goal].map(v => round(v / unit)))
  }
  const target = map.bodies.find(b => b.kind === 'func_bomb_target')
  const bombSite = stand(target.middle[0], target.middle[1], target.lo[2])
  const pads = []
  // These links originate at real ladders. They tell the planner which
  // ledge to aim for. Actors must still climb the full intervening space.
  const landings = [
    [-15.4, 11.225, 12.6],
    [-6.6, 11.225, 3.8],
    [-6.6, 6.4, 18.2],
    [-16.2, 14.4, -1],
    [-5.8, 6.4, -13],
    [-22.2, 7.625, -14.6],
    [3.4, 9.6, -21],
    [-31, 9.8, -11.8],
    null,
    [26.2, 10.01, 0.2],
    [-1.8, 14, -39.8],
    [-30.2, 12.8, -38.2],
  ]
  const links = ladders.flatMap(([x, y, z], i) => {
    const ledge = landings[i]
    if (!ledge) return []
    const [a, h, c] = ledge
    const gap = column(a * unit, c * unit).find(
      ([lo, roof]) => Math.abs(lo / unit - h) < 0.05 && (roof - lo) / unit >= 0.85,
    )
    assert.ok(gap, 'Missing landing ' + i)
    const here = column(x * unit, z * unit).find(
      ([lo, roof]) => lo / unit <= y + 0.2 && roof / unit > y + 1,
    )
    assert.ok(here, 'Missing first rung ' + i)
    return [[x, round(here[0] / unit), z, a, round(gap[0] / unit), c]]
  })
  return {
    name: 'de_assault',
    links,
    version: 1,
    unit,
    spawns,
    sites,
    ladders,
    pads,
    bombSite,
    nx,
    nz,
    x0: x0 / unit,
    z0: z0 / unit,
    cell: cell / unit,
  }
}
