// These checks have no engine dependency. tools/godot-test.mjs also
// exercises both calling conventions in the real Godot editor and game.
import '../tools/lib/studio-source.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { kernel } from '../packages/studio/godot/methods.mjs'
import { gameBindings } from '../packages/studio/godot/game.mjs'
const { buildGodot } = await import('../packages/studio/godot/index.mjs')
import { templates } from '../web/studio/games/project.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
const { generateBoard } = await import('../packages/studio/desktop/bridge.mjs')
const { generateStage } = await import('../packages/studio/desktop/stage.mjs')
import { bakeScene } from '../packages/engine/mesh/index.mjs'
import { projectFiles } from '../packages/studio/godot/project.mjs'

test('a kernel publishes only the typed calls, constants and fixed channels', () => {
  const files = kernel(read(new URL('../examples/traffic.vey', import.meta.url), 'utf8'), {
    className: 'CityMeter',
  })
  const api = JSON.parse(files['api.json'])
  assert.equal(api.name, 'CityMeter')
  assert.equal(api.first_view, 'recent')
  assert(!api.methods.some(f => f.source?.startsWith('$')))
  assert(!api.methods.some(m => m.name === 'vy_measure'))
  assert.deepEqual(
    api.methods.find(m => m.name === 'vy_main').params.map(p => p.default),
    [120, 731],
  )
  assert.equal(api.methods.find(m => m.name === 'read_recent').size, 256)
  assert.equal(api.methods.find(m => m.name === 'write_recent').result, 'bool')
  assert.match(files['settings.h'], /VY_MAX_ARGS 2/)
  assert.match(files['methods.inc'], /vy_call_main/)
  assert(!Object.keys(files).some(s => s.endsWith('.wasm')))
})
test('unusual names, unsupported growth and execution limits get explicit diagnostics', () => {
  const basic = 'pub fn main() -> int = 1'
  for (const name of [
    '',
    'under',
    'A',
    'Do;exit',
    '../File',
    'Normal\\n',
    'BAD"',
    'A'.repeat(65),
  ]) {
    assert.throws(() => kernel(basic, { className: name }), /Godot class name/)
    assert.throws(() => gameBindings(name), /Godot class name/)
  }
  for (const budget of [-1, 1.5, NaN, 2147483648])
    assert.throws(() => kernel(basic, { budget }), /budget/)
  assert.throws(
    () => kernel(read(new URL('../examples/grow.vey', import.meta.url), 'utf8')),
    /fixed storage/,
  )
  const vm = kernel('pub fn u__f(k: int)->int=k')
  const name = JSON.parse(vm['api.json'])
    .methods.find(f => f.source === 'u__f')
    .name.slice(3)
  assert(vm['game.h'].includes('vy_call_' + name + '('))
})
test('both board and stage keep labels out of the C source and all executable scripts', () => {
  for (const stage of [false, true]) {
    const marker = 'Biscuit-42-"$TEST"-07'
    const project = stage ? sampleScene('orchard') : templates.sparks.create()
    project.name = marker
    let meta
    const opt = {
      collect: entry => {
        meta = entry
      },
    }
    const data = stage ? generateStage(project, opt, bakeScene) : generateBoard(project, opt)
    const files = projectFiles('Island', meta, stage)
    assert.equal(JSON.parse(files['game.vdata']).name, marker)
    assert(!data['board.c'].includes(marker))
    assert(!data['game.c'].includes(marker))
    for (const [name, text] of Object.entries(files)) {
      if (name.endsWith('.gd') || name.endsWith('.tscn')) assert(!text.includes(marker))
    }
    assert.equal(!!files['assemble.gd'], stage)
    assert(files['main.gd'].includes('Island.new()'))
  }
})
test('a missing or invalid input cannot replace another project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-project-'))
  write(join(dir, 'project.godot'), 'keep')
  assert.throws(() => buildGodot('bad', dir), /existing project/)
  assert.equal(read(join(dir, 'project.godot'), 'utf8'), 'keep')
  assert.throws(() => buildGodot('x'.repeat(7 * 1048576 + 1), join(dir, 'new')), /7 MiB/)
})

test('record results and 64-bit channels preserve their exact public order', () => {
  const files = kernel(`struct Sample { value: real, indexValue: int, active: bool }
buffer stamps: u64[3]
buffer offsets: i64[2]
buffer flags: u32[4]
pub fn readSample(p: Sample) -> Sample = p`)
  const api = JSON.parse(files['api.json'])
  const find = name => api.methods.find(m => m.name === name)
  const entry = find('vy_readSample')
  assert.equal(entry.result, 'series')
  assert.deepEqual(
    entry.results.map(field => field.type),
    ['real', 'int', 'bool'],
  )
  assert.deepEqual(
    entry.params.map(field => field.name),
    ['p.value', 'p.indexValue', 'p.active'],
  )
  assert.equal(find('read_stamps').size, 6)
  assert.equal(find('write_offsets').wordOrder, 'low-high')
  assert.equal(find('write_offsets').elementType, 'i64')
  assert.equal(find('write_flags').size, 4)
  assert.match(files['methods.inc'], /&out0, &out1, &out2/)
  assert.match(files['methods.inc'], /UINT32_MAX/)
})
