import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  symlinkSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
  existsSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { task } from '../src/review.mjs'
import { create } from '../src/create.mjs'

const cli = resolve('src/cli.mjs')
const cap = 16 * 1024 * 1024
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-project-with spaces-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
function run(cwd, ...args) {
  const child = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 15000 })
  if (child.error) throw child.error
  return { status: child.status, output: (child.stdout + child.stderr).trim() }
}

test('every starter command uses the same ceiling as the generated build and task', t => {
  const root = fixture(t)
  const cwd = join(root, 'new project')
  create([cwd, '--template', 'service'], () => {})
  const scope = join(root, 'node_modules/@veyra-lang')
  mkdirSync(scope, { recursive: true })
  symlinkSync(resolve('.'), join(scope, 'veyra'), 'junction')
  const get = path => read(join(cwd, path), 'utf8')
  const { scripts } = JSON.parse(get('package.json'))
  const check = script => {
    const [executable, ...args] = scripts[script].split(' ')
    if (script === 'build') return run(cwd, ...args)
    assert.equal(executable, 'veyra')
    assert.match(scripts[script], /--max-bytes 16MiB\b/)
    return run(cwd, cli, ...args, '--json')
  }
  assert.match(get('TASK.md'), /"maxBytes": 16777216/)
  assert.match(
    get('TASK.md'),
    /veyra review original\.vey candidate\.vey --json --max-bytes 16777216/,
  )
  assert.match(get('AGENTS.md'), /--max-bytes 16MiB/)
  assert.match(get('README.md'), /--max-bytes 16MiB/)
  // An empty collection claiming the complete budget stays small at runtime.
  const source = 'list ledger: int[] limit 4194304\n' + get('reference.vey')
  write(join(cwd, 'main.vey'), source)
  const checked = JSON.parse(check('task').output)
  assert.equal(checked.limits.maxBytes, cap)
  assert.equal(checked.memory.ceiling, cap)
  assert.equal(checked.memory.initial, 0)
  for (const name of ['test', 'review', 'build']) {
    const result = check(name)
    assert.equal(result.status, 0, result.output)
  }
  const lastGood = read(join(cwd, 'app.wasm'))
  // Just one additional int is enough to exceed the budget.
  write(join(cwd, 'main.vey'), 'buffer ledger: int[4194305]\n' + get('reference.vey'))
  for (const name of ['test', 'review', 'trace', 'build']) {
    const result = check(name)
    assert.equal(result.status, 1, name + ' ' + result.output.slice(0, 200))
    assert.match(result.output, /16777216 byte limit/)
  }
  // Tasks are still generated on a broken program and carry its diagnostic.
  assert.match(JSON.parse(check('task').output).diagnostic.message, /16777216 byte limit/)
  assert.ok(!existsSync(join(cwd, 'run.html')))
  assert.deepEqual(read(join(cwd, 'app.wasm')), lastGood)
})

test('task review instructions use fixed placeholders and preserve both limits', t => {
  const cwd = fixture(t)
  const original = "changes & notes' ($x).vey",
    candidate = './-ответ номер 2.vey',
    dependency = "shared #1 'base'.vey"
  write(join(cwd, dependency), 'fn triple(x:int)->int=x*3')
  const source = 'pub fn main(n:int=4)->int=triple(n)\ntest "works"{assert main()==12}'
  write(join(cwd, original), source)
  write(join(cwd, candidate), source.replace('triple(n)', 'triple(n+0)'))
  const result = run(
    cwd,
    cli,
    'task',
    original,
    '--with',
    dependency,
    '--budget',
    '1024',
    '--max-bytes',
    '0',
    '--json',
  )
  assert.equal(result.status, 0, result.output)
  const data = JSON.parse(result.output)
  assert.equal(data.file, original)
  assert.equal(data.dependencies[0].name, dependency)
  const command = data.prompt.split('\n').find(line => line.startsWith('veyra review '))
  assert.equal(
    command,
    'veyra review original.vey candidate.vey --json --max-bytes 0 --budget 1024 --with shared-1.vey',
  )
  const paths = new Map([
    ['original.vey', original],
    ['candidate.vey', candidate],
    ['shared-1.vey', dependency],
  ])
  const args = command
    .split(' ')
    .slice(1)
    .map(name => paths.get(name) ?? name)
  const review = run(cwd, cli, ...args)
  assert.equal(review.status, 0, review.output)
  assert.equal(JSON.parse(review.output).ok, true)
})

test('review storage limits are validated before inclusion in command text', () => {
  const source = 'pub fn main()->int=4'
  for (const maxBytes of [-1, 0x7fff0001, NaN, Infinity, 1.5, '100', '16MiB', {}, []])
    assert.throws(() => task(source, { maxBytes }), RangeError)
  for (const maxBytes of [0, 1, 0x7fff0000])
    assert.equal(task(source, { maxBytes }).limits.maxBytes, maxBytes)
  assert.equal(task(source).limits.maxBytes, 64 * 1024 * 1024)
  assert.match(
    task('list jobs:int[] limit 4194305\n' + source, { maxBytes: cap }).diagnostic.message,
    /Collection exceeds the 16777216 byte limit/,
  )
})
