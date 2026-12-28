import test from 'node:test'
import assert from 'node:assert/strict'
import {
  backdrops,
  cameraShot,
  colours,
  crop,
  palettes,
  scheme,
  valleyColours,
} from '../packages/engine/appearance.mjs'
import { readScene, sceneSources, expandInputs } from '../packages/engine/scene.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { compareRuns } from '../packages/engine/compare.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { Document } from '../web/studio/document.mjs'

const fixed = { mode: 'fixed', x: 1.75, y: 0.8, z: 2, yaw: -25, pitch: 52, zoom: 1.45 }
const custom = { backdrop: 'city', ...scheme(palettes.violet) }

test('optional camera and palette data preserve unchanged projects byte for byte', () => {
  for (const name of ['orchard', 'crossing', 'midnight', 'empty']) {
    const source = sampleScene(name)
    const bytes = JSON.stringify(source)
    assert.equal('shot' in source, false)
    assert.equal('appearance' in source, false)
    assert.equal(JSON.stringify(readScene({ ...source, appearance: {} })), bytes)
    assert.equal(
      JSON.stringify(readScene({ ...source, appearance: { backdrop: 'classic' } })),
      bytes,
    )
    const project = readScene({ ...source, shot: fixed, appearance: custom })
    assert.deepEqual(readScene(JSON.stringify(project)), project)
    assert.deepEqual(project.shot, fixed)
    assert.deepEqual(project.appearance, custom)
    assert.deepEqual(colours(project), custom)
    assert.equal(JSON.stringify(sampleScene(name)), bytes)
    assert.deepEqual(sceneSources(project), sceneSources(source))
  }
  assert.deepEqual(valleyColours({ theme: 'morning' }), [
    '#aecce8',
    '#f8eab9',
    '#fdf7da',
    '#87b7b0',
    '#54888b',
    '#28596a',
    '#476e83',
  ])
  assert.deepEqual(valleyColours({ theme: 'dusk' }), [
    '#774377',
    '#ffab65',
    '#ffe1a1',
    '#b46271',
    '#603a60',
    '#3c365c',
    '#6b4260',
  ])
  assert.deepEqual(valleyColours({ theme: 'midnight' }), [
    '#18203f',
    '#9772ad',
    '#ffe7ba',
    '#554276',
    '#292849',
    '#15192e',
    '#292346',
  ])
})

test('camera capture and custom colours round trip without accepting invalid views or external references', () => {
  const level = sampleScene('empty')
  for (const mode of ['follow', 'fixed']) {
    assert.equal(cameraShot({ mode }, '3d').y, 0.65)
    assert.equal(cameraShot({ mode }, '2d').y, 0.85)
    for (const backdrop of backdrops) {
      const chosen = readScene({
        ...level,
        shot: { mode },
        appearance: { backdrop, sun: '#FAB123' },
      })
      assert.equal(chosen.shot.mode, mode)
      assert.equal(chosen.appearance.sun, '#fab123')
    }
  }
  for (const shot of [
    null,
    [],
    {},
    'fixed',
    { mode: 'orbit' },
    { ...fixed, x: 1e6 },
    { ...fixed, z: NaN },
    { ...fixed, yaw: -181 },
    { ...fixed, pitch: 0 },
    { ...fixed, pitch: 90 },
    { ...fixed, zoom: 9 },
    { ...fixed, zoom: 0.1 },
    { ...fixed, zoom: '1' },
    { ...fixed, zoom: null },
    { ...fixed, src: 'other' },
  ])
    assert.throws(() => readScene({ ...level, shot }))
  for (const appearance of [
    null,
    [],
    false,
    'blue',
    { url: 'relative' },
    { backdrop: '<script>' },
    { sky: 'rgba(1,2,3)' },
    { accent: 'url(icon.png)' },
    { surface: 0 },
    { horizon: '#abc' },
    { shade: '#e2e8e2cc' },
  ])
    assert.throws(() => readScene({ ...level, appearance }))
  for (const width of [1, 320, 1920, 8192])
    for (const height of [1, 320, 1920, 8192])
      for (const x of [-100000, -5, 0, 20, 100000]) {
        const { start, span } = crop(width, height, x, Math.PI * 0.5)
        assert.ok(start >= 0 && span > 0 && start + span <= 1)
      }
})

test('undo, redo, comparison, and replay share the same game state with different visual settings', () => {
  const base = sampleScene('orchard')
  const doc = new Document(base)
  try {
    doc.edit((_, level) => {
      level.appearance = custom
      level.shot = fixed
    })
    const after = doc.game.level
    const copy = doc.game.level
    copy.shot.yaw = 90
    copy.appearance.accent = '#000000'
    assert.deepEqual(doc.game.level, after)
    assert.equal(doc.undo(), true)
    assert.deepEqual(doc.game.level, base)
    assert.equal(doc.redo(), true)
    assert.deepEqual(doc.game.level, after)
    const commands = expandInputs([
      [2, 89],
      [18, 100],
      [2, 177],
    ])
    const diff = compareRuns(
      commands,
      () => new Stage(base),
      () => new Stage(after),
    )
    assert.equal(diff.first, null)
    assert.equal(diff.count, 0)
    for (const command of commands) doc.game.step(command)
    assert.equal(doc.game.state.score, 500)
    const replay = Stage.fromReplay(doc.game.replay())
    try {
      assert.deepEqual(replay.state, doc.game.state)
      assert.deepEqual(replay.level.shot, fixed)
      assert.deepEqual(replay.level.appearance, custom)
    } finally {
      replay.dispose()
    }
  } finally {
    doc.game.dispose()
  }
})
