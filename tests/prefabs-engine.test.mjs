import test from 'node:test'
import assert from 'node:assert/strict'
import { make } from './prefabs-fixture.mjs'
import { limit, node, ordered } from '../packages/engine/scene.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { importAsset, assetBytes } from '../packages/engine/assets/index.mjs'
import { sprite, boat } from '../tools/studio-assets-fixtures.mjs'
import {
  bakeLevel,
  readProject,
  capture,
  inspect,
  reconcile,
  preview,
  apply,
  place,
  publish,
  revert,
  detach,
  bind,
  forget,
  fork,
  exportPrefab,
  importPrefab,
  readPrefab,
  prefabFormat,
  prefabLimits,
} from '../packages/engine/prefabs/index.mjs'

const change = (input, edit) => {
  const level = bakeLevel(input)
  edit(level)
  return reconcile(input, level)
}
const part = (project, id) => project.level.nodes.find(n => n.id === id)
function linked(mode) {
  const first = capture(make(mode), 'arch', 'Landing')
  const { template, instance } = inspect(first, 'lever')
  return place(first, template.id, {
    at: { x: 0 },
    step: { x: 4 },
    count: 2,
    targets: instance.targets,
  })
}
const idOf = (copy, key) => new Map(copy.parts).get(key)
const keyOf = (copy, id) => copy.parts.find(p => p[1] === id)[0]

test('Three assemblies run independently in actual 2D and 3D play and share the same ordinary scene replay', () => {
  for (const mode of ['2d', '3d']) {
    const project = linked(mode)
    const { level, instances, templates } = project
    assert.equal(templates[0].nodes.length, 7)
    assert.equal(templates[0].ports.length, 1)
    assert.deepEqual(
      instances.map(i => i.channels[0][1]),
      [3, 0, 1],
    )
    assert.equal(level.actions.filter(a => a.when === 'FINISHED').length, 1)
    assert.equal(level.actions.length, 10)
    const key = name => keyOf(instances[0], name)
    assert.equal(new Set(level.nodes.map(n => n.id)).size, level.nodes.length)
    assert.deepEqual(
      instances.map(i => part(project, i.root).x),
      [-4, 0, 4],
    )
    for (const copy of instances) {
      assert.deepEqual(inspect(project, copy.root).overrides, [])
      const id = n => idOf(copy, key(n))
      assert.equal(part(project, id('grass')).parent, id('tree'))
      assert.equal(part(project, id('lever')).channel, part(project, id('door')).channel)
      assert(level.actions.some(r => r.source === id('lever') && r.target === id('spike')))
      assert(level.actions.some(r => r.source === id('lamp') && r.target === 'outer'))
      assert.deepEqual(part(project, id('tree')).track, part(project, 'tree').track)
    }
    const game = new Stage(bakeLevel(project))
    try {
      assert.deepEqual(game.level, level)
      const byId = new Map(ordered(level).map((n, i) => [n.id, i]))
      let checked = false
      for (let i = 0; i < 500 && !game.won; i++) {
        game.step(2)
        if (!checked && game.state.lights === 1) {
          checked = true
          const enabled = game.vm.arrays['item.enabled']
          assert.equal(enabled[byId.get('spike')], 0)
          assert.equal(enabled[byId.get(idOf(instances[1], key('spike')))], 1)
          assert.equal(enabled[byId.get('outer')], 0)
          assert.equal(enabled[byId.get(idOf(instances[1], key('door')))], 1)
        }
      }
      assert(checked)
      assert(game.won)
      assert.equal(game.state.lights, 3)
      assert.equal(game.state.score, 382)
      assert.equal(game.state.falls, 0)
      const replay = game.replay()
      assert(!JSON.stringify(replay).includes('component1'))
      const restored = Stage.fromReplay(replay)
      assert.deepEqual(restored.state, game.state)
      restored.dispose()
    } finally {
      game.dispose()
    }
  }
})
test('Propagation is a three-way merge by field. The root keeps its coordinates and existing IDs survive additions', () => {
  let project = linked()
  const [a, b, c] = project.instances
  const tree = keyOf(a, 'tree'),
    lamp = keyOf(a, 'lamp')
  const first = structuredClone(project)
  project = change(project, level => {
    const n = id => level.nodes.find(n => n.id === id)
    n('arch').x = -4.5
    n('lamp').color = '#a73022'
    n('lamp').x = 1.4
    n('tree').height = 6
    n('tree').track.keys[1].y = 1.1
    n(idOf(b, lamp)).color = '#4455bb'
    n(idOf(c, tree)).height = 1.8
    level.nodes.push(node('grass', { id: 'fern', parent: 'tree', x: -1 }))
    level.actions.find(x => x.source === 'lamp' && x.do === 'award').value = 73
  })
  const baseline = JSON.stringify(project)
  const plan = preview(project, { kind: 'publish', root: 'tree' })
  assert.equal(plan.changed, 2)
  assert.equal(plan.kept, 2)
  assert.equal(JSON.stringify(project), baseline)
  assert.equal(plan.level.nodes.find(n => n.id === idOf(b, lamp)).color, '#4455bb')
  plan.level.nodes[0].name = 'Tampered'
  plan.copies[0].channels[0][1] = 15
  const next = apply(project, plan)
  assert.equal(next.templates[0].version, 2)
  assert.equal(part(next, 'hero').name, part(project, 'hero').name)
  assert.equal(next.instances[1].channels[0][1], 0)
  assert.deepEqual(
    next.instances.map(i => part(next, i.root).x),
    [-4.5, 0, 4],
  )
  for (const copy of next.instances) {
    assert.equal(part(next, idOf(copy, lamp)).x, 1.4)
    assert.equal(part(next, idOf(copy, tree)).track.keys[1].y, 1.1)
    assert.equal(part(next, idOf(copy, tree)).height, copy.root === c.root ? 1.8 : 6)
    const fern = keyOf(next.instances[0], 'fern')
    assert.equal(part(next, idOf(copy, fern)).parent, idOf(copy, tree))
    assert.equal(
      next.level.actions.find(rule => rule.source === idOf(copy, lamp) && rule.do === 'award')
        .value,
      73,
    )
  }
  for (const i of [0, 1, 2])
    for (const [key, id] of first.instances[i].parts) assert.equal(idOf(next.instances[i], key), id)
  assert.deepEqual(
    inspect(next, b.root).overrides.map(d => d.field),
    ['color'],
  )
  assert.equal(part(revert(next, b.root), idOf(b, lamp)).color, '#a73022')
  assert.throws(() => apply(next, plan), { code: 'stale' })
  assert.throws(() => apply(project, structuredClone(plan)), { code: 'stale' })
  assert.deepEqual(readProject(JSON.stringify(next)), next)
})
test('A deleted slot cannot capture an unrelated object that later reuses the same ID', () => {
  let project = linked()
  const [primary, copy] = project.instances
  const grass = keyOf(primary, 'grass')
  const missing = idOf(copy, grass)
  project = change(project, level => {
    level.nodes = level.nodes.filter(n => n.id !== missing)
  })
  project = change(project, level => {
    level.nodes.push(node('tree', { id: missing, name: 'Other tree' }))
  })
  assert.equal(idOf(project.instances[1], grass), null)
  const restored = revert(project, copy.root)
  const replacement = idOf(restored.instances[1], grass)
  assert.notEqual(replacement, missing)
  assert.equal(part(restored, missing).name, 'Other tree')
  assert.equal(part(restored, replacement).kind, 'grass')
})
test('Publication refuses to discard edits, orphan an attached child, or break an outside reference', () => {
  const first = linked()
  const [primary, copy] = first.instances
  const key = keyOf(primary, 'grass'),
    id = idOf(copy, key)
  for (const alter of [
    level => {
      level.nodes.find(n => n.id === id).color = '#482484'
    },
    level => level.nodes.push(node('tree', { id: 'nested', parent: id })),
    level => {
      level.actions.push({ when: 'JUMPED', source: id, do: 'award', value: 8 })
    },
  ]) {
    const next = change(first, level => {
      level.nodes = level.nodes.filter(n => n.id !== 'grass')
      alter(level)
    })
    const copyBefore = JSON.stringify(next)
    assert.throws(() => publish(next, 'arch'), { code: 'reference' })
    assert.equal(JSON.stringify(next), copyBefore)
  }
  const barrier = idOf(copy, keyOf(primary, 'door'))
  const outside = change(first, level => {
    level.nodes = level.nodes.filter(n => n.id !== 'door')
    level.actions.push({ when: 'JUMPED', source: 'hero', do: 'disable', target: barrier })
  })
  assert.throws(() => publish(outside, 'arch'), { code: 'reference' })
  const simple = change(first, level => {
    level.nodes = level.nodes.filter(n => n.id !== 'grass')
  })
  assert.equal(publish(simple, 'arch').level.nodes.length, first.level.nodes.length - 3)
})
test('Rebind never guesses an external target and preserves independently edited actions', () => {
  let project = linked()
  const [primary, copy] = project.instances
  const template = project.templates[0]
  assert.throws(() => place(project, template.id), { code: 'target' })
  const external = template.ports[0].key
  assert.throws(() => place(project, template.id, { targets: [[external, 'lever']] }), {
    code: 'target',
  })
  project = change(project, l => {
    l.nodes.push(node('wall', { id: 'other', x: 20 }))
  })
  project = bind(project, copy.root, { targets: [[external, 'other']], channels: [[3, 11]] })
  const lamp = idOf(copy, keyOf(primary, 'lamp'))
  const lever = idOf(copy, keyOf(primary, 'lever'))
  assert(project.level.actions.some(r => r.source === lamp && r.target === 'other'))
  assert.equal(part(project, lever).channel, 11)
  assert.deepEqual(inspect(project, copy.root).overrides, [])
  project = change(project, level => {
    level.actions.find(r => r.source === lamp && r.do === 'award').value = 92
    level.actions.find(r => r.source === 'lamp' && r.do === 'award').value = 59
  })
  const remap = preview(project, { kind: 'bind', root: copy.root, targets: [[external, 'outer']] })
  assert.equal(remap.changed, 1)
  assert.equal(remap.kept, 1)
  assert(remap.copies[0].bindingsChanged)
  project = apply(project, remap)
  assert(project.level.actions.some(r => r.source === lamp && r.target === 'outer'))
  assert(!project.level.actions.some(r => r.source === lamp && r.target === 'other'))
  project = publish(project, 'arch')
  assert.equal(project.level.actions.find(r => r.source === lamp && r.do === 'award').value, 92)
  assert.deepEqual(
    inspect(project, lamp).overrides.map(d => d.field),
    ['actions'],
  )
  assert.equal(
    revert(project, lamp).level.actions.find(r => r.source === lamp && r.do === 'award').value,
    59,
  )
})
test('Component files carry only their own art. Reused asset IDs and names never bind by accident', () => {
  const marker = importAsset(sprite(), { id: 'art1', name: 'mark.png' })
  const ship = importAsset(boat(), { id: 'art2', name: 'toy.glb' })
  const level = make()
  level.assets = [marker, ship]
  level.nodes.find(n => n.id === 'tree').asset = 'art1'
  const original = capture(level, 'arch')
  const file = exportPrefab(original, original.templates[0].id)
  assert.equal(file.format, prefabFormat)
  assert.equal(file.assets.length, 1)
  const other = make()
  other.assets = [{ ...ship, id: 'art1' }]
  const imported = importPrefab(other, JSON.stringify(file))
  assert.equal(imported.level.assets.length, 2)
  assert.deepEqual(assetBytes(imported.level.assets[1]), new Uint8Array(sprite()))
  assert.notEqual(imported.templates[0].nodes.find(n => n.asset).asset, 'art1')
  const again = importPrefab(imported, file)
  assert.equal(again.level.assets.length, 2)
  assert.throws(() => place(again, again.templates[0].id), { code: 'target' })
  const clone = structuredClone(file)
  clone.template.script = 'run arbitrary text'
  assert.throws(() => readPrefab(clone))
  clone.template = file.template
  clone.assets[0].url = 'outside'
  assert.throws(() => readPrefab(clone))
})
test('Source variants form separate families. Unlinking never deletes baked objects', () => {
  let project = linked()
  const [a, b, c] = project.instances
  const name = 'Original arch'
  project = change(project, l => {
    l.nodes.find(n => n.id === b.root).name = name
  })
  const other = fork(project, b.root, 'Snow arch')
  assert.equal(other.templates.length, 2)
  assert.equal(inspect(other, b.root).template.name, 'Snow arch')
  assert.equal(inspect(other, b.root).overrides.length, 0)
  const moved = change(other, l => {
    l.nodes.find(n => n.id === a.root).color = '#aaccff'
  })
  const next = publish(moved, a.root)
  assert.equal(part(next, c.root).color, '#aaccff')
  assert.equal(part(next, b.root).color, part(other, b.root).color)
  assert.equal(part(next, b.root).name, name)
  const cut = detach(next, c.root)
  assert.equal(inspect(cut, c.root), null)
  const rest = forget(cut, cut.templates[0].id)
  assert.equal(rest.templates.length, 1)
  assert.equal(rest.instances.length, 1)
  assert.deepEqual(bakeLevel(rest), bakeLevel(next))
})
test('A malformed sidecar or exhausted channel budget fails atomically', () => {
  const first = linked()
  const before = JSON.stringify(first)
  for (const delta of [
    p => (p.instances[0].parts[0][1] = 'hero'),
    p => (p.instances[0].parts[1][1] = p.instances[0].parts[2][1]),
    p => (p.templates[0].nodes[2].parent = 'missing'),
    p => (p.instances[0].channels[0][1] = 16),
    p => (p.instances[0].targets[0][1] = 'hero'),
    p => (p.templates[0].actions[0].source = null),
    p => (p.templates[0].nodes[0].href = 'outside'),
    p => (p.instances[0].root = 'tree'),
    p => p.templates.push(p.templates[0]),
    p => p.instances.push(p.instances[0]),
    p => (p.level.nodes.find(n => n.id === 'tree').parent = null),
    p => (p.level.nodes.find(n => n.id === p.instances[1].root).parent = 'grass'),
  ]) {
    const bad = structuredClone(first)
    delta(bad)
    assert.throws(() => readProject(bad))
  }
  const template = first.templates[0].id
  assert.throws(() => capture(first, 'hero'), { code: 'player' })
  assert.throws(() => place(first, template, { count: 65 }), { code: 'count' })
  assert.throws(() => place(first, template, { count: 16, targets: first.instances[0].targets }), {
    code: 'channels',
  })
  assert.throws(
    () =>
      place(first, template, { count: 2, at: { x: 4096 }, targets: first.instances[0].targets }),
    { code: 'position' },
  )
  assert.throws(() => readPrefab('x'.repeat(prefabLimits.fileBytes + 1)), { code: 'size' })
  assert.equal(JSON.stringify(first), before)
})
test('Batch creation supports hundreds of editable nodes within the scene ceiling', () => {
  let p = capture(sampleScene('orchard'), 'tower')
  const key = p.templates[0].id
  p = place(p, key, { at: { x: -120 }, step: { x: 6 }, count: 60 })
  assert.equal(p.level.nodes.length, 502)
  const full = change(p, l => {
    while (l.nodes.length < limit - 15) l.nodes.push(node('grass', { id: 'g' + l.nodes.length }))
  })
  assert.throws(() => place(full, key, { count: 2 }), { code: 'nodes' })
  assert.equal(place(full, key, { count: 1 }).level.nodes.length, limit - 7)
  const edit = change(p, l => {
    l.nodes.find(n => n.id === 'maple').color = '#994400'
  })
  const next = publish(edit, 'tower')
  assert.equal(next.instances.length, 61)
  assert.equal(next.level.nodes.filter(n => n.color === '#994400').length, 61)
  const game = new Stage(bakeLevel(next))
  try {
    assert.equal(game.objects.length, 502)
    game.step(2)
    assert.equal(game.state.tick, 1)
  } finally {
    game.dispose()
  }
})
