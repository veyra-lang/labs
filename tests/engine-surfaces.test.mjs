import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { executablePath } from './native-file.mjs'
import { execFileSync } from 'node:child_process'
import { Stage } from '../packages/engine/runtime.mjs'
import { scene, node } from '../packages/engine/scene.mjs'
import { buildNative } from '../src/native-build.mjs'

// A visible character's swept hull must not penetrate any enabled solid.
// All values are checked at every tick, including the first after a restore.
function separate(game, solids) {
  const a = game.vm.arrays
  const p = game.state
  for (const [i, n] of solids) {
    if (!a['item.enabled'][i]) continue
    const x = a['item.x'][i],
      y = a['item.y'][i],
      z = a['item.z'][i]
    const bottom = n.kind === 'floor' ? y - n.height : y
    if (Math.abs(x - p.playerX) >= n.width / 2 + 0.29 - 0.0004) continue
    if (Math.abs(z - p.playerZ) >= n.depth / 2 + 0.29 - 0.0004) continue
    const depth = Math.min(p.playerY + 1.07, bottom + n.height) - Math.max(p.playerY, bottom)
    assert.ok(
      depth < 0.0004,
      n.id + ' intersects the body at tick ' + p.tick + ' by ' + depth + ' m',
    )
  }
}
function inspect(game, limit, mask = 0) {
  const obstacles = game.objects
    .map((n, i) => [i, n])
    .filter(([, n]) => ['wall', 'door', 'floor'].includes(n.kind))
  for (let i = 0; i < limit; i++) {
    game.step(mask)
    separate(game, obstacles)
  }
}
const lift = () =>
  node('floor', { id: 'lift', width: 8, depth: 5, axis: 'y', travel: 2, duration: 4 })
const roof = () => node('floor', { id: 'roof', y: 2.5, height: 0.35, width: 5, depth: 4 })
test('a rising lift cannot carry its rider through a ceiling in either node order', () => {
  let end
  for (const order of [
    [lift(), roof()],
    [roof(), lift()],
  ]) {
    const game = new Stage(scene({ nodes: [node('player', { id: 'rider' }), ...order] }))
    try {
      inspect(game, 43)
      assert.equal(game.state.falls, 0)
      inspect(game, 1)
      assert.equal(game.state.falls, 1)
      assert.equal(game.vm.exports.waitingForRoom.value, 1)
      inspect(game, 76)
      assert.equal(game.state.falls, 1)
      if (end) assert.deepEqual(game.state, end)
      end = game.state
      inspect(game, 120)
      assert.equal(game.state.falls, 1)
      assert.equal(game.vm.exports.waitingForRoom.value, 0)
      assert.ok(game.state.grounded)
      assert.ok(Math.abs(game.state.playerY) < 1e-4)
      assert.equal(game.events.filter(e => e.kind === 'RESPAWNED').length, 1)
      game.seek(43)
      inspect(game, 77)
      assert.deepEqual(game.state, end)
    } finally {
      game.dispose()
    }
  }
})
test('moving solids and moving parents push a stationary or approaching body on both axes', () => {
  for (const axis of ['x', 'z'])
    for (const sign of [-1, 1])
      for (const parent of [false, true]) {
        const moving = { axis, travel: 4, duration: 4, phase: sign > 0 ? 0.5 : 0, [axis]: sign * 2 }
        const nodes = [
          node('player', { id: 'hero' }),
          node('floor', { id: 'base', width: 20, depth: 20 }),
          ...(parent ? [node('group', { id: 'ram', ...moving })] : []),
          node('wall', {
            id: 'plough',
            width: axis === 'x' ? 0.4 : 4,
            depth: axis === 'z' ? 0.4 : 4,
            ...(parent ? { parent: 'ram' } : moving),
          }),
        ]
        const game = new Stage(scene({ nodes }))
        try {
          inspect(game, 120)
          const value = axis === 'x' ? game.state.playerX : game.state.playerZ
          assert.ok(Math.abs(value + sign * 2.49) < 0.001, axis + ' ' + value)
          assert.equal(game.state.falls, 0)
          game.seek(0)
          inspect(game, 120, axis === 'x' ? (sign > 0 ? 2 : 1) : sign > 0 ? 8 : 4)
          assert.equal(game.state.falls, 0)
        } finally {
          game.dispose()
        }
      }
})
test('opposing surfaces close a corridor once, wait for a safe spawn and replay natively', () => {
  const walls = [-1, 1].map(side =>
    node('wall', {
      id: side > 0 ? 'right' : 'left',
      x: side * 2,
      width: 0.35,
      height: 2,
      depth: 5,
      axis: 'x',
      travel: 1.75,
      duration: 4,
      phase: side > 0 ? 0.5 : 0,
    }),
  )
  const game = new Stage(
    scene({
      nodes: [node('player', { id: 'spawn' }), node('floor', { width: 10, depth: 10 }), ...walls],
    }),
  )
  const dir = mkdtempSync(join(tmpdir(), 'veyra-walls-'))
  try {
    inspect(game, 240)
    assert.equal(game.state.falls, 1)
    assert.equal(game.vm.exports.waitingForRoom.value, 0)
    const out = executablePath(dir, 'walls')
    buildNative(game.testSource().replace('return score', 'return falls'), out)
    assert.equal(Number(execFileSync(out)), 1)
  } finally {
    game.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
