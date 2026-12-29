import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { execute } from '../editor/operations.mjs'
import { jobs } from '../editor/jobs.mjs'
import { references, argumentsFor } from '../editor/navigation.mjs'
import { documentInfo } from '../src/language-service.mjs'
import { version } from '../src/index.mjs'

const source = 'pub fn product(a:int,b:int=2)->int=a*b\ntest "multiply" {assert product(3)==6}'
const runner = new URL('../editor/worker.mjs', import.meta.url)

test('editor source commands handle defaults, invalid arguments, exhausted budgets and oversized input', () => {
  const entry = 'product'
  const fn = documentInfo(source).manifest.functions.find(f => f.name === entry)
  assert.deepEqual(argumentsFor(fn, '3, -9'), ['3', '-9'])
  assert.deepEqual(argumentsFor(fn, '3'), ['3'])
  for (const text of ['3,,4', '3,', '1 2 3', '']) assert.throws(() => argumentsFor(fn, text))
  assert.equal(execute({ action: 'run', source, entry, args: ['7'] }).result, '14')
  assert.equal(execute({ action: 'run', source, entry, args: ['7', '-2'] }).result, '-14')
  assert.match(
    execute({ action: 'run', source, entry, args: ['3.5'] }).diagnostic.message,
    /integer/,
  )
  assert.match(execute({ action: 'run', source, entry: '$test0' }).diagnostic.message, /public/)
  const endless = execute({ action: 'run', source: 'pub fn main(){while true {}}', entry: 'main' })
  assert.equal(endless.ok, false)
  assert.match(endless.diagnostic.message, /budget/i)
  assert.equal(endless.diagnostic.line, 1)
  assert.match(execute({ action: 'run', source: ' '.repeat(512001) }).diagnostic.message, /512,000/)
})

test('isolated debug and optimized tests include properties and can select a single case', () => {
  const program =
    'state total=0\ntest "one" {total+=10 assert total==10}\ntest "clean" {assert total==0}\ntest "sample" for n in samples(12,seed:7){assert n==n}'
  const all = execute({ action: 'tests', source: program })
  assert.equal(all.ok, true)
  assert.deepEqual(
    all.checks.map(v => v.invocations),
    [1, 1, 12],
  )
  const single = execute({ action: 'tests', source: program, testId: '$test1' })
  assert.equal(single.checks.length, 1)
  assert.equal(single.checks[0].title, 'clean')
  const broken = execute({ action: 'tests', source: source.replace('==6', '==7') })
  assert.equal(broken.ok, false)
  assert.equal(broken.checks[0].diagnostic.actual, 6)
  assert.equal(broken.checks[0].diagnostic.line, 2)
  assert.equal(broken.checks[0].build, 'debug')
})

test('a proposal cannot replace the original assertions or remove an export unseen, including CRLF', () => {
  const original = source.replaceAll('\n', '\r\n')
  const candidate = original.replace('a*b', 'a+b').replace('==6', '==5')
  assert.equal(execute({ action: 'tests', source: candidate }).ok, true)
  const failed = execute({ action: 'review', original, source: candidate })
  assert.equal(failed.ok, false)
  assert.equal(failed.phase, 'original tests')
  assert.equal(failed.checks[0].diagnostic.file, 'original.vey')
  assert.equal(failed.checks[0].diagnostic.line, 2)
  const ok = execute({ action: 'review', original, source: original })
  assert.equal(ok.ok, true)
  assert.deepEqual(
    ok.checks.map(t => t.group),
    ['original', 'candidate'],
  )
  const changed = execute({
    action: 'review',
    original: 'pub fn helper()->int=7',
    source: 'pub fn other()->int=7',
  })
  assert.equal(changed.ok, false)
  assert.equal(changed.changes[0].name, 'helper')
  const item = execute({ action: 'task', source: original, goal: 'Allow a negative multiplier.' })
  assert.equal(item.ok, true)
  assert.ok(item.prompt.endsWith(original))
  assert.match(item.prompt, /Allow a negative multiplier/)
  assert.match(item.prompt, /original\.vey/)
  assert.ok(!item.prompt.includes(process.cwd()))
})

test('sampled failures produce an isolated boundary or a confirmed stateful prefix', () => {
  const bounded =
    'pub fn cap(n:int)->int=clamp(n,0,256) test "limit" for n in samples(512,seed:37){assert cap(n)<=255}'
  const reduced = execute({ action: 'tests', source: bounded }).checks[0].replay
  assert.equal(reduced.values.n, 256)
  assert.ok(reduced.reduced)
  assert.match(reduced.source, /let n: int = 256/)
  const state =
    'state counter=0 test "accumulator" for n in samples(128,seed:901){counter+=1 assert counter<9}'
  const prefix = execute({ action: 'tests', source: state }).checks[0].replay
  assert.equal(prefix.isolated, false)
  assert.match(prefix.summary, /first 9 trials/)
  assert.match(prefix.source, /samples\(9, seed: 901\)/)
})

test('an offline trace follows a real curve and an assertion fault', () => {
  const lift = read(new URL('../examples/lift.vey', import.meta.url), 'utf8')
  const result = execute({ action: 'trace', source: lift, entry: 'main', args: ['1.75'] })
  assert.equal(result.ok, true)
  assert.equal(result.report.result, 1)
  assert.ok(result.report.frames.length >= 2)
  assert.equal(result.report.frames.at(-1).op, 'return')
  const check = execute({ action: 'trace', source: lift, test: 'on the way back' })
  assert.equal(check.ok, true)
  const bad = execute({ action: 'trace', source: source.replace('==6', '==7'), test: 'multiply' })
  assert.equal(bad.ok, false)
  assert.equal(bad.report.frames.at(-1).op, 'fault')
  assert.equal(bad.report.fault.line, 2)
  assert.ok(JSON.stringify(bad.report).length < 2 * 1024 * 1024)
})

test('reference navigation distinguishes local bindings, fields and non-ASCII names', () => {
  const text = 'state n=1\r\nfn times(n:int)->int=n*n\r\npub fn ιζηθ()->int=times(n)'
  const refs = references(text)
  const positions = (line, character) =>
    refs({ line, character }).map(v => [v.start.line, v.start.character])
  assert.deepEqual(positions(0, 6), [
    [0, 6],
    [2, 25],
  ])
  assert.deepEqual(positions(1, 9), [
    [1, 9],
    [1, 21],
    [1, 23],
  ])
  assert.deepEqual(positions(1, 3), [
    [1, 3],
    [2, 19],
  ])
  assert.equal(refs({ line: 1, character: 9 }, false).length, 2)
  assert.deepEqual(positions(2, 7), [[2, 7]])
  const fields = 'state x=1\nfield body[2]{x:int}\npub fn read()->int=body[0].x+x'
  assert.equal(references(fields)({ line: 0, character: 6 }).length, 2)
})

test('worker jobs resolve only after stopping and recover from cancellation', async () => {
  const service = jobs(runner)
  try {
    assert.equal(service.busy, false)
    const active = service.launch({
      action: 'run',
      source: 'pub fn main(){while true {}}',
      entry: 'main',
    })
    await assert.rejects(service.launch({ action: 'tests', source }), /active/)
    await service.cancel()
    assert.equal(await active, null)
    assert.equal(service.busy, false)
    const result = await service.launch({ action: 'run', source, entry: 'product', args: ['9'] })
    assert.equal(result.result, '18')
    assert.equal(service.busy, false)
    const closed = service.launch({
      action: 'run',
      source: 'pub fn main(){while true {}}',
      entry: 'main',
    })
    await service.dispose()
    assert.equal(await closed, null)
    await assert.rejects(service.launch({ action: 'tests', source }), /deactivated/)
  } finally {
    await service.dispose()
  }
  const short = jobs(runner, 1)
  try {
    await assert.rejects(short.launch({ action: 'tests', source }), /time limit/)
    assert.equal(short.busy, false)
  } finally {
    await short.dispose()
  }
})

test('extension manifest gates active actions on trust and its grammar matches current language tokens', () => {
  const json = path => JSON.parse(read(new URL('../editor/' + path, import.meta.url)))
  const manifest = json('package.json')
  assert.equal(manifest.version, version)
  assert.equal(manifest.capabilities.untrustedWorkspaces.supported, 'limited')
  for (const action of ['run', 'trace', 'test', 'copyTask', 'preserve', 'review', 'diff']) {
    const command = manifest.contributes.commands.find(c => c.command === 'veyra.' + action)
    assert.match(command.enablement, /isWorkspaceTrusted/)
  }
  const grammar = json('syntax.json')
  const pattern = name => new RegExp(grammar.patterns.find(p => p.name === name).match, 'u')
  const curve = pattern('meta.declaration.curve.veyra')
  assert.deepEqual(curve.exec('curve Lift pingpong {').slice(1), ['curve', 'Lift', 'pingpong'])
  assert.equal(curve.test('let curve = 4'), false)
  const number = pattern('constant.numeric.veyra')
  for (const value of ['1_000n', '125ms', '20deg', '1.75s', '.125f64', '0b1010', '0xFF'])
    assert.equal(number.exec(value)?.[0], value)
})
