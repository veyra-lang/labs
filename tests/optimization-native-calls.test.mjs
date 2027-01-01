import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recursiveFunctions } from './reference/native-calls.mjs'
import { compileC } from '../src/native.mjs'
import { budget, calls, host } from '../bench/compile/call-cases.mjs'

const available = spawnSync('cc', ['--version']).status === 0
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-calls-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return (code, flag = '-O3') => {
    const src = join(dir, 'a.c'),
      bin = join(dir, 'check')
    writeFileSync(src, code)
    execFileSync(
      'cc',
      ['-std=c11', flag, '-ffp-contract=off', '-fno-math-errno', src, '-lm', '-o', bin],
      { timeout: 30000 },
    )
    return bin
  }
}
test('the reference call graph identifies direct and indirect recursion', () => {
  const graph = new Map()
  const expected = []
  for (let i = 0; i < 20000; i++) {
    const to = i < 19999 ? [i + 1] : []
    if (i % 307 === 3) {
      to.push(i)
      expected.push(i)
    }
    if (i % 307 === 22) {
      to.push(i - 2)
      expected.push(i - 2, i - 1, i)
    }
    graph.set(i, { calls: new Set(to) })
  }
  assert.deepEqual(recursiveFunctions(graph), new Set(expected))
  let seed = 127
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
  for (let run = 0; run < 120; run++) {
    const n = 1 + (random() % 25)
    const bodies = new Map()
    for (let i = 0; i < n; i++) {
      const next = new Set()
      for (let j = 0; j < n; j++) if (random() % 11 === 0) next.add(j)
      bodies.set(i, { calls: next })
    }
    const cyclic = new Set()
    for (const [i, body] of bodies) {
      const reached = new Set(body.calls)
      for (const k of reached) for (const edge of bodies.get(k).calls) reached.add(edge)
      if (reached.has(i)) cyclic.add(i)
    }
    assert.deepEqual(recursiveFunctions(bodies), cyclic)
    // Generate the same graph as ordinary Veyra and inspect the actual
    // recursive entry points of the self-hosted C implementation.
    const source = Array.from(
      bodies,
      ([i, { calls }]) =>
        'fn f' +
        i +
        '(x:int)->int {' +
        Array.from(calls, (j, k) => 'if x==' + k + '{return f' + j + '(x-1)}').join(' ') +
        ' return x }',
    ).join('\n')
    const { code } = compileC(source, { library: true, budget })
    const guarded = new Set(Array.from(code.matchAll(/VY_R static I b(\d+)\(/g), m => Number(m[1])))
    assert.deepEqual(guarded, cyclic)
  }
})
test('budgeted fast calls omit only a redundant public recovery point', () => {
  const opt = { library: true, budget }
  const { manifest, code, header } = compileC(calls, opt)
  const fast = manifest.optimizations.filter(o => o.kind === 'native-scalar-entry').map(o => o.fn)
  assert.deepEqual(fast, ['cost', 'change', 'cheap'])
  for (const f of manifest.functions) {
    const wrapper = code
      .split('int vy_call_' + f.name + '(')
      .at(-1)
      .split('return 0;}')[0]
    assert.equal(wrapper.includes('setjmp('), !fast.includes(f.name), f.name)
    assert.match(wrapper, /vy_fuel=3000000;/)
  }
  assert.match(header, /9 recursive call limit/)
  assert.doesNotMatch(compileC(calls, { library: true }).code, /VY_R static/)
  assert.doesNotMatch(
    compileC('pub fn top(n:int)->int=helper(n) fn helper(n:int)->int=n', opt).code,
    /VY_R static/,
  )
  const strict = compileC(calls, { ...opt, optimize: false })
  assert.match(strict.code, /VY_R static/)
  assert(!strict.manifest.optimizations.some(o => o.kind === 'native-scalar-entry'))
  const cases = [
    'buffer b:int[1] pub fn a(i:int)->int=b[i]',
    'pub fn a(i:int)->int= i>0?1:1/i',
    'pub fn a(i:int)->bool= i<0 && i%(i+1)==0',
    'pub fn a(i:int)->int{ assert i!=0 return i }',
    'pub fn a(i:int)->int{ while i==3 { return 7 } return i }',
    'pub fn a(i:int)->int=other(i) fn other(i:int)->int=i',
    'list q:int[2] pub fn a(i:int){q.push(i)}',
    'text key[12] pub fn a(){key.set("text")}',
    'rng random=34 pub fn a(n:int)->int=random.roll(n)',
  ]
  for (const source of cases) {
    const r = compileC(source, opt)
    assert(
      !r.manifest.optimizations.some(o => o.kind === 'native-scalar-entry' && o.fn === 'a'),
      source,
    )
    assert.match(r.code, /#define vy_setjmp _setjmp\n#define vy_longjmp _longjmp/, source)
    assert.match(r.code, /#define vy_setjmp setjmp\n#define vy_longjmp longjmp/, source)
    assert.match(r.code.split('int vy_call_a(').at(-1), /if\(vy_setjmp\(ctx->jump\)\)/, source)
  }
})
test(
  'charge every call, release on early return and recover after errors in direct and mutual recursion',
  { skip: !available },
  t => {
    const build = temporary(t)
    for (const [optimize, flag] of [
      [false, '-O0'],
      [true, '-O3'],
      ['size', '-Os'],
    ]) {
      for (const amount of [1, budget]) {
        const c = compileC(calls, { library: true, budget: amount, optimize })
        const path = build(c.code + host(amount), flag)
        const result = execFileSync(path, [], { encoding: 'utf8', timeout: 10000 })
        assert.match(result, /^\d+ native call checks passed/)
      }
    }
  },
)
test(
  'the executable reports a located V3008 and gives prior fuel exhaustion precedence',
  { skip: !available },
  t => {
    const build = temporary(t)
    const text = 'pub fn main(n:int)->int { if n<=0 { return 0 } return main(n-1)+1 }'
    for (const amount of [256, 257]) {
      const path = build(compileC(text, { budget: amount }).code)
      assert.equal(execFileSync(path, ['255'], { encoding: 'utf8' }).trim(), '255')
      const result = spawnSync(path, ['256'], { encoding: 'utf8', timeout: 5000 })
      assert.equal(result.status, 1)
      assert.equal(result.stdout, '')
      assert.match(
        result.stderr,
        amount === 256 ? /Veyra trap 3/ : /V3008 at line 1, column 8: recursive call limit reached/,
      )
    }
  },
)
