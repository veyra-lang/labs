import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { compile, instantiate } from '@veyra-lang/veyra'
import { limit, readScene, scene, sceneMemory, sceneSources } from '../packages/engine/scene.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { sampleScene, templates } from '../packages/engine/templates.mjs'
import { readCharacter } from '../packages/engine/character/project.mjs'
import { planeLimit } from '../packages/engine/stage-data.mjs'

const kinds = ['wall', 'tree', 'light', 'grass', 'floor', 'decor', 'hazard', 'door', 'pad', 'group']
/** A field of scenery with groups, movement and turned objects around a run. */
function field(count, { mode = '3d', turn = i => i % 360 } = {}) {
  const nodes = [
    { kind: 'player', id: 'player', y: 0.5 },
    { kind: 'floor', id: 'ground', width: 160, depth: 160 },
    { kind: 'group', id: 'raft', y: 0.2, axis: 'x', travel: 1, duration: 3 },
  ]
  for (let i = nodes.length; i < count; i++) {
    const angle = i * 2.399963,
      reach = 2.5 + Math.sqrt(i) * 0.9
    nodes.push({
      kind: kinds[i % kinds.length],
      id: 'n' + i,
      x: +(Math.cos(angle) * reach).toFixed(3),
      z: mode === '2d' ? 0 : +(Math.sin(angle) * reach).toFixed(3),
      y: i % 9 ? 0 : 1.5,
      force: 9 + (i % 5),
      channel: i % 16,
      parent: i % 50 === 0 ? 'raft' : null,
      ...(i % 7 ? {} : { axis: 'y', travel: 0.5, duration: 2 + (i % 3), phase: 0.25 }),
      ...(i % 3
        ? {}
        : { transform: mode === '2d' ? { rotationZ: turn(i) } : { rotationY: turn(i) } }),
    })
  }
  return scene({ nodes, mode })
}
const walk = tick =>
  (tick % 90 < 6 ? 16 : 0) | (tick % 400 < 260 ? 2 : 1) | (tick % 230 < 90 ? 4 : 0)

test('existing scenes keep their exact level program', () => {
  // Recorded with the release that allowed 512 objects.
  const expected = {
    orchard: '30fc711a040abfe0',
    crossing: '2071e4d7dfaf0f6c',
    midnight: '3dcdce83d1751b1f',
    empty: 'e0b5531a70213188',
    '2d40': '7038f03b8c1d1783',
    '2d512': '48c967fb41631601',
    '3d40': '6c45cc408c67cbba',
    '3d512': '7a6dcc70a6571919',
  }
  const hash = level =>
    createHash('sha256').update(sceneSources(level)[1].source).digest('hex').slice(0, 16)
  const found = Object.fromEntries(Object.keys(templates).map(id => [id, hash(sampleScene(id))]))
  for (const mode of ['2d', '3d'])
    for (const n of [40, 512]) found[mode + n] = hash(field(n, { mode }))
  assert.deepEqual(found, expected)
})

test('a table and spelled-out calls run the same scene', () => {
  // One extra object far away moves the scene from one form to the other.
  for (const mode of ['2d', '3d']) {
    const calls = field(512, { mode })
    const nodes = [...calls.nodes, { kind: 'decor', id: 'extra', x: 4000 }]
    const table = readScene({ ...calls, nodes })
    assert.match(sceneSources(calls)[1].source, /\n    place\(PLAYER/)
    assert.match(sceneSources(table)[1].source, /buffer stageRows: int\[\]/)
    const a = new Stage(calls),
      b = new Stage(table)
    for (let tick = 0; tick < 1500; tick++) {
      a.step(walk(tick))
      b.step(walk(tick))
    }
    assert.deepEqual(b.state, a.state)
    const lanes = a.vm.manifest.arrays.map(l => l.name)
    for (const lane of lanes.filter(l => /^(item|stageBasis)\.(?!first|end)/.test(l)))
      assert.deepEqual(
        Array.from(b.vm.arrays[lane].subarray(0, 512)),
        Array.from(a.vm.arrays[lane].subarray(0, 512)),
        mode + ' ' + lane,
      )
    // Equal shapes share their planes in a table.
    const hull = ({ arrays }, i) =>
      Array.from({ length: arrays['stageBasis.end'][i] - arrays['stageBasis.first'][i] }, (_, k) =>
        ['x', 'y', 'z', 'extent'].map(
          axis => arrays['stageHull.' + axis][arrays['stageBasis.first'][i] + k],
        ),
      )
    let faces = 0
    for (let i = 0; i < 512; i++) {
      assert.deepEqual(hull(b.vm, i), hull(a.vm, i))
      faces += hull(a.vm, i).length
    }
    assert.ok(faces > 100)
    a.dispose()
    b.dispose()
  }
})

test('the largest scene plays, seeks and stays inside the usual budget', () => {
  assert.equal(limit, 4096)
  const level = field(limit)
  const stage = new Stage(level)
  const states = []
  for (let tick = 0; tick < 700; tick++) {
    stage.step(walk(tick))
    if (tick === 199) states.push(stage.state)
  }
  states.push(stage.state)
  assert.equal(stage.vm.exports.nodeCount.value, limit)
  assert.ok(states[1].tick === 700 && states[1].jumps > 1)
  assert.ok(stage.loop.earliest === 0, 'keeps more than the last seconds')
  stage.seek(200)
  assert.deepEqual(stage.state, states[0])
  stage.seek(700)
  assert.deepEqual(stage.state, states[1])
  stage.dispose()
  assert.equal(sceneMemory(level), 4 * 1048576)
  assert.equal(sceneMemory(field(512)), 1048576)
  // The editors and exporters compile with these limits.
  const vm = instantiate(
    compile(sceneSources(level), { maxBytes: sceneMemory(level), fuel: 300000, simd: false }),
  )
  vm.call('start')
})

test('scenes above the limit and too many tilted shapes are refused', () => {
  const nodes = [{ kind: 'player', id: 'player' }]
  for (let i = 1; i <= limit; i++) nodes.push({ kind: 'grass', id: 'g' + i })
  assert.throws(() => scene({ nodes }), /Use 1 to 4096 nodes/)
  assert.equal(scene({ nodes: nodes.slice(0, limit) }).nodes.length, limit)

  const tilted = shape =>
    scene({
      nodes: nodes
        .slice(0, limit)
        .map((n, i) => (i ? { ...n, kind: 'wall', transform: shape(i) } : n)),
    })
  assert.throws(
    () => sceneSources(tilted(i => ({ rotationX: i % 90, rotationY: i % 77, rotationZ: i % 53 }))),
    /too many different tilted shapes/,
  )
  // Every wall may face its own way, or share a few tilted shapes.
  for (const shape of [i => ({ rotationY: i / 12 }), i => ({ rotationX: i % 30, rotationZ: 20 })]) {
    const [kernel] = sceneSources(tilted(shape))
    const planes = +kernel.source.match(/const PLANE_COUNT = (\d+)/)[1]
    assert.ok(planes > 0 && planes <= planeLimit)
    new Stage(tilted(shape)).dispose()
  }
})

test('the character importer keeps its own limit', () => {
  const nodes = [
    { kind: 'player', id: 'player', y: 1 },
    { kind: 'floor', id: 'ground', width: 40, depth: 40 },
  ]
  for (let i = 2; i < 513; i++) nodes.push({ kind: 'grass', id: 'g' + i, x: i % 19, z: 3 })
  assert.throws(() => readCharacter(scene({ nodes })), /at most 512 scene nodes/)
  assert.equal(readCharacter(scene({ nodes: nodes.slice(0, 512) })).scene.nodes.length, 512)
})
