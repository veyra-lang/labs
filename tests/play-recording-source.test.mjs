import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { executablePath } from './native-file.mjs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import '../tools/lib/studio-source.mjs'
import { load } from '../src/index.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { expandInputs, standaloneProgram, standalone } from '../packages/engine/scene.mjs'
import { Game, gameTestProgram, gameTestSource } from '../packages/engine/play/index.mjs'
import { glassProject, glassRun } from '../packages/engine/paint/index.mjs'
import { courses } from '../web/studio/courses.mjs'
const { testForTake } = await import('../web/studio/stage-compare.mjs')

function run({ source, entry }, expected, ownMain = false) {
  for (const debug of [false, true]) {
    const vm = load(source, { debug, tests: true, fuel: 10000000 })
    vm.call(vm.manifest.tests.at(-1).name)
    if (ownMain) {
      assert.equal(vm.call('main'), 42)
      assert.notEqual(entry, 'main')
    }
    assert.equal(load(source).call(entry), expected)
  }
}
const cliPath = fileURLToPath(new URL('../src/cli.mjs', import.meta.url))
function cli(t, { source, entry }, expected) {
  assert.ok(source.includes('// veyra run playthrough.vey ' + entry + '\n'))
  const folder = mkdtempSync(join(tmpdir(), 'veyra-replay-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'playthrough.vey')
  writeFileSync(file, source)
  const value = execFileSync(process.execPath, [cliPath, 'run', file, entry], {
    encoding: 'utf8',
  })
  assert.equal(Number(value), expected)
  const executable = executablePath(folder, 'attempt')
  execFileSync(process.execPath, [
    cliPath,
    'build',
    file,
    '--native',
    '--entry',
    entry,
    '-o',
    executable,
  ])
  assert.equal(Number(execFileSync(executable, { encoding: 'utf8' })), expected)
}

test('A stage preserves its own main and comparison tests execute the recorded commands', t => {
  const level = sampleScene('orchard')
  level.script +=
    '\npub fn main()->int = 42\nstate stageRecording = 0\ntest "recorded playthrough" { assert main() == 42 }\n'
  const inputs = expandInputs(courses.orchard)
  const g = new Stage(level)
  t.after(() => g.dispose())
  for (const input of inputs) g.step(input)
  const program = standaloneProgram(level, inputs, g.state)
  assert.equal(program.entry, 'stageRecordingAlt1')
  assert.ok(program.source.includes(level.script.trim()))
  assert.ok(program.source.includes('test "recorded playthrough (2)"'))
  assert.equal(g.testSource(), program.source)
  assert.equal(standalone(level, inputs, g.state), program.source)
  run(program, 500, true)
  cli(t, program, 500)
  const take = testForTake(level, inputs, g.state, 'score')
  run({ source: take, entry: program.entry }, 500, true)
})

test('A board avoids declared names in its modules and every generated group', t => {
  const p = glassProject(1)
  p.modules[0].source += '\nfn playTake0() {}\nstate playRecording = 9\n'
  p.source +=
    '\npub fn main()->int = 42\nconst playRecordingAlt1 = 1\ntest "recorded game" {assert main()==42}\n'
  const inputs = glassRun(1)
  const g = new Game(p)
  t.after(() => g.dispose())
  for (const input of inputs) g.step(input)
  const program = gameTestProgram(p, inputs, g.state)
  assert.equal(program.entry, 'playRecordingAlt2')
  assert.ok(program.source.includes('fn playTake0Alt1()'))
  assert.ok(program.source.includes('test "recorded game (2)"'))
  assert.ok(program.source.includes(p.source.trim()))
  assert.equal(g.testSource(), program.source)
  assert.equal(gameTestSource(p, inputs, g.state), program.source)
  run(program, inputs.length, true)
  cli(t, program, inputs.length)
})

test('Only top-level identifiers reserve a recording entry', () => {
  const p = glassProject(1)
  p.source +=
    '\n// fn main()\n# fn main()\nfn checkLocal(){let main=42 assert main==42}\ntest "fn main()" { checkLocal() }'
  const program = gameTestProgram(p, [0, 0, 0])
  assert.equal(program.entry, 'main')
  run(program, 3)
  p.source += '\nstate main = 11'
  const hidden = gameTestProgram(p, [0, 0, 0])
  assert.equal(hidden.entry, 'playRecording')
  run(hidden, 3)
})

test('A five-minute stage can export a different command every tick', t => {
  const p = sampleScene('empty')
  p.script += '\nfn stageTake0() {}\n'
  const inputs = Uint8Array.from({ length: 36000 }, (_, i) => i & 1)
  const g = new Stage(p)
  t.after(() => g.dispose())
  for (const input of inputs) g.step(input)
  const program = standaloneProgram(p, inputs, g.state)
  assert.equal(program.entry, 'main')
  assert.ok(program.source.includes('fn stageTake0Alt1()'))
  assert.match(program.source, /buffer stageButtons: byte\[\] = \[/)
  assert.ok(program.source.length < 150000)
  assert.equal((program.source.match(/fn stageTake\d+/g) ?? []).length, 2)
  const vm = load(program.source, { tests: true, fuel: 100000000 })
  vm.call(vm.manifest.tests.at(-1).name)
  assert.equal(vm.exports.tick.value, inputs.length)
  assert.throws(() => standaloneProgram(p, new Uint8Array(36001)))
})
