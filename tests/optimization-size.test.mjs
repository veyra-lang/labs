import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync as read, writeFileSync as write, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { compile, instantiate, load, readManifest } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'
import { compile as referenceWasm } from './reference/index.mjs'
import { compileC as referenceC } from './reference/native.mjs'
import { compilerInstance } from '../src/compiler-instance.mjs'

function standalone(input, options) {
  const { bytes } = compilerInstance().compile(input, { metadata: true, ...options })
  return { bytes, manifest: readManifest(new WebAssembly.Module(bytes)) }
}

const small = { optimize: 'size' }
const reference = { optimize: false, simd: false }
const cli = resolve('src/cli.mjs')
const native = !spawnSync('cc', ['--version']).error
const fixture = `
buffer values:int[513]
buffer frequency:int[32]
buffer sample:double[170]
buffer out:double[170]
field points[16] {x:real,y:real}
mask first[1024]
mask second[1024]
mask chosen[1024]
state best=0

pub fn main(seed:int=7)->int {
    for i in 0..513 { values[i]=(i*1037) ^ seed }
    var score=seed
    for i in 0..512 { score+=popcnt(values[i]+seed) }
    for i in 0..512 {
        let bucket=values[i]&31
        frequency[bucket]+=i
    }
    var j=0
    while j<511 {
        values[j]=values[j+1]+seed
        j+=1
    }
    var low=2147483647
    var which= -1
    for i in 3..512 {
        if values[i]<low { low=values[i] which=i }
    }
    best=which
    chosen=first&second
    each p in points { p.x=p.y*2.0+1.5 }
    for i in 0..169 { out[i]=sqr(sample[i]+0.5) }
    for column in 0..17 {
        var sum=0.25f64
        for k in 0..10 { sum+=sample[k]*sample[k*17+column] }
        out[column]=sum
    }
    return score ^ low ^ frequency[seed&31]
}
`

function files(t) {
  const root = mkdtempSync(join(tmpdir(), 'veyra-size-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const input = join(root, 'source.vey')
  write(input, fixture)
  const run = (...args) =>
    execFileSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' }).trim()
  return { input, root, run }
}
test('the scalar size profile preserves checks, signatures, source order and the full result', () => {
  const fast = compile(fixture),
    compact = compile(fixture, small)
  const decisions = artifact => new Set(artifact.manifest.optimizations.map(o => o.kind))
  for (const name of ['i32x4-reduction', 'i32x4-rows', 'vector-unroll', 'argmin']) {
    assert.ok(decisions(fast).has(name), name)
    assert.ok(!decisions(compact).has(name), name)
  }
  assert.ok(decisions(compact).has('proved-bounds'))
  assert.deepEqual(compact.bytes, compile(fixture, { simd: false }).bytes)
  const oldFast = referenceWasm(fixture),
    oldCompact = referenceWasm(fixture, small)
  for (const name of ['unroll-indexed', 'packed-popcnt']) {
    assert.ok(decisions(oldFast).has(name), name)
    assert.ok(!decisions(oldCompact).has(name), name)
  }
  for (const name of [
    'i32x4-map',
    'i32x4-reduction',
    'argmin',
    'f32x4',
    'f64x2-rows',
    'f64x2-columns',
  ]) {
    assert.ok(decisions(oldCompact).has(name), name)
  }
  assert.ok(compact.bytes.length < fast.bytes.length)
  assert.ok(
    compile(fixture, { ...small, metadata: false }).bytes.length <
      compile(fixture, { metadata: false }).bytes.length,
  )
  assert.deepEqual(compile(fixture, { optimize: true }).bytes, fast.bytes)
  assert.deepEqual(compact.manifest.functions, fast.manifest.functions)
  assert.deepEqual(compact.manifest.arrays, fast.manifest.arrays)
  assert.deepEqual(compact.manifest.globals, fast.manifest.globals)
  const a = compileC(fixture, { library: true }),
    b = compileC(fixture, { ...small, library: true })
  assert.equal(a.header, b.header)
  // The host chooses -Os for C. A scalar implementation can emit the
  // very same C at both levels and let the platform toolchain size it.
  assert.ok(b.code.length <= a.code.length)
  const old = options => referenceC(fixture, { library: true, ...options }).code.length
  assert.ok(old(small) < old({}))
  const direct = standalone(fixture, small)
  assert.ok(direct.bytes.length < standalone(fixture).bytes.length)
  const versions = [
    instantiate(fast),
    instantiate(compact),
    load(fixture, { ...small, simd: false }),
    load(fixture, reference),
    instantiate(direct),
    instantiate(standalone(fixture)),
    instantiate(oldFast),
    instantiate(oldCompact),
  ]
  let seed = 812
  const next = () => (seed = (Math.imul(seed, 69069) + 1) | 0)
  for (let turn = 0; turn < 100; turn++) {
    const current = turn < 5 ? [0, 1, -1, 2147483647, -2147483648][turn] : next()
    for (const key of ['sample', 'points.y', 'first', 'second']) {
      const first = versions[0].arrays[key]
      for (let j = 0; j < first.length; j++) first[j] = key === 'sample' ? next() / 65537 : next()
      for (const vm of versions.slice(1)) vm.arrays[key].set(first)
    }
    const result = versions.map(vm => vm.call('main', current))
    for (const [i, vm] of versions.entries()) {
      assert.equal(result[i], result[3])
      assert.equal(vm.exports.best.value, versions[3].exports.best.value)
      assert.deepEqual(
        new Uint8Array(vm.exports.memory.buffer),
        new Uint8Array(versions[3].exports.memory.buffer),
      )
    }
  }
  for (const invalid of ['small', 'false', 1, null])
    assert.throws(() => compile(fixture, { optimize: invalid }), /optimize/)
})

test('the compact profile preserves bounds failures, partial writes and execution budgets', () => {
  const source = `buffer a:int[63]
    pub fn run(stop:int) {
      for i in 0..64 { a[i]=i+1 if i==stop {return} }
    }`
  for (const options of [reference, {}, small]) {
    const vm = load(source, options)
    vm.call('run', 61)
    assert.equal(vm.arrays.a[62], 0)
    assert.throws(() => vm.call('run', 63), WebAssembly.RuntimeError)
    assert.equal(vm.arrays.a[62], 63)
    const metered = load(source, { ...options, fuel: 8 })
    assert.throws(() => metered.call('run', 63), WebAssembly.RuntimeError)
    assert.equal(metered.arrays.a[6], 7)
    assert.equal(metered.arrays.a[7], 0)
  }
})

test('CLI size aliases, test execution and stripping use the self-hosted compiler', t => {
  const { input, root, run } = files(t)
  const file = join(root, 'tiny.wasm')
  const expected = standalone(fixture, small)
  for (const flag of ['--size', '-Os']) {
    run('build', input, flag, '-o', file)
    assert.deepEqual(read(file), Buffer.from(expected.bytes))
  }
  assert.equal(Number(run('run', input, '--size')), instantiate(expected).call('main'))
  const meta = JSON.parse(run('inspect', input, '-Os', '--json'))
  assert.deepEqual(meta.optimizations, expected.manifest.optimizations)
  const check = JSON.parse(run('check', input, '--size', '--json'))
  assert.ok(check.ok)
  const direct = JSON.parse(run('build', input, '--fast', '-Os', '--strip', '--json', '-o', file))
  assert.equal(direct.compiler, 'veyrac')
  assert.equal(direct.fallback, undefined)
  assert.ok(direct.workspaceBytes > 0)
  assert.equal(readManifest(new WebAssembly.Module(read(file))), null)
  assert.deepEqual(
    read(file),
    Buffer.from(standalone(fixture, { ...small, metadata: false }).bytes),
  )
  assert.notEqual(spawnSync(process.execPath, [cli, 'inspect', file, '--size']).status, 0)
  write(input, fixture + 'test "valid index" { main() assert best>=3 && best<512 }')
  const tested = JSON.parse(run('test', input, '--both', '--size', '--json'))
  assert.equal(tested.records[0].mode, 'both')
  assert.equal(tested.ok, true)
})

test('watch mode keeps the size choice through a saved edit', async t => {
  const { input, root } = files(t)
  const output = join(root, 'out.wasm')
  const child = spawn(
    process.execPath,
    [cli, 'build', input, '--watch', '--size', '--json', '-o', output],
    { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] },
  )
  const lines = createInterface({ input: child.stdout })
  const next = async () =>
    JSON.parse((await once(lines, 'line', { signal: AbortSignal.timeout(12000) }))[0])
  try {
    assert.equal((await next()).compiler, 'veyrac')
    assert.deepEqual(read(output), Buffer.from(standalone(fixture, small).bytes))
    const edited = fixture.replace('1037', '1039')
    write(input, edited)
    const revision = await next()
    assert.equal(revision.revision, 2)
    assert.equal(revision.compiler, 'veyrac')
    assert.deepEqual(read(output), Buffer.from(standalone(edited, small).bytes))
  } finally {
    lines.close()
    if (child.exitCode === null && child.signalCode === null) {
      const ended = once(child, 'exit')
      child.kill('SIGTERM')
      await ended
    }
  }
})

test('size reaches C output, a native executable and the library API', { skip: !native }, t => {
  const { input, root, run } = files(t)
  const app = join(root, 'small')
  const result = load(fixture, reference).call('main')
  run('build', input, '--c', '--size', '-o', 'small.c')
  assert.equal(read(app + '.c', 'utf8'), compileC(fixture, small).code)
  run('build', input, '--native', '-Os', '-o', app)
  assert.equal(Number(execFileSync(app)), result)
  run('build', input, '--lib', '--size', '-o', 'small.a')
  write(
    join(root, 'use.c'),
    `#include "small.h"
int main(void){
  vy_state *s=vy_new();
  int32_t n=0;
  if(!s||vy_call_main(s,7,&n)||n!=${result})return 1;
  vy_free(s);
  return 0;
}`,
  )
  execFileSync('cc', ['use.c', 'small.a', '-lm', '-o', 'use'], { cwd: root })
  execFileSync(join(root, 'use'))
})
