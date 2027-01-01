import assert from 'node:assert/strict'
import test from 'node:test'
import { load } from '../src/index.mjs'
import {
  bindNav,
  createNav,
  navLimits,
  navSource,
  readyNavLimits,
} from '../packages/engine/nav/index.mjs'
import { anyAngle, clear, dice, dijkstra, randomGrid } from './nav-reference.mjs'

const rules = ['never', 'open', 'one', 'always']
function use(nav, grid, options = {}) {
  nav.reset({ width: grid.width, depth: grid.depth, diagonal: grid.diagonal, ...options })
  grid.weight.forEach((w, i) => nav.set(i, w))
  if (grid.floor) {
    nav.cells.floor.set(grid.floor)
    nav.vm.exports.nvClimb.value = grid.climb
  }
}
const pick = (random, grid) => {
  const open = [...grid.weight.keys()].filter(i => grid.weight[i])
  return open[Math.floor(random() * open.length)]
}

test('path costs equal a brute force Dijkstra under every diagonal rule', () => {
  const nav = createNav(),
    random = dice(1)
  let found = 0,
    blocked = 0
  for (let round = 0; round < 240; round++) {
    const width = 6 + Math.floor(random() * 14),
      depth = 6 + Math.floor(random() * 14)
    const grid = {
      width,
      depth,
      diagonal: rules[round % 4],
      weight: randomGrid(random, width, depth, 0.1 + random() * 0.3, round % 3 ? 9 : 1),
    }
    // Every other grid has steps that are too high to climb.
    if (round & 4) {
      grid.floor = grid.weight.map(() => Math.floor(random() * 3) * 0.5)
      grid.climb = 0.5
    }
    use(nav, grid)
    const from = pick(random, grid),
      costs = dijkstra(grid, [from])
    for (let k = 0; k < 5; k++) {
      const to = pick(random, grid),
        path = nav.path(nav.centre(from), nav.centre(to))
      if (costs[to] === Infinity) {
        assert.equal(path, null)
        blocked++
      } else {
        assert.equal(Math.round(path.cost * 58), costs[to], 'round ' + round)
        found++
      }
    }
  }
  assert.ok(found > 700 && blocked > 100, found + ' found, ' + blocked + ' blocked')
})

test('smoothed paths avoid walls and come close to the best any-angle path', () => {
  const nav = createNav(),
    random = dice(5)
  let count = 0,
    smooth = 0,
    raw = 0
  for (let round = 0; round < 120; round++) {
    const grid = {
      width: 14,
      depth: 14,
      diagonal: 'open',
      weight: randomGrid(random, 14, 14, [0.1, 0.2, 0.3][round % 3]),
    }
    use(nav, grid)
    const from = pick(random, grid),
      to = pick(random, grid)
    const path = from !== to && nav.path(nav.centre(from), nav.centre(to))
    if (!path) continue
    for (let k = 1; k < path.points.length; k++)
      assert.ok(clear(grid, path.points[k - 1], path.points[k]), 'round ' + round)
    assert.deepEqual(path.points[0], nav.centre(from))
    assert.deepEqual(path.points.at(-1), nav.centre(to))
    assert.ok(path.length <= path.cost + 0.001, 'never longer than the grid path')
    const best = anyAngle(grid, from, to)
    assert.ok(path.length >= best - 0.001)
    count++
    smooth += path.length / best
    raw += path.cost / best
  }
  assert.ok(count > 90)
  assert.ok(smooth / count < 1.03, 'mean ratio ' + smooth / count)
  assert.ok(raw / count > 1.04, 'grid ratio ' + raw / count)
})

test('smoothing does not cut through slow ground', () => {
  const nav = createNav(),
    random = dice(8)
  nav.draw(['.........', '.9999999.', '.9999999.', '.9999999.', '.........'])
  const around = nav.path([0.5, 2.5], [8.5, 2.5])
  assert.ok(around.points.some(([, z]) => z < 1 || z > 4))
  // The cost of the smooth path, measured in small steps.
  for (let round = 0; round < 60; round++) {
    const grid = {
      width: 16,
      depth: 16,
      diagonal: 'open',
      weight: randomGrid(random, 16, 16, 0.1, 9),
    }
    use(nav, grid)
    const path = nav.path(nav.centre(pick(random, grid)), nav.centre(pick(random, grid)))
    if (!path) continue
    let cost = 0
    for (let k = 1; k < path.points.length; k++) {
      const [a, b] = [path.points[k - 1], path.points[k]],
        length = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.ceil(length * 200)
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n
        cost +=
          (grid.weight[
            Math.floor(a[1] + (b[1] - a[1]) * t) * 16 + Math.floor(a[0] + (b[0] - a[0]) * t)
          ] *
            length) /
          n
      }
    }
    assert.ok(cost <= path.cost * 1.01 + 0.05, cost + ' over ' + path.cost)
  }
})

test('sight lines agree with a slow clip against every wall', () => {
  const nav = createNav(),
    random = dice(13)
  let open = 0
  for (let round = 0; round < 40; round++) {
    const grid = { width: 12, depth: 9, diagonal: 'open', weight: randomGrid(random, 12, 9, 0.15) }
    use(nav, grid)
    for (let k = 0; k < 50; k++) {
      const a = [random() * 12, random() * 9],
        b = [random() * 12, random() * 9]
      const expected = clear(grid, a, b)
      assert.equal(nav.see(a, b), expected, JSON.stringify([a, b]))
      open += expected
    }
  }
  assert.ok(open > 300)
})

test('a goal without a way gives null, or the closest reachable cell', () => {
  const nav = createNav()
  nav.draw(['.....#...', '.....#...', '.....#...'])
  assert.equal(nav.path([0.5, 1.5], [7.5, 1.5]), null)
  const near = nav.approach([0.5, 1.5], [7.5, 1.5])
  assert.equal(near.reached, false)
  assert.deepEqual(near.points.at(-1), [4.5, 1.5])
  // A start or goal inside a wall moves to the nearest open cell.
  const out = nav.path([0.5, 0.5], [5.4, 1.5])
  assert.deepEqual(out.points.at(-1), [4.5, 1.5])
  assert.equal(nav.path([0.5, 0.5], [40, 40]), null)
})

test('a flow field holds the cost of Dijkstra from many goals', () => {
  const nav = createNav(),
    random = dice(2)
  for (let round = 0; round < 60; round++) {
    const grid = {
      width: 17,
      depth: 11,
      diagonal: rules[round % 4],
      weight: randomGrid(random, 17, 11, 0.25, round % 2 ? 6 : 1),
    }
    use(nav, grid)
    const goals = Array.from({ length: 1 + (round % 3) }, () => pick(random, grid))
    const count = nav.flow(round % 4, goals.map(nav.centre)),
      costs = dijkstra(grid, goals)
    assert.equal(count, costs.filter(c => c < Infinity).length)
    costs.forEach((cost, i) => {
      if (!grid.weight[i]) return
      const { left } = nav.steer(round % 4, nav.centre(i))
      if (cost < Infinity) assert.equal(Math.round(left * 58), cost)
    })
  }
})

test('a walker that follows the field reaches the goal and never enters a wall', () => {
  const nav = createNav(),
    random = dice(6)
  let walks = 0
  for (let round = 0; round < 24; round++) {
    const grid = {
      width: 20,
      depth: 20,
      diagonal: 'open',
      weight: randomGrid(random, 20, 20, 0.22, 3),
    }
    use(nav, grid)
    const goal = nav.centre(pick(random, grid))
    nav.flow(0, [goal])
    for (let k = 0; k < 8; k++) {
      const start = pick(random, grid),
        p = nav.centre(start).map(v => v + (random() - 0.5) * 0.9)
      if (nav.steer(0, p).left === Infinity || !nav.open(nav.cell(...p))) continue
      let steps = 0
      while (Math.hypot(p[0] - goal[0], p[1] - goal[1]) > 0.2) {
        const { direction } = nav.steer(0, p)
        // Slide along walls, as a body with a collision shape would.
        const next = [p[0] + direction[0] * 0.1, p[1] + direction[1] * 0.1]
        if (nav.open(nav.cell(next[0], p[1]))) p[0] = next[0]
        if (nav.open(nav.cell(p[0], next[1]))) p[1] = next[1]
        assert.ok(++steps < 1500, 'stuck at ' + p + ' in round ' + round)
      }
      walks++
    }
  }
  assert.ok(walks > 120, walks + ' walks')
})

test('moving obstacles close cells, reroute paths and leave no trace', () => {
  const nav = createNav({ width: 20, depth: 9, reach: 2 })
  nav.vm.exports.nvRadius.value = 0.4
  const before = nav.path([0.5, 4.5], [19.5, 4.5])
  assert.equal(before.points.length, 2)
  nav.flow(0, [[19.5, 4.5]])
  assert.equal(nav.refresh(0), false)
  const wall = nav.block({ position: [10, 3], size: [1, 7] })
  const post = nav.block({ position: [10.5, 6], radius: 1 })
  const around = nav.path([0.5, 4.5], [19.5, 4.5])
  assert.ok(around.points.some(([, z]) => z > 7))
  assert.equal(nav.refresh(0), true)
  assert.ok(nav.steer(0, [8.5, 4.5]).direction[1] > 0.2)

  // A tremble changes nothing, a real move does.
  const { version } = nav
  assert.equal(nav.move(wall, [10.1, 3.1]), false)
  assert.equal(nav.version, version)
  assert.equal(nav.move(wall, [10, 6], { yaw: Math.PI / 2 }), true)
  assert.ok(nav.path([0.5, 1.5], [19.5, 1.5]).points.length === 2)
  nav.unblock(post)
  nav.unblock(wall)
  assert.ok(nav.cells.busy.every(n => n === 0))
  assert.deepEqual(nav.path([0.5, 4.5], [19.5, 4.5]).points, before.points)
  assert.throws(() => nav.unblock(wall), /does not exist/)
})

test('turned obstacles cover the cells that a point test finds', () => {
  const nav = createNav(),
    random = dice(17)
  for (let round = 0; round < 60; round++) {
    nav.reset({ width: 30, depth: 30, size: 0.5, x: -7, z: -8 })
    const grow = random()
    nav.vm.exports.nvRadius.value = grow
    const p = [random() * 10 - 5, random() * 10 - 5],
      half = [random() * 3, random() * 3],
      yaw = random() * 7
    nav.block({ position: p, size: half.map(v => v * 2), yaw })
    for (let i = 0; i < 900; i++) {
      const [x, z] = nav.centre(i)
      // Rotate the offset back by the yaw of a turn around Y.
      const dx = x - p[0],
        dz = z - p[1]
      const u = Math.max(0, Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) - half[0]),
        v = Math.max(0, Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) - half[1])
      if (Math.abs(Math.hypot(u, v) - grow) < 0.001) continue
      assert.equal(nav.cells.busy[i] > 0, Math.hypot(u, v) < grow)
    }
  }
})

test('boxes become ground, ledges, walls and bridges', () => {
  const nav = createNav({ width: 40, depth: 24, size: 0.5 })
  const boxes = [
    { position: [5, -0.5, 6], size: [10, 1, 12] },
    // Two steps of 0.3 m, then a platform at 0.9 m that is too high.
    { position: [11, -0.35, 6], size: [2, 1.3, 12] },
    { position: [13, -0.2, 6], size: [2, 1.6, 12] },
    { position: [16, 0.2, 6], size: [4, 2.8, 12] },
    // A wall and a roof over the first room.
    { position: [5, 1.5, 6], size: [0.5, 3, 6] },
    { position: [2, 3, 6], size: [4, 0.2, 12] },
  ]
  nav.build({ boxes, climb: 0.35, radius: 0.4, keep: [2, 2] })
  const open = (x, z) => nav.open(nav.cell(x, z))
  assert.ok(open(2, 6), 'below the roof')
  assert.ok(open(11, 6) && open(13, 6), 'on the steps')
  assert.ok(!open(16, 6), 'the platform cannot be reached')
  assert.ok(!open(5, 6), 'the top of the wall is closed')
  assert.ok(!open(5.4, 6), 'the wall keeps a distance of 0.4 m')
  assert.ok(open(6.1, 6))
  assert.ok(!open(0.2, 6), 'so does the outer edge')
  const path = nav.path([2, 6], [13, 6])
  assert.ok(path.length > 12 && path.points.some(([, z]) => z < 3 || z > 9))
  // Without the roof's height the way below it closes.
  nav.build({ boxes, climb: 0.35, headroom: 4 })
  assert.equal(nav.cells.floor[nav.cell(2, 6)].toFixed(1), '3.1')
  // A turned box covers a diagonal strip.
  nav.build({ boxes: [{ position: [10, 0, 6], size: [10, 1, 2], yaw: Math.PI / 4 }] })
  assert.ok(open(10, 6) && open(12.5, 3.5) && open(7.5, 8.5) && !open(12.5, 8.5))
  assert.throws(
    () => nav.build({ boxes: [{ position: [0, 0, 0], size: [1, 1, 1], rotation: [1, 0, 0, 1] }] }),
    /upright/,
  )
})

test('height fields open gentle slopes and close cliffs and holes', () => {
  const nav = createNav({ width: 32, depth: 32 })
  const heights = Array.from({ length: 1024 }, (_, i) => {
    const x = i % 32,
      z = Math.floor(i / 32)
    if (x > 20 && z > 20) return null
    // A ridge that is steep, with one gentle pass.
    const slope = z >= 14 && z <= 17 ? 0.2 : 1
    return Math.max(0, 6 - Math.abs(x - 16)) * slope
  })
  const open = nav.build({ heights, climb: 0.3 })
  assert.ok(open > 700 && open < 1024)
  assert.ok(!nav.open(25 * 32 + 25))
  const path = nav.path([2.5, 2.5], [29.5, 2.5])
  assert.ok(path.points.some(([x, z]) => x > 9 && x < 23 && z >= 14 && z <= 18))
  assert.throws(() => nav.build({ heights: [1, 2] }), /1024 heights/)
})

test('equal calls give equal states, and a snapshot returns to one', () => {
  const run = () => {
    const nav = createNav(),
      random = dice(33)
    use(nav, { width: 40, depth: 40, diagonal: 'open', weight: randomGrid(random, 40, 40, 0.2, 5) })
    nav.block({ position: [20, 20], size: [8, 3], yaw: 0.6 })
    nav.flow(1, [
      [3, 3],
      [36, 36],
    ])
    nav.path([1, 1], [38, 38])
    return nav
  }
  const one = run(),
    two = run()
  assert.equal(one.hash, two.hash)
  const saved = one.snapshot(),
    first = one.steer(1, [22, 9])
  one.block({ position: [10, 10], radius: 5 })
  one.refresh(1)
  assert.notEqual(one.hash, two.hash)
  one.restore(saved)
  assert.equal(one.hash, two.hash)
  assert.deepEqual(one.steer(1, [22, 9]), first)
  assert.deepEqual(WebAssembly.Module.imports(one.vm.module), [])
})

test('Veyra rules find paths themselves, within the size they ask for', () => {
  const vm = load(
    navSource(
      `state steps = 0
pub fn plan() {
    nvReset(20, 20, 0.0, 0.0, 1.0)
    for i in 0..15 { nvSet(10 * 20 + i, 0) }
    steps = nvPath(2.5, 2.5, 2.5, 17.5)
}`,
      { cells: 400, fields: 1, blockers: 1, points: 16 },
    ),
  )
  vm.exports.plan()
  assert.equal(vm.exports.steps.value, 4)
  const nav = bindNav(vm)
  assert.deepEqual(nav.capacity, { cells: 400, fields: 1, blockers: 1, points: 16 })
  assert.deepEqual(nav.path([2.5, 2.5], [2.5, 17.5]).points[0], [2.5, 2.5])
  nav.block({ position: [1, 1], radius: 1 })
  assert.throws(() => nav.block({ position: [1, 1], radius: 1 }), /capacity/)
  assert.throws(() => nav.reset({ width: 21, depth: 20 }), /exceeds 400 cells/)
})

test('wrong input is refused before it reaches the grid', () => {
  const nav = createNav({ width: 8, depth: 8 }),
    { hash } = nav
  assert.throws(() => nav.set(64, 1), /cell/)
  assert.throws(() => nav.set(0, 65), /weight/)
  assert.throws(() => nav.set(0, 1.5), /weight/)
  assert.throws(() => nav.path([0, 0], [1]), /point/)
  assert.throws(() => nav.path([NaN, 0], [1, 1]), RangeError)
  assert.throws(() => nav.flow(9, []), /field/)
  assert.throws(() => nav.move(3, [0, 0]), /does not exist/)
  assert.throws(() => nav.reset({ diagonal: 'some' }), /never, open/)
  assert.throws(() => nav.draw(['..', '.']), /equal length/)
  assert.throws(() => nav.restore(null), /different program/)
  assert.equal(nav.hash, hash)
  assert.throws(() => bindNav({ exports: {} }), /navigation module/)
  assert.throws(() => navSource('', { cells: 2 }), /from 4 through 262144/)
  assert.throws(() => navSource('', { rooms: 2 }), /Unknown navigation capacity/)
  assert.deepEqual(nav.capacity, readyNavLimits)
  assert.equal(navLimits.cells, 4096)
})
