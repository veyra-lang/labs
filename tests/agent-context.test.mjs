import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { focus, patchFunction } from '@veyra-lang/veyra/context'
import { load } from '@veyra-lang/veyra'
import { inspect } from '../packages/mcp/index.mjs'

const source =
  'const BASE = 4\nstate score = 0\npub fn award(n: int = 0) {\n    score += n + BASE\n}\ntest "score one" { award(1) assert score == 5 }\n'
const target = 'award'
const goal = 'Limit each award to 20 but keep small values.'
const replacement = '{ score += min(n + BASE, 20) }'
const tests = 'test "large award" { award(25) assert score == 20 }'
const oracle = (program, extra) => focus(program, { goal, target, ...extra })

test('compile and run the shortest connected case without unrelated globals, tests or file paths', async () => {
  const irrelevant = 'const junk = 5000\ntest "other" {assert junk == 5000}\n'
  const result = await oracle(irrelevant + source, {
    file: '/private/user/input.vey',
    module: true,
  })
  assert.ok(result.ok)
  assert.equal(result.kind, 'tested')
  assert.equal(result.file, 'input.vey')
  assert.equal(result.declarations, 4)
  assert.equal(result.total, 6)
  assert.equal(result.hops, 1)
  assert.equal(result.witness, 'score one')
  assert.doesNotMatch(JSON.stringify(result), /junk|other|private|user/)
  const vm = load(result.module)
  vm.call(target, 8)
  assert.equal(vm.exports.score.value, 12)
  assert.match(result.revision, /^[0-9a-f]{64}$/)
})

test('resolve local shadowing, named arguments, field names, defaults and declarations spread across files', async () => {
  const deps = [
    {
      name: 'a.vey',
      source:
        'const SIZE = 4\nconst CNT=SIZE\nstate value = 999\nstate y = 123\nstate unrelated = 12\nfield ball[CNT]{y:int}\nfn bump(n:int=1)->int=n+1',
    },
  ]
  const text =
    'pub fn award(value:int=SIZE)->int { let n=value ball[0].y=bump(n:n) return ball[0].y }\ntest "right" { assert award()==5 }'
  const result = await oracle(text, { dependencies: deps, module: true })
  assert.equal(result.kind, 'tested', JSON.stringify(result))
  assert.match(result.module, /const CNT/)
  assert.match(result.module, /fn bump/)
  assert.doesNotMatch(result.module, /999|123|unrelated/)
  assert.equal(load(result.module).call('award'), 5)
  const blocked = await focus(text, { target: 'bump', dependencies: deps })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.phase, 'target')
  assert.ok(blocked.functions.every(x => x.target !== 'bump'))
})

test('recursive helpers keep the nearest caller and cannot overflow the budget', async () => {
  const text =
    'fn even(n:int)->bool {if n==0 {return true} return odd(n-1)}\nfn odd(n:int)->bool {if n==0 {return false} return even(n-1)}\npub fn parity(n:int)->bool=even(n)\ntest "direct" {assert even(4)}\ntest "far" {assert parity(8)}'
  const found = await focus(text, { target: 'odd', module: true })
  assert.equal(found.kind, 'tested', JSON.stringify(found))
  assert.equal(found.hops, 2)
  assert.equal(found.witness, 'direct')
  assert.doesNotMatch(found.module, /parity|far/)
  const small = await focus(text, { target: 'odd', maxChars: 256 })
  assert.equal(small.ok, false)
  assert.equal(small.diagnostic.code, 'A1003')
})

test('a large transitive witness can be requested as a full module, or shown in a short explicit excerpt', async () => {
  const text = read('examples/pilot.vey', 'utf8')
  const brief = await focus(text, {
    target: 'pilotButton',
    goal: 'Improve steering.',
    maxChars: 1600,
  })
  assert.equal(brief.kind, 'contract')
  assert.ok(brief.prompt.length <= 1600)
  assert.match(brief.prompt, /const GATES = 6/)
  assert.match(brief.prompt, /net Pilot/)
  assert.match(brief.prompt, /testTick · .*pilotButton/)
  assert.doesNotMatch(brief.prompt, /pub fn duel/)
  const module = await focus(text, {
    target: 'pilotButton',
    goal: 'Improve steering.',
    maxChars: 25000,
    module: true,
  })
  assert.equal(module.kind, 'tested')
  assert.equal(brief.revision, module.revision)
  assert.match(module.module, /pub fn main/)
  assert.ok(module.module.length < text.length)
})

test('lexical search ranks a matching name ahead of repeated occurrences, including mixed case', async () => {
  const text =
    'pub fn helper()->int {let award=1 return award+award+award}\nfn awardBonus()->int=3\npub fn other()->int=4'
  const found = await focus(text, { goal: 'Adjust the award bonus.' })
  assert.equal(found.kind, 'search')
  assert.equal(found.functions[0].target, 'awardBonus')
  assert.equal(found.functions[0].line, 2)
  assert.equal((await focus(text, { target: 'unknown' })).diagnostic.code, 'A1002')
})

test('body substitution preserves raw surrounding bytes, private signatures, Unicode and CRLF', async () => {
  const text =
    '# α source\r\nfn δοπρ(n:int=2) -> int = n+1; /*αβγδ*/\r\npub fn main()->int=δοπρ()\r\n'
  const f = await focus(text, { target: 'δοπρ' })
  assert.equal(f.kind, 'compiled')
  const receipt = { target: 'δοπρ', revision: f.revision }
  const changed = await patchFunction(text, {
    ...receipt,
    replacement: 'fn δοπρ( n : int = 2 )->int {\n return n+2\n}',
  })
  assert.equal(changed.ok, true, JSON.stringify(changed))
  assert.equal(changed.source, text.replace('= n+1', '{\r\n return n+2\r\n}'))
  assert.equal(changed.checks.original, 0)
  assert.match(changed.notice, /No original tests/)
  assert.equal(load(changed.source).call('main'), 4)
  for (const bad of [
    'pub fn δοπρ(n:int=2)->int=4',
    'fn δοπρ(x:int=2)->int=4',
    'fn δοπρ(n:int=3)->int=4',
    'fn δοπρ(n:int=2)->real=4.0',
  ]) {
    const attempt = await patchFunction(text, { ...receipt, replacement: bad })
    assert.equal(attempt.ok, false)
    assert.equal(attempt.diagnostic.code, 'A1005')
    assert.ok(!Object.hasOwn(attempt, 'source'))
  }
})

test('a target cannot inject declarations, replace the original tests or hide another edit in a comment', async () => {
  const f = await oracle(source)
  for (const code of [
    replacement + '\nstate changed = 0',
    replacement + ' test "other"{assert true}',
    replacement + ' /*',
    '{} //',
    '{}; pub fn extra() {}',
    'pub fn score() {}',
  ]) {
    const r = await patchFunction(source, { target, revision: f.revision, replacement: code })
    assert.equal(r.ok, false, code)
    assert.ok(!Object.hasOwn(r, 'source'))
  }
  for (const extra of ['state second=0', tests + ' fn bonus(){}', '// test "fake" {assert true}']) {
    const r = await patchFunction(source, {
      target,
      revision: f.revision,
      replacement,
      tests: extra,
    })
    assert.equal(r.ok, false)
    assert.equal(r.phase, 'new tests')
  }
})

test('receipts pin function, input text, ordered dependencies and unseen changes', async () => {
  const deps = [
    { name: 'a.vey', source: 'const N = 2' },
    { name: 'b.vey', source: 'const M = 3' },
  ]
  const base = await oracle(source, { dependencies: deps })
  const opts = { target, revision: base.revision, replacement, dependencies: deps }
  for (const [text, change] of [
    [source + '\n', {}],
    [source, { target: 'sum' }],
    [source, { dependencies: [deps[1], deps[0]] }],
    [source, { dependencies: deps.slice(1) }],
    [source, { dependencies: [...deps, { name: 'c.vey', source: 'const O=6' }] }],
    [source, { file: 'renamed.vey' }],
  ]) {
    const r = await patchFunction(text, { ...opts, ...change })
    assert.equal(r.ok, false)
    assert.equal(r.diagnostic.code, 'A1006')
  }
  const current = await patchFunction(source, opts)
  assert.equal(current.ok, true)
})

test('distinguish a real regression from an invariant, a trap and a failing original test', async () => {
  const { revision } = await oracle(source)
  const ok = await patchFunction(source, {
    target,
    revision,
    replacement,
    tests: tests + '\ntest "still positive" { award(5) assert score>0 }',
  })
  assert.equal(ok.ok, true)
  assert.equal(ok.checks.original, 1)
  assert.equal(ok.checks.distinguished, 1)
  assert.equal(ok.checks.added, 2)
  assert.equal(ok.checks.example.actual, 29)
  assert.equal(ok.checks.example.expected, 20)
  assert.equal(
    ok.source,
    source.replace('{\n    score += n + BASE\n}', replacement) +
      '\n\n' +
      tests +
      '\ntest "still positive" { award(5) assert score>0 }\n',
  )
  const no = await patchFunction(source, {
    target,
    revision,
    replacement: '{score=45}',
    tests: 'test "updated" {award(1) assert score==45}',
  })
  assert.equal(no.ok, false)
  assert.equal(no.phase, 'original tests')
  assert.equal(no.test, 'score one')
  assert.equal(no.diagnostic.actual, 45)
  assert.equal(no.diagnostic.expected, 5)
  const addition = await patchFunction(source, {
    target,
    revision,
    replacement,
    tests: 'test "wrong" { award(25) assert score == 90 }',
  })
  assert.equal(addition.ok, false)
  assert.equal(addition.phase, 'candidate tests')
  const previous = 'pub fn f(x:int)->int=1/x'
  const old = await focus(previous, { target: 'f' })
  const repaired = await patchFunction(previous, {
    target: 'f',
    revision: old.revision,
    replacement: '= x==0 ? 0 : 1/x',
    tests: 'test "zero" { assert f(0)==0 }',
  })
  assert.equal(repaired.ok, true)
  assert.equal(repaired.checks.distinguished, 0)
  assert.equal(repaired.checks.unresolved, 1)
})

test('CLI searches, checks without writing, saves exclusively, and refuses stale receipts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-focus-'))
  const cli = resolve('src/cli.mjs')
  const call = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8', timeout: 12000 })
  try {
    write(join(dir, 'game.vey'), source)
    write(join(dir, 'reward.vey'), replacement)
    write(join(dir, 'bonus.vey'), tests)
    write(join(dir, 'shared.vey'), 'const ACTIVE = 0')
    const listing = call('focus', 'game.vey', '--goal', goal, '--json')
    assert.equal(JSON.parse(listing.stdout).functions[0].target, target)
    const original = call(
      'focus',
      'game.vey',
      target,
      '--goal',
      goal,
      '--with',
      'shared.vey',
      '--json',
    )
    assert.equal(original.status, 0, original.stderr)
    const { revision } = JSON.parse(original.stdout)
    const params = [
      'patch',
      'game.vey',
      target,
      '--with',
      'shared.vey',
      '--base',
      revision,
      '--replacement',
      'reward.vey',
      '--tests',
      'bonus.vey',
    ]
    assert.match(call(...params).stdout, /No files changed/)
    assert.notEqual(call(...params, '-o', 'game.vey').status, 0)
    assert.equal(read(join(dir, 'game.vey'), 'utf8'), source)
    const out = call(...params, '-o', 'ready.vey', '--json')
    assert.equal(out.status, 0, out.stderr)
    assert.equal(JSON.parse(out.stdout).checks.distinguished, 1)
    assert.ok(!out.stdout.includes(replacement))
    assert.equal(call('test', 'ready.vey', '--both').status, 0)
    assert.notEqual(call(...params, '-o', 'ready.vey').status, 0)
    write(join(dir, 'shared.vey'), 'const ACTIVE = 1')
    const stale = call(...params, '--json')
    assert.equal(stale.status, 1)
    assert.equal(JSON.parse(stale.stderr).phase, 'revision')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('MCP returns no second copy of the project and accepts only closed input fields', async () => {
  const project = { source, file: 'game.vey' }
  const answer = await inspect('veyra_focus', { target, goal }, { project })
  assert.ok(answer.ok)
  const patch = await inspect(
    'veyra_patch',
    { target, revision: answer.revision, replacement, tests },
    { project },
  )
  assert.ok(patch.ok)
  assert.equal(patch.checks.distinguished, 1)
  assert.equal(patch.written, false)
  assert.equal(Object.hasOwn(patch, 'source'), false)
  await assert.rejects(
    inspect('veyra_focus', { target, path: 'game.vey' }),
    /Unknown tool argument/,
  )
  await assert.rejects(inspect('veyra_focus', { target, id: 'game', source }), /Choose an example/)
  await assert.rejects(
    inspect('veyra_patch', { target, revision: 'not-a-revision', replacement }),
    /limits/,
  )
  const missing = await inspect('veyra_focus', { target })
  assert.equal(missing.ok, false)
  const sample = await inspect('veyra_focus', { id: 'game', goal: 'change reset' })
  assert.ok(sample.functions.some(f => f.target === 'reset'))
})

test('the running stdio process sees a changed local dependency without accepting a path from the client', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-attached-'))
  const cli = resolve('packages/mcp/cli.mjs')
  write(join(dir, 'game.vey'), source)
  write(join(dir, 'policy.vey'), 'const UNUSED = 7')
  const child = spawn(
    process.execPath,
    [cli, '--stdio', '--source', 'game.vey', '--with', 'policy.vey'],
    { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], env: {} },
  )
  const lines = createInterface({ input: child.stdout })
  let seq = 0
  const call = async (name, args) => {
    const response = once(lines, 'line', { signal: AbortSignal.timeout(6000) })
    const params = {
      name,
      arguments: args,
      _meta: {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientCapabilities': {},
      },
    }
    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params }) + '\n',
    )
    const [line] = await response
    assert.ok(!line.includes(dir))
    return JSON.parse(line).result.structuredContent
  }
  try {
    const first = await call('veyra_focus', { target, goal })
    assert.ok(first.ok)
    assert.ok(!first.prompt.includes('UNUSED'))
    const pass = await call('veyra_patch', { target, revision: first.revision, replacement, tests })
    assert.equal(pass.ok, true)
    assert.equal(pass.written, false)
    assert.equal(read(join(dir, 'game.vey'), 'utf8'), source)
    write(join(dir, 'policy.vey'), 'const UNUSED = 8')
    const stale = await call('veyra_patch', {
      target,
      revision: first.revision,
      replacement,
      tests,
    })
    assert.equal(stale.ok, false)
    assert.equal(stale.phase, 'revision')
    const path = await call('veyra_focus', { target, path: 'another.vey' })
    assert.equal(path.ok, false)
    if (process.platform !== 'win32') {
      rmSync(join(dir, 'policy.vey'))
      symlinkSync('game.vey', join(dir, 'policy.vey'))
      const refused = await call('veyra_focus', { target })
      assert.equal(refused.ok, false)
    }
  } finally {
    child.stdin.end()
    lines.close()
    child.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an exact span must be unique and both ends must be complete tokens, even across comments', async () => {
  const text = 'pub fn adjusted(n:int)->int = max(11,n+1)+1\n'
  const target = 'adjusted'
  const { revision } = await focus(text, { target })
  const edit = (find, replacement) => patchFunction(text, { target, revision, find, replacement })
  for (const span of ['1', '1,', '+1', 'adjusted', 'n:int', 'x(11']) {
    const denied = await edit(span, '2')
    assert.equal(denied.ok, false, span)
  }
  const fixed = await edit('n+1', 'n+3')
  assert.equal(fixed.source, text.replace('n+1', 'n+3'))
  const erased = await edit('n+', '')
  assert.equal(erased.source, text.replace('n+', ''))
  const tricky = 'pub fn repeated()->int=1111'
  const options = await focus(tricky, { target: 'repeated' })
  assert.equal(
    (await patchFunction(tricky, { ...options, find: '111', replacement: '2' })).diagnostic.code,
    'A1009',
  )
})

test('the direct compiler is reusable after a malformed edit, a search and a debug failure', async () => {
  const { createCompiler } = await import('@veyra-lang/veyra/compiler')
  const compiler = createCompiler(read('compiler/veyrac.wasm'))
  const compiled = () => compiler.compile(source, { metadata: false }).bytes
  const before = compiled()
  const context = await oracle(source, { compiler })
  const revision = context.revision
  const args = { target, revision, compiler }
  assert.equal(
    (await patchFunction(source, { ...args, replacement: '{score=0}' })).diagnostic.code,
    'V3003',
  )
  assert.equal((await patchFunction(source, { ...args, replacement: '{score=' })).ok, false)
  assert.equal((await focus(source, { compiler, goal: 'award' })).functions[0].target, target)
  assert.equal(
    (await patchFunction(source, { ...args, replacement, tests })).checks.distinguished,
    1,
  )
  assert.deepEqual(compiled(), before)
  const timed = await patchFunction(source, {
    ...args,
    replacement: '{repeat 60 {score+=1}}',
    budget: 10,
  })
  assert.equal(timed.diagnostic.code, 'V3004')
  assert.match(timed.diagnostic.hint, /10000000/)
  assert.equal((await oracle(source, { budget: 10000001 })).diagnostic.code, 'A1001')
  assert.equal((await oracle(source, { maxBytes: 67108865 })).diagnostic.code, 'A1001')
  const tiny = await oracle(source, { goal: 'Ω'.repeat(100), maxChars: 256 })
  assert.equal(tiny.diagnostic.code, 'A1003')
})

test('one project can be checked without installing the previous front end, parser or emitter', () => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-direct-'))
  try {
    for (const name of [
      'package.json',
      'compiler/browser.mjs',
      'compiler/veyrac.wasm',
      'src/agent-worker.mjs',
      'src/agent-context.mjs',
      'src/agent-cli.mjs',
      'src/local-sources.mjs',
      'src/agent-execution.mjs',
      'src/arguments.mjs',
      'src/binary.mjs',
      'src/cli.mjs',
    ]) {
      mkdirSync(dirname(join(dir, name)), { recursive: true })
      write(join(dir, name), read(name))
    }
    write(join(dir, 'game.vey'), source)
    write(join(dir, 'award.txt'), replacement)
    write(join(dir, 'checks.vey'), tests)
    const invoke = (...args) => {
      const call = spawnSync(process.execPath, ['src/cli.mjs', ...args, '--json'], {
        cwd: dir,
        env: {},
        encoding: 'utf8',
        timeout: 15000,
      })
      assert.equal(call.status, 0, call.stderr)
      return JSON.parse(call.stdout)
    }
    const f = invoke('focus', 'game.vey', target, '--goal', goal)
    const report = invoke(
      'patch',
      'game.vey',
      target,
      '--base',
      f.revision,
      '--replacement',
      'award.txt',
      '--tests',
      'checks.vey',
    )
    assert.equal(report.checks.distinguished, 1)
    assert.equal(read(join(dir, 'game.vey'), 'utf8'), source)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
