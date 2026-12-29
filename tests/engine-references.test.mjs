import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, instantiate } from '../src/index.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import {
  sceneSources,
  ordered,
  objectRef,
  objectRefId,
  standaloneProgram,
} from '../packages/engine/scene.mjs'
import {
  Game,
  gameSources,
  gameTestProgram,
  objectRef as gameRef,
  objectRefId as gameRefId,
} from '../packages/engine/play/index.mjs'
import { Document } from '../web/studio/document.mjs'
import { Board } from '../web/studio/games/project.mjs'

const bonus = script =>
  script.replace('score += 100', 'score += 100\n        if object == OBJ_first { score += 37 }')
const run = stage => {
  for (let tick = stage.state.tick; tick < 45; tick++) stage.step(2)
  return [stage.state.tick, stage.state.score, stage.state.lights]
}
function board() {
  return {
    format: 'veyra.game.1',
    name: 'Counter',
    width: 320,
    height: 240,
    objects: [
      { id: 'trim', label: 'Post', x: 10, y: 22, value: 1 },
      { id: 'post_2', label: 'Post', x: 30, y: 0, value: 17 },
      { id: 'post_h2', label: 'Post', x: 60, y: 70, value: 3 },
    ],
    values: [{ id: 'score' }],
    source:
      'state score = 0\nfn start() { score = int(playObject[OBJ_post__2].value) }\nfn advance(command: int) { score += command }',
  }
}

test('Both editors use one reversible spelling for every valid object ID', () => {
  assert.equal(objectRef, gameRef)
  assert.equal(objectRefId, gameRefId)
  assert.equal(objectRef('first'), 'OBJ_first')
  assert.equal(objectRef('wind-mill'), 'OBJ_wind_hmill')
  assert.equal(objectRef('wind_mill'), 'OBJ_wind__mill')
  const ids = ['A', '_', '_private', 'OBJ_first', 'OBJ_', 'W' + '-'.repeat(47), '_'.repeat(63)]
  let words = ['z']
  for (let n = 0; n < 6; n++) {
    words = words.flatMap(s => ['-', '_', 'h', 'a'].map(c => s + c))
    ids.push(...words)
  }
  const names = new Set()
  for (const id of ids) {
    const name = gameRef(id)
    assert.equal(gameRefId(name), id)
    assert(!names.has(name), name)
    names.add(name)
  }
  for (const id of [
    '',
    'a.b',
    'hello world',
    '__proto__',
    '_a-b',
    '?',
    '-',
    '1a',
    'a\n',
    'é',
    'a'.repeat(64),
    null,
    {},
    'm' + '-'.repeat(48),
  ])
    assert.throws(() => objectRef(id), TypeError)
  for (const name of [
    'OBJ_',
    'OBJ_a_',
    'OBJ_a_h_',
    'OBJ_a-b',
    'OBJ_a_2',
    'OBJ_a_h-',
    'obj_apple',
    'OBJ_Constructor_',
    null,
    {},
    'OBJ_' + '_'.repeat(128),
  ])
    assert.throws(() => objectRefId(name), TypeError)
})

test('An Orchard light still awards 137 on tick 45 after removing unrelated scenery', () => {
  for (const removed of [false, true]) {
    const scene = sampleScene('orchard')
    if (removed) scene.nodes = scene.nodes.filter(n => n.id !== 'apricot')
    scene.script = bonus(scene.script)
    const modules = sceneSources(scene)
    assert.equal(modules[2].source, scene.script)
    assert(modules[1].source.includes('const OBJ_first = ' + (removed ? 5 : 6) + ' // first'))
    const stage = new Stage(scene)
    try {
      assert.deepEqual(run(stage), [45, 137, 1])
      const program = standaloneProgram(scene, new Uint8Array(45).fill(2), stage.state)
      assert.equal(instantiate(compile(program.source)).exports[program.entry](), 137)
    } finally {
      stage.dispose()
    }
  }
})

test('A group and a renamed light bind to their ordered slots, undo still works, deletion is atomic', () => {
  const level = sampleScene('orchard')
  level.script = bonus(level.script)
  const doc = new Document(level)
  try {
    doc.id = 'first'
    const slot = doc.index
    doc.edit((light, project) => {
      light.name = 'Second'
      const parent = light.parent
      light.parent = 'tree-group'
      project.nodes.push({
        ...light,
        id: 'tree-group',
        kind: 'group',
        name: 'Maples',
        parent,
        x: 0,
        y: 0,
        z: 0,
      })
    })
    assert.equal(doc.index, slot + 1)
    assert.deepEqual(run(doc.game), [45, 137, 1])
    doc.duplicate()
    assert.notEqual(doc.id, 'first')
    assert.equal(doc.undo(), true)
    assert.equal(doc.id, 'first')
    assert.deepEqual(run(doc.game), [45, 137, 1])
    const before = doc.level
    const revision = doc.revision
    assert.throws(
      () => doc.remove(),
      error =>
        error.code === 'G1001' &&
        error.file === 'rules.vey' &&
        error.line === 16 &&
        error.column === 22 &&
        error.length === 9 &&
        error.message.includes('OBJ_first'),
    )
    assert.equal(doc.level, before)
    assert.equal(doc.revision, revision)
    assert.equal(doc.game.state.score, 137)
    assert.equal(doc.undo(), true)
    assert.equal(doc.index, slot)
  } finally {
    doc.game.dispose()
  }
})

test('References work in imported modules, drawings with duplicate labels and a standalone game test', () => {
  const p = board()
  p.modules = [
    { name: 'score.vey', source: 'fn initial() -> int = int(playObject[OBJ_post__2].value)' },
  ]
  p.source = p.source.replace('int(playObject[OBJ_post__2].value)', 'initial()')
  const doc = new Board(p)
  try {
    assert.equal(doc.engine.state.score, 17)
    assert.equal(
      doc.edit(p => p.objects.reverse()),
      true,
    )
    assert.equal(
      doc.edit(p => p.objects.shift()),
      true,
    )
    assert.equal(doc.engine.state.score, 17)
    assert.match(gameSources(doc.project)[0].source, /const OBJ_post__2 = 0 /)
    doc.engine.step(12)
    const program = gameTestProgram(doc.project, [12], doc.engine.state)
    const vm = instantiate(compile(program.source))
    assert.equal(vm.exports[program.entry](), 1)
    assert.equal(vm.exports.score.value, 29)
    const before = doc.project
    assert.throws(
      () => doc.edit(p => p.objects.shift()),
      error => error.code === 'G1001' && error.file === 'score.vey' && error.line === 1,
    )
    assert.equal(doc.project, before)
    assert.equal(doc.engine.state.score, 29)
    assert(doc.undo())
    assert.equal(doc.engine.state.score, 17)
    assert(doc.redo())
    assert.equal(doc.engine.state.score, 17)
  } finally {
    doc.engine.dispose()
  }
})

test('Hot edits introduce a new reference without a restart, bad edits leave the current run intact', () => {
  const level = sampleScene('orchard')
  const stage = new Stage(level)
  const game = new Game(board())
  try {
    stage.step(2)
    stage.script(bonus(level.script))
    assert.equal(stage.state.tick, 1)
    assert.throws(
      () => stage.script(bonus(level.script).replace('OBJ_first', 'OBJ_lost')),
      /OBJ_lost/,
    )
    assert.deepEqual(run(stage), [45, 137, 1])
    game.step(1)
    game.replace(board().source.replace('+= command', '+= int(playObject[OBJ_trim].x)'))
    assert.throws(
      () => game.replace(board().source.replace('OBJ_post__2', 'OBJ_missing')),
      /OBJ_missing/,
    )
    assert.equal(game.tick, 1)
    game.step(9)
    assert.equal(game.state.score, 28)
  } finally {
    stage.dispose()
    game.dispose()
  }
})

test('Reserved names cannot be forged by a local, parameter, global, function or loop index', () => {
  for (const code of [
    'state OBJ_missing = 7',
    'fn OBJ_post__2() {}',
    'fn bad(OBJ_post__2: int) {}',
    'fn bad() { let OBJ_post__2 = 2 }',
    'fn bad() { for OBJ_post__2 in 0..3 {} }',
  ]) {
    const p = board()
    p.source = code + '\n' + p.source
    assert.throws(
      () => gameSources(p),
      e => e.code === 'G1002' && e.file === 'rules.vey' && e.line === 1,
    )
  }
  const p = board()
  p.parameters = [{ id: 'OBJ_trim', min: 0, max: 10, value: 4 }]
  assert.throws(() => gameSources(p), /reserves OBJ_/)
  const level = sampleScene('orchard')
  level.script = bonus(level.script).replace('OBJ_first', 'OBJ_first()')
  assert.throws(
    () => sceneSources(level),
    e => e.code === 'G1003' && e.file === 'rules.vey',
  )
})

test('Comments and text literals do not create fake references or alter generated files', () => {
  const level = sampleScene('orchard')
  const original = sceneSources(level)
  const note =
    '\n// OBJ_removed\n# OBJ_gone\n/* OBJ_first /* nested OBJ_bad */ */\ntest "OBJ_bad" { assert utf8len("OBJ_") == 4 }\n'
  level.script += note
  assert.deepEqual(sceneSources(level).slice(0, 2), original.slice(0, 2))
  const p = board()
  assert.equal(ordered(level).length, level.nodes.length)
  const code = gameSources(p)[0].source
  p.source += note
  assert.equal(gameSources(p)[0].source, code)
})
