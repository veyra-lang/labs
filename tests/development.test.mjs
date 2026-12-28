import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdtempSync,
  rmSync,
  renameSync,
  symlinkSync,
} from 'node:fs'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { instantiate } from '../src/index.mjs'

const cli = resolve('src/cli.mjs')
const program = n => 'pub fn main(v:int=6)->int=v*' + n + '\n'
function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'veyra-watch-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'calc.vey')
  const out = join(root, 'calc.wasm')
  write(file, program(7))
  const build = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [cli, 'build', file, '--json', '--fast', ...args], {
        cwd: root,
        encoding: 'utf8',
      }),
    )
  return { root, file, out, build }
}
test('development builds use the compiler written in Veyra and preserve metadata and limits', t => {
  const { root, file, out, build } = project(t)
  const fast = build()
  assert.equal(fast.compiler, 'veyrac')
  assert.ok(fast.workspaceBytes > 0)
  assert.equal(instantiate(read(out)).call('main'), 42)
  assert.equal(build('--strip').compiler, 'veyrac')
  const stripped = new WebAssembly.Module(read(out))
  assert.equal(WebAssembly.Module.customSections(stripped, 'veyra').length, 0)
  assert.equal(new WebAssembly.Instance(stripped).exports.main(9), 63)
  write(file, 'buffer a: int[1024] ' + program(4))
  const fail = spawnSync(
    process.execPath,
    [cli, 'build', file, '--json', '--fast', '--max-bytes', '3KiB'],
    { cwd: root, encoding: 'utf8' },
  )
  assert.notEqual(fail.status, 0)
  assert.match(JSON.parse(fail.stderr).error, /storage|byte/i)
  assert.equal(build('--budget', '10').compiler, 'veyrac')
  assert.equal(instantiate(read(out)).call('main'), 24)
  assert.equal(build('--c', '-o', 'calc.c').compiler, 'veyrac')
  assert.match(read(join(root, 'calc.c'), 'utf8'), /int main/)
  assert.equal(build('--native', '-o', 'local').compiler, 'veyrac')
  assert.equal(String(execFileSync(join(root, 'local'), ['8'])).trim(), '32')
})
test('watch keeps a good build through a failed edit and notices external output changes', async t => {
  const { root, file, out } = project(t)
  const child = spawn(process.execPath, [cli, 'build', file, '--json', '--watch'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const rl = createInterface({ input: child.stdout })
  const next = async () =>
    JSON.parse((await once(rl, 'line', { signal: AbortSignal.timeout(6000) }))[0])
  try {
    const first = await next()
    assert.equal(first.revision, 1)
    const good = read(out)
    assert.equal(instantiate(good).call('main'), 42)
    write(file, 'pub fn main()->int = missing')
    const bad = await next()
    assert.equal(bad.ok, false)
    assert.equal(bad.line, 1)
    assert.deepEqual(read(out), good)
    const replace = join(root, 'new.vey')
    write(replace, program(9))
    renameSync(replace, file)
    const nextBuild = await next()
    assert.equal(nextBuild.revision, 2)
    assert.equal(nextBuild.compiler, 'veyrac')
    assert.equal(instantiate(read(out)).call('main'), 54)
    write(out, 'edited elsewhere')
    write(file, program(2))
    assert.match((await next()).error, /changed outside/)
    assert.equal(read(out, 'utf8'), 'edited elsewhere')
  } finally {
    rl.close()
    const stop = once(child, 'exit', { signal: AbortSignal.timeout(4000) })
    child.kill('SIGTERM')
    await stop
  }
})
test('development output cannot overwrite an input, alias or linked file', t => {
  const { root, file, build } = project(t)
  const alias = join(root, 'alias.wasm')
  symlinkSync(file, alias)
  for (const target of [file, alias]) {
    assert.throws(() =>
      execFileSync(process.execPath, [cli, 'build', file, '--fast', '--native', '-o', target], {
        cwd: root,
        stdio: 'pipe',
      }),
    )
    assert.equal(read(file, 'utf8'), program(7))
  }
  const prelude = join(root, 'helper.vey')
  write(prelude, 'fn cost(x:int)->int=x*2\n')
  write(file, 'pub fn main()->int=cost(21)')
  const multi = build('--with', prelude)
  assert.equal(multi.compiler, 'veyrac')
  assert.equal(multi.fallback, undefined)
  assert.equal(instantiate(read(multi.path)).call('main'), 42)
})

const gpuSource = `field V[4]{x:real}
pub kernel /* test a token boundary */ fn step(t:real=0.25){
    each p in V {p.x+=t}
}
pub fn main()->real{step() return V[0].x}
`
const brokenGpu = gpuSource.replace('p.x+=t', 'p.x+=V[0].x')
const plot = 'buffer h:real[6] view "Height" = plot(h) pub fn main()->real{h[2]=1.25 return h[2]}'

test('fast and watch keep view declarations, reject broken views and resume the direct compiler', async t => {
  const { root, file, out, build } = project(t)
  write(file, plot)
  const fast = build()
  assert.equal(fast.compiler, 'veyrac')
  assert.equal(fast.fallback, undefined)
  const good = read(out)
  const vm = instantiate(good)
  assert.equal(vm.call('main'), 1.25)
  assert.equal(vm.manifest.views[0].title, 'Height')
  const child = spawn(process.execPath, [cli, 'build', file, '--watch', '--json'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const lines = createInterface({ input: child.stdout })
  const next = async () =>
    JSON.parse((await once(lines, 'line', { signal: AbortSignal.timeout(6000) }))[0])
  try {
    const first = await next()
    assert.equal(first.compiler, 'veyrac')
    assert.deepEqual(read(out), good)
    write(file, plot.replace('plot(h)', 'heatmap(h, 2, 4)'))
    const invalid = await next()
    assert.equal(invalid.ok, false)
    assert.equal(invalid.revision, first.revision)
    assert.equal(invalid.code, 'V2408')
    assert.deepEqual(read(out), good)
    write(file, plot.replace(/\bh\b/g, 'высота'))
    const retry = await next()
    assert.equal(retry.compiler, 'veyrac')
    assert.equal(retry.fallback, undefined)
    assert.equal(instantiate(read(out)).manifest.views[0].channels[0].key, 'высота')
    write(file, '// view "Plot" = plot(h)\npub fn main()->int{let view=9 return view}')
    const last = await next()
    assert.equal(last.compiler, 'veyrac')
    assert.equal(instantiate(read(out)).call('main'), 9)
  } finally {
    lines.close()
    const done = once(child, 'exit', { signal: AbortSignal.timeout(4000) })
    child.kill('SIGTERM')
    await done
  }
})

test('fast builds validate actual kernels, preserve compute metadata and ignore lookalikes', t => {
  const { root, file, out, build } = project(t)
  for (const body of [
    '// kernel fn x() {}\n',
    '# kernel fn x() {}\n',
    '/* nested /* kernel fn */ comment */ ',
    'const kernelSize = 9 ',
    'test "kernel fn" { assert true } ',
  ]) {
    write(file, body + program(7))
    assert.equal(build().compiler, 'veyrac', body)
  }
  write(file, gpuSource)
  const info = build()
  assert.equal(info.compiler, 'veyrac')
  assert.equal(info.fallback, undefined)
  const before = read(out)
  const vm = instantiate(before)
  assert.equal(vm.manifest.compute[0].name, 'step')
  assert.match(vm.manifest.compute[0].wgsl, /@compute/)
  assert.equal(vm.call('main'), 0.25)
  for (const src of [brokenGpu, 'pub kernel fn step(x:int)->int=x']) {
    write(file, src)
    const result = spawnSync(process.execPath, [cli, 'build', file, '--fast', '--json'], {
      cwd: root,
      encoding: 'utf8',
    })
    assert.equal(result.status, 1)
    assert.match(JSON.parse(result.stderr).error, /GPU|kernel/i)
    assert.deepEqual(read(out), before)
  }
})

test('watch switches to a validated GPU build and back, while preserving good code after an invalid edit', async t => {
  const { root, file, out } = project(t)
  const child = spawn(process.execPath, [cli, 'build', file, '--watch', '--json'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const lines = createInterface({ input: child.stdout })
  const next = async () =>
    JSON.parse((await once(lines, 'line', { signal: AbortSignal.timeout(6000) }))[0])
  try {
    assert.equal((await next()).compiler, 'veyrac')
    write(file, gpuSource)
    const gpu = await next()
    assert.equal(gpu.compiler, 'veyrac')
    assert.equal(gpu.fallback, undefined)
    const good = read(out)
    assert.equal(instantiate(good).manifest.compute[0].name, 'step')
    write(file, brokenGpu)
    const error = await next()
    assert.equal(error.ok, false)
    assert.equal(error.revision, gpu.revision)
    assert.deepEqual(read(out), good)
    write(file, '// kernel fn was removed\n' + program(4))
    const cpu = await next()
    assert.equal(cpu.compiler, 'veyrac')
    assert.equal(cpu.revision, gpu.revision + 1)
    assert.equal(instantiate(read(out)).call('main'), 24)
  } finally {
    lines.close()
    const done = once(child, 'exit', { signal: AbortSignal.timeout(4000) })
    child.kill('SIGTERM')
    await done
  }
})
