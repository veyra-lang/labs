import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { catalogue, areas, keyFor, matches } from '../web/cookbook/catalog.mjs'
import { recipes } from '../web/island/recipes.mjs'
import { bindIsland, islandSource } from '../packages/engine/island/index.mjs'
import { channels, lightingSource } from '../packages/engine/lighting/presets.mjs'
import { compileLighting } from '../packages/engine/lighting/program.mjs'
import { load } from '../src/index.mjs'

const rows = catalogue(JSON.parse(read('web/cookbook/recipes.json')))
test('every recipe has a task, a reproducible check and a real source', () => {
  assert.ok(rows.length >= 100)
  assert.deepEqual(new Set(rows.map(r => r.area)), new Set(Object.keys(areas)))
  for (const field of ['title', 'prompt', 'evidence', 'outcome'])
    assert.equal(new Set(rows.map(row => row[field])).size, rows.length, field)
  const lock = JSON.parse(read('engine.lock.json'))
  for (const row of rows) {
    if (row.repo === 'labs') assert.ok(existsSync(row.file), row.file)
    if (row.repo === 'engine' && row.file.startsWith('packages/'))
      assert.ok(lock.files[row.file], row.file)
    if (row.repo === 'engine' && row.file.startsWith('web/island/'))
      assert.ok(lock.files[row.file], row.file)
    assert.doesNotMatch(row.command, /https?:|[<>]|\b(?:curl|sudo|npx|wget)\b/)
    assert.doesNotMatch(row.prompt, /\n|^Prompt\b/i)
  }
  assert.throws(() => catalogue([...rows, rows[0]]), /Duplicate/)
  for (const path of ['javascript:sample', '../private', 'engine://outside', 'https://outside']) {
    assert.throws(
      () => catalogue([{ ...rows[0], path }, ...rows.slice(1)]),
      /Unexpected recipe path/,
    )
  }
})
test('search finds a task using a name, a synonym or the underlying file', () => {
  for (const [phrase, key] of [
    ['Scratch array', 'local-flags'],
    ['AO', 'lighting-occlusion'],
    ['HDRI', 'lighting-environment'],
    ['LLM orders', 'order-query'],
    ['gamepad button', 'pad-jump'],
    ['WebGPU', 'gpu-kernel'],
    ['agent', 'focused-edit'],
    ['Steam', 'steam-preflight'],
    ['particles.vey', 'storage-ceiling'],
    ['voxel explosion', 'real-debris'],
  ]) {
    const row = rows.find(item => item.id === key)
    assert.ok(matches(keyFor(row), phrase), phrase + ' should match ' + key)
    assert.equal(matches(keyFor(row), 'never-here-9xz'), false)
  }
})
test('the three displayed edits are real island programs and one undo restores the previous plan', () => {
  const counts = { canal: [11, 3], garden: [10, 2], terrace: [12, 2] }
  for (const { id, source } of recipes) {
    const village = bindIsland(load(islandSource(source)))
    village.api.village()
    const before = village.save()
    village.api[id]()
    const after = village.save()
    assert.deepEqual([village.s.homes, village.s.spans], counts[id])
    assert.notDeepEqual(before, after)
    assert.ok(village.undo())
    assert.deepEqual(village.save(), before, id)
    assert.ok(village.redo())
    assert.deepEqual(village.save(), after, id)
  }
})
test('each lighting comparison has two actual frames and a working Veyra control', () => {
  const study = JSON.parse(read('web/covers/light/index.json', 'utf8'))
  assert.equal(study.preset, 'honey')
  assert.equal(study.quality, 'cinema')
  assert.equal(study.amount, 1)
  assert.equal(study.time, 0.5)
  assert.equal(study.effects.length, 16)
  assert.deepEqual(new Set(study.effects.map(e => e.id)), new Set(channels))
  for (const entry of study.effects) {
    assert.ok(rows.some(row => row.id === 'lighting-' + entry.id))
    assert.ok(entry.changed > 0 && entry.peak > 0)
    assert.notEqual(entry.on.sha256, entry.off.sha256)
    for (const ref of [entry.on, entry.off]) {
      const raw = read('web/covers/light/' + ref.file)
      assert.equal(createHash('sha256').update(raw).digest('hex'), ref.sha256)
    }
    const a = compileLighting(lightingSource({ values: { [entry.id]: 0 } })).sample(study.time)
    const b = compileLighting(lightingSource({ values: { [entry.id]: 1 } })).sample(study.time)
    for (const key of channels) {
      if (entry.id === key) {
        assert.equal(a.values[key], 0)
        assert.equal(b.values[key], 1)
      } else assert.equal(a.values[key], b.values[key])
    }
    assert.equal(a.orbit, b.orbit)
  }
})
