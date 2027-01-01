import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createCompiler } from '../labs/compiler/browser.mjs'
import { compile, instantiate } from '../labs/src/index.mjs'
import { localSources } from '../labs/src/local-sources.mjs'
import { bindNav } from '../engine/packages/engine/nav/index.mjs'
import { dice, randomGrid, dijkstra } from '../engine/tests/nav-reference.mjs'
import { saveState, stateParts } from '../engine/packages/engine/app/state.mjs'

const name = 'engine/packages/engine/nav/nav.vey'
const source = readFileSync(name, 'utf8')
const old = execFileSync('git', ['-C', 'engine', 'show', 'f068e70:packages/engine/nav/nav.vey'], {
  encoding: 'utf8',
})
const current = localSources([{ name, source }])
assert.equal(current.length, 2)
const baseline = createCompiler(readFileSync('veyra/build/baseline/veyra.wasm'))
const modules = [
  baseline.compile(old, { metadata: true, simd: false }),
  compile(current, { simd: false }),
  compile(current, { checked: true }),
]
const navs = modules.map(m => bindNav(instantiate(m)))
const parts = navs.map(n => stateParts(n.vm))
const sizes = [
  baseline.compile(old, { metadata: false, simd: false }).bytes.length,
  compile(current, { metadata: false, simd: false }).bytes.length,
]
const random = dice(74582)
const rules = ['never', 'open', 'one', 'always']
let paths = 0,
  blocked = 0,
  snapshots = 0
for (let round = 0; round < 320; round++) {
  const width = 8 + Math.floor(random() * 14),
    depth = 8 + Math.floor(random() * 14)
  const grid = {
    width,
    depth,
    diagonal: rules[round % 4],
    weight: randomGrid(random, width, depth, 0.1 + random() * 0.25, round % 3 ? 9 : 1),
  }
  const open = grid.weight.flatMap((w, i) => (w ? [i] : []))
  const pick = () => open[Math.floor(random() * open.length)]
  if (round & 4) {
    grid.floor = grid.weight.map(() => Math.floor(random() * 3) * 0.5)
    grid.climb = 0.5
  }
  for (const nav of navs) {
    nav.reset({ width, depth, diagonal: grid.diagonal })
    grid.weight.forEach((w, i) => nav.set(i, w))
    if (grid.floor) nav.cells.floor.set(grid.floor)
  }
  const from = pick(),
    costs = dijkstra(grid, [from])
  for (let k = 0; k < 5; k++) {
    const to = pick()
    const results = navs.map(n => n.path(n.centre(from), n.centre(to)))
    for (const result of results.slice(1)) assert.deepEqual(result, results[0])
    if (costs[to] === Infinity) {
      assert.equal(results[0], null)
      blocked++
    } else assert.equal(Math.round(results[0].cost * 58), costs[to])
    paths++
  }
  const first = saveState(parts[0])
  for (const part of parts.slice(1)) {
    const next = saveState(part)
    assert.deepEqual(next.values, first.values)
    assert.equal(Buffer.compare(next.memory, first.memory), 0)
    snapshots++
  }
}
console.log({ sizes, paths, blocked, snapshots })
