import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { executablePath } from './native-file.mjs'
import { load } from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
import {
  Stage,
  scene,
  node,
  readScene,
  sceneSources,
  standalone,
} from '../packages/engine/index.mjs'
import { readTrack, trackFrame, trackSource } from '../packages/engine/motion.mjs'
import { Document } from '../web/studio/document.mjs'
const track = readTrack({
  mode: 'pingpong',
  keys: [
    { frame: 0 },
    { frame: 24, ease: 'hold' },
    { frame: 145, x: 2, y: 1, z: 0.5, ease: 'smooth' },
    { frame: 241, x: 3, y: 0.5, z: 1, ease: 'easeOut' },
  ],
})
const level = () =>
  scene({
    nodes: [
      node('floor', { parent: 'lift', depth: 6, width: 8 }),
      node('player'),
      node('group', { id: 'lift', track }),
      node('tree', {
        id: 'plant',
        parent: 'lift',
        x: 3,
        track: readTrack({ mode: 'once', keys: [{ frame: 0 }, { frame: 17, y: 2 }] }),
      }),
      node('decor', {
        id: 'flag',
        track: readTrack({ mode: 'loop', keys: [{ frame: 0 }, { frame: 31, y: 2 }] }),
      }),
    ],
  })
test('a moving parent carries a rider, children and a second independent path across turns and seeks', () => {
  const game = new Stage(level()),
    models = game.objects
  const path = load(trackSource(track)),
    a = game.vm.arrays
  const index = id => models.findIndex(n => n.id === id)
  const coordinate = (id, key) => a['item.' + key][index(id)]
  const at = t => {
    assert.equal(game.state.tick, t)
    const f = trackFrame(track, t)
    for (const k of ['x', 'y', 'z']) {
      const pos = path.call('Motion_' + k + '_at', f / 120)
      assert.equal(coordinate('lift', k), pos)
      assert.equal(coordinate('floor', k), pos)
      assert.ok(
        Math.abs(game.state['player' + k.toUpperCase()] - pos) < 2e-5,
        'failed on ' + k + ' at tick ' + t,
      )
    }
    assert.ok(
      Math.abs(coordinate('plant', 'y') - coordinate('floor', 'y') - (2 * Math.min(t, 17)) / 17) <
        1e-5,
    )
    assert.ok(Math.abs(coordinate('flag', 'y') - (2 * (t % 31)) / 31) < 1e-5)
  }
  for (let i = 1; i <= 1800; i++) {
    game.step(0)
    if (i < 520 || i % 19 === 0) at(i)
  }
  assert.equal(game.state.falls, 0)
  for (const t of [0, 11, 24, 138, 145, 241, 242, 481, 482, 724, 1000, 1794, 1800]) {
    game.seek(t)
    at(t)
  }
  const twin = Stage.fromReplay(game.replay())
  assert.deepEqual(twin.state, game.state)
  const copy = game.objects
  copy[index('lift')].track.keys[1].x = 438
  assert.equal(game.objects[index('lift')].track.keys[1].x, 0)
  game.dispose()
  twin.dispose()
})
test('the exported program can replay animated sections without the editor or JavaScript', () => {
  const s = level()
  assert.match(sceneSources(s)[1].source, /curve Motion0_y pingpong/)
  const text =
    standalone(s) +
    `
    pub fn pathTest() -> int {
        start()
        repeat 145 { advance(0) }
        assert playerY == 1.0 && item[0].z == 0.5
        repeat 337 { advance(0) }
        assert playerY == 0.0 && item[0].x == 0.0
        return tick
    }`
  assert.equal(load(text).call('pathTest'), 482)
  const folder = mkdtempSync(join(tmpdir(), 'veyra-motion-'))
  try {
    const out = executablePath(folder, 'motion')
    buildNative(text, out, { entry: 'pathTest' })
    assert.equal(Number(execFileSync(out)), 482)
  } finally {
    rmSync(folder, { force: true, recursive: true })
  }
})
test('paths are independent after duplication and invalid edits never change a running scene', () => {
  const doc = new Document(level())
  doc.id = 'lift'
  doc.duplicate()
  const copy = doc.id
  doc.edit(obj => {
    obj.track.keys[2].x = 3
  })
  assert.equal(doc.level.nodes.find(v => v.id === 'lift').track.keys[2].x, 2)
  assert.equal(doc.selection.track.keys[2].x, 3)
  doc.undo()
  assert.equal(doc.id, copy)
  assert.equal(doc.selection.track.keys[2].x, 2)
  const old = JSON.stringify(doc.level)
  assert.throws(() =>
    doc.edit(obj => {
      obj.track.keys[2].frame = 0
    }),
  )
  assert.throws(() =>
    doc.edit(obj => {
      obj.track.keys[2].y = NaN
    }),
  )
  assert.throws(() =>
    doc.edit(obj => {
      obj.track.keys[1].ease = 'not a polynomial'
    }),
  )
  assert.throws(() =>
    doc.edit(obj => {
      obj.axis = 'x'
    }),
  )
  assert.equal(JSON.stringify(doc.level), old)
  assert.throws(() => trackSource(track, 'Bad; fn mine()'))
  assert.throws(() => readScene({ ...level(), mode: '2d' }))
  assert.throws(() => node('player', { track }))
  doc.game.dispose()
})
