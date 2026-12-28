// Conformance across the direct Wasm compiler and its standalone CLI.
// Only the test harness uses Node. The CLI runs with no JS tools on PATH.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, symlinkSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { cases } from '../bench/prompts/cases.mjs'
import { lessons } from '../bench/prompts/starter-cases.mjs'
import { focus, patchFunction } from '@veyra-lang/veyra/context'

const native = resolve(process.argv[2] ?? 'build/veyra')
const dir = mkdtempSync(join(tmpdir(), 'veyra-edits-'))
const read = file => readFileSync(file, 'utf8')
function run(args, success = true) {
  const { status, stdout, stderr, error } = spawnSync(native, args, {
    cwd: dir,
    env: { PATH: '/usr/bin:/bin' },
    encoding: 'utf8',
    timeout: 85000,
    maxBuffer: 2 << 20,
  })
  if (error) throw error
  assert.equal(status, success ? 0 : 1, JSON.stringify({ args, stdout, stderr }).slice(0, 1200))
  return stdout
}
const json = (args, success) => JSON.parse(run([...args, '--json'], success))
async function sample(item) {
  const source = read(item.file)
  const file = basename(item.file)
  writeFileSync(join(dir, file), source)
  const dependencies = [],
    flags = []
  for (const dep of item.with ?? []) {
    const name = basename(dep)
    const text = read(dep)
    dependencies.push({ name, source: text })
    flags.push('--with', name)
    writeFileSync(join(dir, name), text)
  }
  const limits = {}
  if (item.id === 'rain') {
    flags.push('--budget', '10000000')
    limits.budget = 10000000
  }
  if (item.id === 'blast') {
    flags.push('--max-bytes', '67108864')
    limits.maxBytes = 67108864
  }
  const opts = { ...item, ...limits, file, dependencies }
  const direct = await focus(source, opts)
  assert.equal(direct.ok, true, JSON.stringify(direct).slice(0, 200))
  const found = json(['focus', file, item.target, '--goal', item.goal, ...flags])
  assert.deepEqual(found, direct)
  const expected = await patchFunction(source, { ...opts, revision: found.revision })
  assert.equal(expected.ok, true, JSON.stringify(expected).slice(0, 260))
  const dest = item.id + '-checked.vey'
  writeFileSync(join(dir, 'body.txt'), item.replacement + '\n')
  writeFileSync(join(dir, 'checks.vey'), item.tests)
  const result = json([
    'patch',
    file,
    item.target,
    ...flags,
    '--base',
    found.revision,
    '--replacement',
    'body.txt',
    ...(item.find ? ['--find', item.find] : []),
    '--tests',
    'checks.vey',
    '-o',
    dest,
  ])
  assert.equal(read(join(dir, file)), source)
  assert.equal(read(join(dir, dest)), expected.source)
  for (const key of ['original', 'added', 'distinguished', 'unresolved', 'publicInterface'])
    assert.equal(result.checks[key], expected.checks[key], item.id + ' ' + key)
  assert.equal(result.changed, true)
  assert.equal(result.checks.distinguished, 1)
  console.log(item.id, found.kind, result.checks.original, 'preserved · 1 distinguished')
}

async function rejects() {
  const sample = 'pub fn take(x: int)->int=x+1\ntest "first" {assert take(0)==1}\n'
  writeFileSync(join(dir, 'sample.vey'), sample)
  const focused = json(['focus', 'sample.vey', 'take'])
  assert.equal(focused.kind, 'tested')
  assert.equal(
    run(['focus', 'sample.vey', 'take', '--module']).trim(),
    focused.prompt.slice(focused.prompt.indexOf('pub fn take')).trim(),
  )
  const ranking = json(['focus', 'sample.vey', '--goal', 'take'])
  assert.equal(ranking.functions[0].target, 'take')
  const base = [
    'patch',
    'sample.vey',
    'take',
    '--base',
    focused.revision,
    '--replacement',
    'answer.txt',
  ]
  const fail = (body, code, args = []) => {
    writeFileSync(join(dir, 'answer.txt'), body)
    const result = json([...base, ...args, '-o', 'bad.vey'], false)
    assert.equal(result.diagnostic?.code, code, JSON.stringify(result))
    assert.equal(existsSync(join(dir, 'bad.vey')), false)
  }
  fail('= x+2', 'V3003')
  fail('= take(x)', 'V3004', ['--budget', '10'])
  fail('= x + 1\npub fn injected()->int=7', 'A1004')
  fail('pub fn take(y:int)->int=y+1', 'A1005')
  fail('= x', 'A1009', ['--find', 'absent'])
  writeFileSync(join(dir, 'unexpected.vey'), 'const replacement=1')
  fail('=x+1', 'A1007', ['--tests', 'unexpected.vey'])
  writeFileSync(join(dir, 'sample.vey'), sample + '// changed\n')
  fail('=x+1', 'A1006')
  writeFileSync(join(dir, 'sample.vey'), sample)
  writeFileSync(join(dir, 'answer.txt'), '=x+1')
  assert.equal(json([...base, '-o', 'sample.vey'], false).diagnostic.code, 'A1011')
  assert.equal(read(join(dir, 'sample.vey')), sample)
  symlinkSync('sample.vey', join(dir, 'link.vey'))
  assert.equal(json(['focus', 'link.vey'], false).diagnostic.code, 'A1001')
  const checkOnly = json(base)
  assert.equal(checkOnly.changed, false)
  assert.equal(Object.hasOwn(checkOnly, 'output'), false)
  assert.equal(read(join(dir, 'sample.vey')), sample)
  console.log(
    'stale input, limits, extra declarations, signatures, test failures and no-clobber checks passed',
  )
}
try {
  const subset = process.argv.includes('--short')
    ? cases.filter(c => ['bridge', 'service'].includes(c.id))
    : process.argv.includes('--lessons')
      ? lessons
      : [...cases, ...lessons]
  for (const item of subset) await sample(item)
  await rejects()
} finally {
  rmSync(dir, { recursive: true, force: true })
}
