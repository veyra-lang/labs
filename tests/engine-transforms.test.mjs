import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { executablePath } from './native-file.mjs'
import { buildNative } from '../src/native-build.mjs'
import { load } from '../src/index.mjs'
import {
  Stage,
  scene,
  node,
  readScene,
  worldBases,
  localVector,
  worldVector,
  withStageView,
  standalone,
} from '../packages/engine/index.mjs'
import { bakeScene } from '../packages/engine/mesh/index.mjs'
import { capture, inspect, readProject, revert } from '../packages/engine/prefabs/index.mjs'
import { importAsset } from '../packages/engine/assets/index.mjs'
import { readCharacter } from '../packages/engine/character/project.mjs'
import { ValleyView } from '../packages/engine/render2.mjs'
import { Document } from '../web/studio/document.mjs'
import { previewScene } from '../web/studio/animation-model.mjs'
import { sprite } from '../tools/studio-assets-fixtures.mjs'

const close = (x, y) => assert.ok(Math.abs(x - y) < 0.00002, x + ' vs ' + y)
const point = (actual, expected) => {
  for (const axis of ['x', 'y', 'z']) close(actual[axis], expected[axis])
}
const run = (t, level) => {
  const stage = new Stage(level)
  t.after(() => stage.dispose())
  return stage
}
const at = (game, id) => {
  const i = game.objects.findIndex(n => n.id === id)
  const a = game.vm.arrays
  return { x: a['item.x'][i], y: a['item.y'][i], z: a['item.z'][i] }
}

test('scene transforms are bounded, canonical and independent of artwork fitting', t => {
  for (const transform of [
    [],
    null,
    2,
    { z: 10 },
    { scale: 0 },
    { scaleX: -1 },
    { scale: 1, scaleZ: 1 },
    { scaleY: 17 },
    { rotationX: Infinity },
    { rotationY: '45' },
    { rotationZ: 361 },
  ])
    assert.throws(() => node('group', { transform }))
  assert.throws(() => node('player', { transform: { scale: 2 } }), /upright/)
  assert.deepEqual(node('floor', { transform: { rotationZ: 0, scale: 1 } }), node('floor'))
  for (const scale of [16, 0.05])
    assert.throws(
      () =>
        scene({
          nodes: [
            node('player'),
            node('group', { transform: { scale } }),
            node('wall', { parent: 'group', transform: { scale } }),
          ],
        }),
      /Combined scale/,
    )
  const perpendicular = scene({
    nodes: [
      node('player'),
      node('group', { transform: { scaleX: 16 } }),
      node('wall', { parent: 'group', transform: { rotationY: 90, scaleX: 16 } }),
    ],
  })
  assert.throws(() => withStageView(perpendicular, '2d'), /Combined scale/)
  assert.equal(perpendicular.mode, '3d')
  const art = importAsset(sprite(), { id: 'sprite' })
  const level = scene({
    assets: [art],
    nodes: [
      node('player'),
      node('floor', { asset: art.id, scale: 3, rotationZ: 62 }),
      node('light', { x: 2, parent: 'floor' }),
    ],
  })
  const game = run(t, level)
  assert.equal(worldBases(game.level).size, 0)
  point(at(game, 'light'), { x: 2, y: 0, z: 0 })
  assert.equal('bases' in bakeScene(level), false)
  level.nodes[1].transform = { rotationY: 90 }
  assert.throws(() => readCharacter(level), /Stage controller/)
  assert.throws(() => readScene({ ...level, mode: '2d' }), /about Z/)
  const flat = withStageView(level, '2d')
  assert.equal(flat.projection, 'xy')
  assert.deepEqual(withStageView(JSON.stringify(flat), '3d'), level)
  point(at(run(t, flat), 'light'), { x: 2, y: 0, z: 0 })
  point(at(run(t, level), 'light'), { x: 0, y: 0, z: -2 })
})

test('inherited non-uniform scale, tilt and shear survive picking, mesh export and path preview', t => {
  const level = scene({
    mode: '2d',
    appearance: { backdrop: 'transparent' },
    nodes: [
      node('player', { x: -6 }),
      node('wall', { parent: 'pivot', x: 1, width: 3, height: 0.4, transform: { rotationZ: 45 } }),
      node('group', { id: 'pivot', transform: { rotationZ: 90, scaleX: 2, scaleY: 0.5 } }),
      node('light', { x: 1, y: 0.5, parent: 'wall' }),
    ],
  })
  const game = run(t, level)
  const m = worldBases(level).get('wall')
  const diag = Math.SQRT1_2
  point(at(game, 'wall'), { x: 0, y: 2, z: 0 })
  point(at(game, 'light'), { x: -0.75 * diag, y: 2 + diag, z: 0 })
  const local = { x: 1.21, y: 0.11, z: 0 }
  const delta = worldVector(m, local)
  point(localVector(m, delta), local)
  const baked = bakeScene(level)
  assert.deepEqual(baked.bases[2], m.map(Math.fround))
  assert.ok(baked.parts.some(part => part.node === 2))
  const preview = previewScene(level, 'wall')
  preview.pose(2, { x: 1, y: 2, z: 0 })
  point(preview.center(), { x: -1, y: 4, z: 0 })
  close(preview.vm.arrays['item.x'][3], -1 - 0.75 * diag)
  const calls = []
  const canvas = new Proxy(
    { transform: (...args) => calls.push(args) },
    {
      get: (o, k) => o[k] ?? (() => {}),
    },
  )
  const view = new ValleyView({ getContext: () => canvas })
  t.after(() => view.dispose())
  view.setup(level, game.objects)
  view.size(900, 600, 1)
  view.render(game.vm, { editing: true, selection: 2, time: 0 })
  const hit = view.project(delta.x, 2 + delta.y)
  assert.equal(view.pick(hit.x, hit.y), 2)
  const miss = view.project(1, 2)
  assert.equal(view.pick(miss.x, miss.y), -1)
  assert.ok(calls.some(([a, b, c, d]) => a === m[0] && b === -m[1] && c === -m[3] && d === m[4]))
})

test('the Canvas depth fallback draws and picks all three visible faces after a quarter turn', t => {
  const level = scene({
    appearance: { backdrop: 'transparent' },
    nodes: [
      node('player', { x: -9 }),
      node('wall', { transform: { rotationY: 90 }, width: 6, depth: 0.5, height: 1 }),
    ],
  })
  const game = run(t, level)
  const mock = new Proxy({}, { get: (target, key) => target[key] ?? (() => {}) })
  const view = new ValleyView({ getContext: () => mock }, true)
  t.after(() => view.dispose())
  view.setup(level, game.objects)
  view.size(900, 600, 1)
  view.render(game.vm, { time: 0 })
  assert.equal(view.areas.find(a => a.index === 1).faces.length, 3)
  for (const z of [-2.9, 0, 2.9]) {
    const p = view.project(0, 0.5, z)
    assert.equal(view.pick(p.x, p.y), 1)
  }
  const miss = view.project(2.4, 0.5, 0)
  assert.equal(view.pick(miss.x, miss.y), -1)
})

test('the upright player rides a scaled path in world coordinates through seeks and native replay', t => {
  const track = { mode: 'once', keys: [{ frame: 0 }, { frame: 60, x: 3, y: 1, z: 2 }] }
  const level = scene({
    nodes: [
      node('player', { parent: 'pivot' }),
      node('group', {
        id: 'pivot',
        transform: { rotationY: 90, scaleX: 2, scaleY: 1.5, scaleZ: 0.5 },
      }),
      node('floor', { parent: 'pivot', width: 4, depth: 5, track }),
      node('tree', { parent: 'floor', x: 1, axis: 'y', travel: 1, duration: 2 }),
    ],
  })
  const game = run(t, level)
  for (let i = 0; i < 60; i++) game.step()
  const end = game.state
  assert.ok(end.grounded)
  point(at(game, 'floor'), { x: 1, y: 1.5, z: -6 })
  point(at(game, 'tree'), { x: 1, y: 3, z: -8 })
  close(end.playerX, 1)
  close(end.playerY, 1.5)
  close(end.playerZ, -6)
  const tape = game.replay()
  game.seek(17)
  game.seek(60)
  assert.deepEqual(game.state, end)
  const restored = Stage.fromReplay(JSON.parse(JSON.stringify(tape)))
  t.after(() => restored.dispose())
  assert.deepEqual(restored.state, end)
  assert.deepEqual(at(restored, 'tree'), at(game, 'tree'))
  const source =
    standalone(level) +
    `
pub fn transformed() -> int {
    start()
    repeat 60 { advance(0) }
    assert abs(playerX - 1.0) < 0.0001 && abs(playerZ + 6.0) < 0.0001
    assert abs(playerY - 1.5) < 0.0001 && grounded
    assert item[3].z == -8.0 && item[3].y == 3.0
    return tick
}`
  assert.equal(load(source).call('transformed'), 60)
  const dir = mkdtempSync(join(tmpdir(), 'veyra-transform-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const program = executablePath(dir, 'transform')
  buildNative(source, program, { entry: 'transformed' })
  assert.equal(Number(execFileSync(program)), 60)
})

test('thin diagonal walls and sensors leave empty corners free and clip against their actual faces', t => {
  const tilt = { rotationY: 45 }
  const shape = { width: 6, depth: 0.2, transform: tilt }
  const level = scene({
    nodes: [
      node('player', { x: -2, z: -1.5 }),
      node('floor', { width: 20, depth: 20 }),
      node('light', shape),
      node('wall', { ...shape, x: 1 }),
    ],
  })
  const game = run(t, level)
  game.step()
  assert.equal(game.state.lights, 0)
  for (let i = 0; i < 64; i++) game.step(2)
  assert.equal(game.state.lights, 0)
  assert.ok(game.state.playerX > 0.5)
  for (let i = 0; i < 62; i++) game.step(2)
  assert.equal(game.state.lights, 1)
  close(game.state.playerX, 2.5 - 2 * 0.29 - 0.1 * Math.SQRT2)
  assert.equal(game.state.falls, 0)
})

test('a moving child pushes along the transformed axis without taking over common script names', t => {
  const game = run(
    t,
    scene({
      nodes: [
        node('player'),
        node('floor', { width: 10, depth: 10 }),
        node('group', { id: 'rack', transform: { rotationY: 90, scaleZ: 2 } }),
        node('wall', {
          parent: 'rack',
          z: 1.5,
          width: 4,
          depth: 0.2,
          axis: 'z',
          travel: 1.5,
          duration: 4,
          phase: 0.5,
        }),
      ],
      script: `state basis = 0
state hull = 0
fn setPlane(value: int) { basis = value }
fn onStart() { setPlane(1) }
fn onStep() { hull += basis }
fn onEvent(event: int, object: int) {}`,
    }),
  )
  for (let i = 0; i < 120; i++) game.step()
  close(game.state.playerX, -0.49)
  close(game.state.playerZ, 0)
  assert.equal(game.vm.exports.hull.value, 120)
  assert.equal(game.state.falls, 0)
})

test('both directions of a ramp support the whole player without repeated landings', t => {
  for (const sign of [-1, 1]) {
    const game = run(
      t,
      scene({
        mode: '2d',
        nodes: [node('player'), node('floor', { width: 10, transform: { rotationZ: sign * 30 } })],
      }),
    )
    for (let i = 0; i < 80; i++) {
      game.step(2)
      const s = game.state
      assert.equal(s.grounded, true)
      close(s.playerY, (sign * s.playerX + 0.29) / Math.sqrt(3))
    }
    assert.deepEqual(
      game.events.map(e => e.kind),
      ['LANDED'],
    )
    game.step(16)
    assert.equal(game.state.grounded, false)
    assert.equal(game.state.jumps, 1)
  }
})

test('reparenting keeps the pose, undo restores local values and components retain transform overrides', t => {
  const level = scene({
    nodes: [
      node('player'),
      node('group', { id: 'root', x: 3, transform: { rotationY: 90, scale: 2 } }),
      node('group', { id: 'other', z: -2, transform: { rotationZ: 30, scale: 0.5 } }),
      node('tree', { x: 1, parent: 'root', transform: { rotationX: 17 } }),
      node('light', { x: 1, y: 2, z: 3, parent: 'tree' }),
    ],
  })
  const doc = new Document(level)
  t.after(() => doc.game.dispose())
  doc.id = 'tree'
  const tree = doc.world(),
    light = doc.world('light')
  assert.ok(doc.reparent('other'))
  point(doc.world(), tree)
  point(doc.world('light'), light)
  assert.ok(doc.undo())
  assert.deepEqual(doc.level, level)
  assert.ok(doc.redo())
  point(doc.world('light'), light)
  const linked = new Document(capture(level, 'root'))
  t.after(() => linked.game.dispose())
  linked.id = 'tree'
  linked.edit(n => {
    n.transform = { rotationY: 24 }
  })
  const saved = readProject(JSON.stringify(linked.project))
  assert.equal(inspect(saved, 'tree').overrides[0].field, 'transform')
  const restored = revert(saved, 'root')
  assert.deepEqual(restored.level.nodes.find(n => n.id === 'tree').transform, { rotationX: 17 })
  doc.edit((n, l) => {
    l.nodes.find(v => v.id === 'other').transform = { scaleY: 3 }
  })
  const before = doc.level
  assert.throws(() => doc.reparent(null), /shear/)
  assert.deepEqual(doc.level, before)
})
