import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { executablePath } from './native-file.mjs'
import { load } from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
import {
  readScene,
  withStageView,
  hasDepthMotion,
  sceneSources,
  standalone,
  ordered,
} from '../packages/engine/scene.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { capture, readProject } from '../packages/engine/prefabs/index.mjs'
import { Document } from '../web/studio/document.mjs'
import { depthScene } from './projection-fixture.mjs'

test('2D projection keeps original Z curves and settings through JSON and view changes', () => {
  const level = depthScene()
  const original = structuredClone(level)
  const flat = withStageView(level, '2d')
  assert.deepEqual(level, original)
  assert.equal(flat.projection, 'xy')
  assert.deepEqual(
    flat.nodes.filter(hasDepthMotion).map(n => n.id),
    ['rail', 'pine', 'parcel'],
  )
  assert.deepEqual(flat.nodes, level.nodes)
  assert.equal(withStageView(JSON.stringify(flat), '2d').projection, 'xy')
  assert.deepEqual(withStageView(JSON.stringify(flat), '3d'), level)
  const flatSource = sceneSources(flat)[1].source
  assert.match(flatSource, /curve Motion1_x pingpong/)
  assert.match(flatSource, /curve Motion1_y pingpong/)
  assert.doesNotMatch(flatSource, /curve Motion\d+_z|item\[i\]\.z \+= Motion/)
  assert.deepEqual(flat.nodes, level.nodes)
  flat.nodes[1].track.keys[2].z = -1
  assert.deepEqual(level, original)
})

test('ordinary side-view input still rejects depth paths and validates the whole saved motion', () => {
  const level = depthScene()
  assert.throws(() => readScene({ ...level, mode: '2d' }), /Z path/)
  assert.throws(() => withStageView(level, '4d'), /mode/)
  assert.throws(() => readScene({ ...level, projection: 'xy' }), /projection/)
  assert.throws(
    () => readScene({ ...level, projection: 'something-else', mode: '2d' }),
    /projection/,
  )
  const flat = withStageView(level, '2d')
  flat.nodes[1].track.keys[2].z = 500
  assert.throws(() => readScene(flat), /motion offsets/)
})

test('2D runs erase depth only at execution, including moving parents and native exports', t => {
  const original = depthScene()
  const flat = withStageView(original, '2d')
  const a = new Stage(flat),
    b = new Stage(original)
  t.after(() => {
    a.dispose()
    b.dispose()
  })
  for (let i = 1; i <= 240; i++) {
    a.step(0)
    b.step(0)
    for (const [j, obj] of ordered(original).entries()) {
      assert.equal(a.vm.arrays['item.z'][j], 0, obj.id + ' tick ' + i)
      if (obj.kind !== 'player')
        for (const axis of ['x', 'y'])
          assert.equal(a.vm.arrays['item.' + axis][j], b.vm.arrays['item.' + axis][j], obj.id)
    }
    if (i === 60) assert.equal(b.vm.arrays['item.z'][1], 3.75)
  }
  const twin = Stage.fromReplay(a.replay())
  try {
    assert.deepEqual(withStageView(twin.level, '3d'), original)
    assert.deepEqual(twin.state, a.state)
  } finally {
    twin.dispose()
  }
  const source =
    standalone(flat) +
    `
pub fn testSide() -> int {
    start()
    repeat 60 { advance(0) }
    assert item[1].x == 1.0 && item[1].z == 0.0
    assert item[2].z == 0.0 && item[3].z == 0.0
    return tick
}`
  assert.equal(load(source).call('testSide'), 60)
  const dir = mkdtempSync(join(tmpdir(), 'veyra-side-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const program = executablePath(dir, 'side')
  buildNative(source, program, { entry: 'testSide' })
  assert.equal(Number(execFileSync(program)), 60)
})

test('linked components, paint changes, undo and redo keep the same hidden paths', () => {
  const group = capture(depthScene(), 'rail')
  const doc = new Document(group)
  try {
    doc.id = 'deck'
    assert(doc.setView('2d'))
    const undoDepth = doc.past.length
    assert.equal(doc.setView('2d'), false)
    assert.equal(doc.past.length, undoDepth)
    const old = structuredClone(doc.project)
    doc.edit(n => {
      n.color = '#061a23'
    })
    const saved = readProject(JSON.stringify(doc.project))
    assert.deepEqual(saved.level.nodes[1].track, group.level.nodes[1].track)
    assert(doc.setView('3d'))
    assert.equal(doc.selection.color, '#061a23')
    assert.deepEqual(doc.project.templates, group.templates)
    assert.deepEqual(
      doc.level.nodes.filter(hasDepthMotion),
      group.level.nodes.filter(hasDepthMotion),
    )
    assert(doc.undo())
    assert.deepEqual(doc.project, saved)
    assert(doc.undo())
    assert.deepEqual(doc.project, old)
    assert(doc.undo())
    assert.deepEqual(doc.project, group)
    assert(doc.redo())
    assert.deepEqual(doc.project, old)
  } finally {
    doc.game.dispose()
  }
})

test('reparenting a child in side view preserves its initial depth in 3D', () => {
  const doc = new Document(depthScene())
  try {
    doc.id = 'leaf'
    const z = doc.world().z
    doc.setView('2d')
    assert.equal(doc.world().z, 0)
    doc.reparent('rail')
    assert.equal(doc.selection.parent, 'rail')
    doc.setView('3d')
    assert(Math.abs(doc.world().z - z) < 1e-6)
  } finally {
    doc.game.dispose()
  }
})
