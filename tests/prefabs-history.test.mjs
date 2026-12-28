import test from 'node:test'
import assert from 'node:assert/strict'
import { Document, historyLimits, historyCost } from '../web/studio/document.mjs'
import { workingCopy, unpackCopy } from '../web/studio/library.mjs'
import {
  capture,
  place,
  publish,
  inspect,
  preview,
  apply,
  reconcile,
  bind,
  exportPrefab,
  readProject,
} from '../packages/engine/prefabs/index.mjs'
import { make } from './prefabs-fixture.mjs'
import { importAsset } from '../packages/engine/assets/index.mjs'
import { sprite } from '../tools/studio-assets-fixtures.mjs'

const create = () => {
  const one = capture(make(), 'arch')
  const entry = one.instances[0]
  return place(one, entry.template, {
    count: 2,
    at: { x: 0 },
    step: { x: 4 },
    targets: entry.targets,
  })
}
test('An ordinary document has the old scene shape. Authoring follows undo, redo, replacement, and hot rule edits', () => {
  const scene = make()
  const doc = new Document(scene)
  try {
    assert.deepEqual(doc.project, scene)
    const one = capture(doc.project, 'arch')
    doc.replace(one, 'arch')
    assert.deepEqual(doc.project, one)
    assert(doc.undo())
    assert.equal(doc.linked, null)
    assert.deepEqual(doc.project, scene)
    assert(doc.redo())
    assert.deepEqual(doc.project, one)
    const spread = create()
    doc.replace(spread, 'tree')
    doc.edit(n => {
      n.height = 9
    })
    const updated = structuredClone(doc.project)
    const proposal = preview(doc.project, { kind: 'publish', root: doc.id })
    assert.equal(proposal.changed, 2)
    doc.replace(apply(doc.project, proposal), doc.id)
    assert.equal(doc.project.templates[0].version, 2)
    assert.equal(doc.level.nodes.filter(n => n.height === 9).length, 3)
    assert(doc.undo())
    assert.deepEqual(doc.project, updated)
    assert.equal(doc.level.nodes.filter(n => n.height === 9).length, 1)
    doc.applyScript(doc.level.script + '\n// revision')
    assert.equal(doc.project.level.script, doc.game.level.script)
    assert.deepEqual(doc.project.instances, spread.instances)
    assert(doc.undo())
    assert.deepEqual(doc.project, updated)
    assert(doc.redo())
    assert(doc.level.script.endsWith('// revision'))
    const draft = 'unfinished '
    const saved = workingCopy(doc.project, draft)
    const parsed = unpackCopy(JSON.parse(JSON.stringify(saved)))
    const clone = new Document(parsed.data)
    assert.deepEqual(clone.project, doc.project)
    assert.equal(parsed.draft, draft)
    clone.game.dispose()
    doc.replace(make('2d'))
    assert(!doc.linked)
    assert.equal(doc.project.mode, '2d')
  } finally {
    doc.game.dispose()
  }
})
test('Editing removes only deliberate slots and rejects moves across linked roots before committing', () => {
  const doc = new Document(create())
  try {
    const snapshot = structuredClone(doc.project)
    doc.id = 'tree'
    assert.throws(() => doc.reparent(null), { code: 'part' })
    assert.equal(doc.revision, 0)
    assert.deepEqual(doc.project, snapshot)
    doc.remove()
    const changed = inspect(doc.project, 'arch')
    assert.equal(changed.overrides.filter(k => k.field === 'removed').length, 2)
    doc.undo()
    assert.deepEqual(doc.project, snapshot)
    doc.id = 'outer'
    assert.throws(() => doc.remove(), { code: 'target' })
    assert.deepEqual(doc.project, snapshot)
    doc.id = 'arch'
    doc.remove()
    assert.equal(doc.linked.instances.length, 2)
    doc.undo()
    assert.deepEqual(doc.project, snapshot)
    doc.redo()
    assert.equal(doc.linked.instances.length, 2)
  } finally {
    doc.game.dispose()
  }
})
test('Deleting a linked branch does not discard external or global event rules', () => {
  for (const source of ['hero', null]) {
    const input = create()
    input.level.actions.push({ when: 'JUMPED', source, do: 'disable', target: 'door', value: 12 })
    const doc = new Document(input)
    try {
      const snapshot = structuredClone(doc.project)
      for (const id of ['door', 'arch']) {
        doc.id = id
        assert.throws(() => doc.remove(), { code: 'reference' })
        assert.deepEqual(doc.project, snapshot)
        assert.equal(doc.revision, 0)
      }
      const edited = structuredClone(doc.level)
      edited.actions.pop()
      doc.replace(edited, 'arch')
      doc.remove()
      assert.equal(doc.linked.instances.length, 2)
      doc.undo()
      doc.undo()
      assert.deepEqual(doc.project, snapshot)
    } finally {
      doc.game.dispose()
    }
  }
})

test('Normal and linked snapshots respect the same bounded history while art stays shared', () => {
  const original = make()
  const art = importAsset(sprite(), { id: 'art1', name: 'mark.png' })
  original.assets = [art]
  original.nodes.find(n => n.id === 'tree').asset = 'art1'
  const doc = new Document(capture(original, 'arch'))
  try {
    doc.id = 'tree'
    for (let i = 0; i < 96; i++)
      doc.edit(n => {
        n.x = i / 8
      })
    const cost = historyCost(doc)
    assert(cost.metadata <= historyLimits.metadata)
    assert(cost.entries <= historyLimits.entries)
    assert.equal(cost.payload, 0)
    doc.removeAsset('art1')
    assert(!exportPrefab(doc.project, doc.linked.templates[0].id).assets)
    assert(doc.undo())
    assert.equal(exportPrefab(doc.project, doc.linked.templates[0].id).assets[0].data, art.data)
    const invalid = structuredClone(doc.project)
    invalid.level.script = 'incomplete'
    const previous = doc.game
    assert.throws(() => doc.replace(invalid, 'tree'))
    assert.equal(doc.game, previous)
    assert.equal(doc.id, 'tree')
  } finally {
    doc.game.dispose()
  }
})
test('An external connection added to one member needs explicit consent before sharing', () => {
  let input = create()
  const edited = structuredClone(input.level)
  edited.nodes.push({ ...edited.nodes.find(n => n.id === 'outer'), id: 'secondWall' })
  edited.actions.push({ when: 'OPENED', source: 'lever', do: 'disable', target: 'secondWall' })
  input = reconcile(input, edited)
  assert.throws(() => publish(input, 'arch'), { code: 'new-target' })
  const next = publish(input, 'arch', { shareNewTargets: true })
  assert.equal(next.level.actions.filter(a => a.target === 'secondWall').length, 3)
  assert.deepEqual(next, readProject(next))
  assert.throws(() =>
    bind(next, 'arch', {
      targets: [
        ['socket1', 'outer'],
        ['socket2', 'outer'],
      ],
    }),
  )
})
