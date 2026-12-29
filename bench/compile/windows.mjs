// Cross-build the experimental Win32 host and example applications. Inspect
// the target ABI here. Running the files on Windows or Wine is a separate step.
import assert from 'node:assert/strict'
import { execFileSync as exec } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  copyFileSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCompiler } from '../../compiler/browser.mjs'
import { compilerSource } from '../../compiler/source.mjs'
import { windowsLinkArgs } from '../../compiler/build.mjs'
import { compileC } from '../../src/native.mjs'
import { load } from '../../src/index.mjs'
import { viewFixtures, viewFaults } from './view-fixtures.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const machines = { aarch64: 0xaa64, x86_64: 0x8664 }

// https://learn.microsoft.com/windows/win32/debug/pe-format
export function verifyWindowsPE(bytes, arch) {
  const u16 = i => bytes.readUInt16LE(i),
    u32 = i => bytes.readUInt32LE(i)
  assert.equal(u16(0), 0x5a4d, 'Missing DOS MZ header')
  const pe = u32(0x3c)
  assert.equal(u32(pe), 0x4550, 'Expected a PE image')
  assert.equal(u16(pe + 4), machines[arch], 'Incorrect target processor')
  const sections = u16(pe + 6),
    optional = pe + 24,
    section = optional + u16(pe + 20)
  assert.equal(u16(optional), 0x20b, 'Expected PE32+')
  assert.equal(u16(optional + 68), 3, 'Expected a console application')
  assert.ok(u32(optional + 108) >= 14)
  assert.equal(u32(optional + 112 + 13 * 8), 0, 'Unexpected delay imports')
  function filePosition(rva, code = false) {
    for (let i = 0; i < sections; i++) {
      const header = section + i * 40,
        va = u32(header + 12),
        size = u32(header + 16)
      if (rva < va || rva >= va + size) continue
      if (code) assert.ok(u32(header + 36) & 0x20000000, 'The entry point must be executable')
      const pos = rva - va + u32(header + 20)
      assert.ok(pos < bytes.length)
      return pos
    }
    throw Error('Address outside file data')
  }
  filePosition(u32(optional + 16), true)
  const imports = []
  const start = filePosition(u32(optional + 112 + 8))
  for (let i = start; u32(i + 12); i += 20) {
    const offset = filePosition(u32(i + 12)),
      end = bytes.indexOf(0, offset)
    assert.ok(end > offset)
    const name = bytes.toString('ascii', offset, end)
    assert.match(name, /^(?:kernel32|msvcrt|ucrtbase|api-ms-win-crt-[a-z]+-l[0-9-]+)\.dll$/i)
    imports.push(name)
  }
  assert.ok(imports.some(n => n.toLowerCase() === 'kernel32.dll'))
  return { imports, size: bytes.length, sha256: sha(bytes) }
}

const invoice = 'pub fn main(units:int=4)->int=14*units\r\n'
const rates = 'const RATE=14\r\n'
const order = 'pub fn main()->int=RATE*3\r\n'
const argumentsSource =
  'pub fn main(n:int,ok:bool=true,scale:double=0.25f64)->int=ok?n+int(scale*4.0f64):-n'
const names = ['compute', 'arch', 'factorial']
export function windowsPrograms() {
  return Object.fromEntries([
    ...names.map(name => [name, read(join(root, 'examples', name + '.vey'), 'utf8')]),
    ['arguments', argumentsSource],
  ])
}

export function windowsCases(programs = windowsPrograms()) {
  const tests = []
  const add = (id, exe, args, status, checks = {}) =>
    tests.push({ id, exe, args, status, ...checks })
  const driver = (id, args, checks = {}, status = 0) => add(id, 'veyrac.exe', args, status, checks)
  for (const name of ['veyrac', ...names]) {
    const file = name + ' rebuilt.wasm'
    driver('rebuild ' + name, ['build', name + '.vey', '-o', file], {
      file,
      expected: name + '.wasm',
    })
  }
  driver('check compiler', ['check', 'veyrac.vey'])
  driver('self-build C', ['build', 'veyrac.vey', '--module-c', '-o', 'self.c'], {
    file: 'self.c',
    expected: 'compiler.c',
  })
  driver('standard input', ['build', '-', '-o', 'stdin.wasm'], {
    stdin: 'invoice.vey',
    file: 'stdin.wasm',
    expected: 'invoice.wasm',
  })
  driver('UTF-16 path and UTF-8 BOM', ['build', 'πκλμ 42.vey', '-o', 'πκλμν 42.wasm'], {
    file: 'πκλμν 42.wasm',
    expected: 'invoice.wasm',
  })
  driver('preceding unit', ['build', 'order.vey', '--with', 'rates.vey', '-o', 'order.wasm'], {
    file: 'order.wasm',
    expected: 'multi.wasm',
  })
  driver('explicit metadata', ['build', 'invoice.vey', '--metadata', '-o', 'rich.wasm'], {
    file: 'rich.wasm',
    expected: 'manifest.wasm',
  })
  driver('views, stripped', ['build', 'views.vey', '--strip', '-o', 'bare.wasm'], {
    file: 'bare.wasm',
    expected: 'plain.wasm',
  })
  driver(
    'views, with labels and dimensions',
    ['build', 'views.vey', '--metadata', '-o', 'views.wasm'],
    {
      file: 'views.wasm',
      expected: 'charts.wasm',
    },
  )
  for (const code of viewFaults)
    driver(
      'reject invalid view ' + code,
      ['build', code + '.vey', '--metadata', '-o', 'views.wasm'],
      { error: code, file: 'views.wasm', expected: 'charts.wasm' },
      1,
    )
  driver('C output', ['build', 'invoice.vey', '--c', '-o', 'result.c'], {
    file: 'result.c',
    expected: 'invoice.c',
  })
  driver('memory ceiling', ['check', 'layout.vey', '--max-bytes', '3'], { error: 'V8013' }, 1)
  driver(
    'limit in bytes',
    ['check', 'layout.vey', '--max-bytes', '4KiB'],
    { error: 'decimal number' },
    2,
  )
  driver(
    'no entry point',
    ['build', 'helper.vey', '--c', '-o', 'result.c'],
    { error: 'V8014', file: 'result.c', expected: 'invoice.c' },
    1,
  )
  driver(
    'first-unit diagnostic',
    ['check', 'invoice.vey', '--with', 'bad.vey'],
    { error: 'bad.vey:2:24  V8006' },
    1,
  )
  driver(
    'bad edit preserves last output',
    ['build', 'bad.vey', '-o', 'saved.wasm'],
    { error: 'V8006', file: 'saved.wasm', expected: 'invoice.wasm' },
    1,
  )
  driver(
    'never replace source',
    ['build', 'invoice.vey', '-o', 'invoice.vey'],
    { error: 'replace an input', file: 'invoice.vey', expected: 'invoice.vey' },
    1,
  )
  driver(
    'metadata conflicts with strip',
    ['build', 'invoice.vey', '--strip', '--metadata', '-o', 'ignored.wasm'],
    {},
    2,
  )
  driver(
    'missing native toolchain',
    ['build', 'invoice.vey', '--native', '-o', 'ignored.exe'],
    { error: '--cc' },
    2,
  )
  driver(
    'failed linker preserves last output',
    ['build', 'invoice.vey', '--native', '--cc', 'missing compiler.exe', '-o', 'saved.wasm'],
    { error: 'Cannot run', file: 'saved.wasm', expected: 'invoice.wasm' },
    1,
  )
  for (const name of names) {
    const inputs = name === 'factorial' ? [25] : []
    const args = inputs.map(String)
    const value = load(programs[name]).call('main', ...inputs)
    const result = name === 'compute' ? Number(value).toPrecision(9) : String(value)
    let full = result
    if (name === 'factorial') {
      let product = 1n
      for (let i = 2n; i <= 25n; i++) product *= i
      full = product.toString()
      assert.equal(value, full.length)
    }
    add(name, name + '.exe', args, 0, { stdout: full })
    add(name + ' direct', name + '-direct.exe', args, 0, { stdout: result })
  }
  for (const [args, expected] of [
    [['5'], '6'],
    [['-5', 'false'], '5'],
    [['-7', '2', '0.75'], '-4'],
    [['2147483647'], '-2147483648'],
    [['-2147483648', 'false'], '-2147483648'],
    [['1', 'true', '1e-1'], '1'],
  ]) {
    add('arguments ' + args.join(' '), 'arguments.exe', args, 0, { stdout: expected })
  }
  for (const args of [
    [],
    ['2147483648'],
    ['1.5'],
    ['3', 'true', 'NaN'],
    ['3', 'true', '1e9999'],
    ['1', 'true', '0.25', '1'],
  ])
    add('reject ' + (args.join(' ') || 'missing input'), 'arguments.exe', args, 2, {
      error: 'Invalid arguments',
    })
  return tests
}

// A Wine guest can run the exact same cases without Node. Quote each path
// independently and compare both the exit status and the produced data.
export function wineRunner(tests) {
  const quote = s => "'" + s.replaceAll("'", "'\\''") + "'"
  const rows = [
    '#!/bin/sh',
    'set -eu',
    'wine=${1:-wine}',
    'root=$(pwd)',
    'work=$(mktemp -d "$root/trial-XXXXXX")',
    'trap \'rm -rf "$work"\' EXIT',
    'cp "$root"/*.vey "$work"/',
    'cp "$root"/invoice.wasm "$work"/saved.wasm',
    'cd "$work"',
    'probe() {',
    '  expected=$1; program=$2; shift 2',
    '  status=0',
    '  "$wine" "$root/$program" "$@" >stdout.txt 2>stderr.txt || status=$?',
    '  if [ "$status" != "$expected" ]; then cat stderr.txt; echo "Expected $expected, got $status"; exit 1; fi',
    '}',
  ]
  for (const t of tests) {
    rows.push('echo ' + quote(t.id))
    rows.push(
      'probe ' +
        t.status +
        ' ' +
        [t.exe, ...t.args].map(quote).join(' ') +
        (t.stdin ? ' < "$root"/' + quote(t.stdin) : ''),
    )
    if (t.stdout !== undefined) rows.push(`test "$(tr -d '\\r' <stdout.txt)" = ${quote(t.stdout)}`)
    if (t.error)
      rows.push('grep -F -q -- ' + quote(t.error) + ' stderr.txt || { cat stderr.txt; exit 1; }')
    if (t.file) rows.push('cmp ' + quote(t.file) + ' "$root"/' + quote(t.expected))
  }
  rows.push('echo "' + tests.length + ' Windows checks passed through Wine"')
  return rows.join('\n') + '\n'
}

function crossBuild(zig, dir, arch, engine, source, wasm, programs) {
  const dest = join(dir, arch)
  mkdirSync(dest)
  const put = (name, data) => write(join(dest, name), data)
  const generated = engine.emitC(source, { module: true })
  put('compiler.c', generated)
  put('veyrac.vey', source)
  put('veyrac.wasm', wasm)
  for (const [name, text] of Object.entries(programs)) {
    put(name + '.vey', text)
    put(name + '.wasm', engine.compile(text).bytes)
  }
  const executables = []
  function build(file, args) {
    exec(zig, args, { timeout: 240000, stdio: 'inherit' })
    const info = verifyWindowsPE(read(join(dest, file)), arch)
    executables.push({ name: file, ...info })
    console.log(arch, file, info.size, info.sha256)
  }
  build(
    'veyrac.exe',
    windowsLinkArgs(zig, join(dest, 'compiler.c'), join(dest, 'veyrac.exe'), arch),
  )
  for (const [name, text] of Object.entries(programs)) {
    for (const direct of name === 'arguments' ? [true] : [false, true]) {
      const id = name + (direct && name !== 'arguments' ? '-direct' : '')
      const body = direct
        ? engine.emitC(text)
        : compileC(text, name === 'factorial' ? { show: 'product' } : {}).code
      const unit = join(dir, id + '.c')
      write(unit, body)
      build(id + '.exe', [
        'cc',
        '-target',
        arch + '-windows-gnu',
        '-static',
        '-s',
        '-O3',
        '-std=c11',
        '-ffp-contract=off',
        '-fno-math-errno',
        unit,
        '-lm',
        '-o',
        join(dest, id + '.exe'),
      ])
    }
  }
  viewFixtures(engine, put)
  put('invoice.vey', invoice)
  put('πκλμ 42.vey', '\ufeff' + invoice)
  put('rates.vey', rates)
  put('order.vey', order)
  put('layout.vey', 'buffer cells:int[1]')
  put('helper.vey', 'pub fn helper()->int=7')
  put('bad.vey', '# line\r\npub fn broken()->int = unknown\r\n')
  put('invoice.wasm', engine.compile(invoice).bytes)
  put('manifest.wasm', engine.compile(invoice, { metadata: true }).bytes)
  put('multi.wasm', engine.compile(rates + '\n;\n' + order).bytes)
  put('invoice.c', engine.emitC(invoice))
  const tests = windowsCases(programs)
  put(
    'expected.json',
    JSON.stringify(
      {
        format: 'veyra.windows.1',
        arch,
        zig: exec(zig, ['version'], { encoding: 'utf8' }).trim(),
        executables,
        tests,
      },
      null,
      2,
    ) + '\n',
  )
  put('run.sh', wineRunner(tests))
  copyFileSync(new URL('./windows-runner.mjs', import.meta.url), join(dest, 'verify.mjs'))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const arch = Object.hasOwn(machines, args[0]) ? args.shift() : null
  const zig = args.shift() ?? 'zig'
  if (args.length || zig.startsWith('-'))
    throw Error('Use node bench/compile/windows.mjs [aarch64|x86_64] [path-to-zig]')
  const tmp = join(root, '.tmp')
  mkdirSync(tmp, { recursive: true })
  const dir = mkdtempSync(join(tmp, 'compile-windows-'))
  try {
    const wasm = read(join(root, 'compiler/veyrac.wasm')),
      engine = createCompiler(wasm),
      source = compilerSource()
    assert.ok(wasm.equals(engine.compile(source).bytes), 'Rebuild the packaged compiler first')
    const programs = windowsPrograms()
    for (const cpu of arch ? [arch] : Object.keys(machines))
      crossBuild(zig, dir, cpu, engine, source, wasm, programs)
    console.log('PE32+ headers, entry points and system imports checked in', dir)
    console.log(
      'Run node verify.mjs from a matching Windows folder, or sh run.sh with a suitable Wine executable.',
    )
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}
