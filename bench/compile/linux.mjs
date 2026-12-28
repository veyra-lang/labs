// Cross-build the actual standalone compiler, then inspect each ELF header.
// This checks the target ABI. Execute the result separately on Linux.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compilerSource } from '../../compiler/source.mjs'
import { createCompiler } from '../../compiler/browser.mjs'
import { viewFixtures, linuxViewRunner } from './view-fixtures.mjs'

const zig = process.argv[2] ?? 'zig'
if (process.argv.length > 3 || zig.startsWith('-'))
  throw Error('Use node bench/compile/linux.mjs [path-to-zig]')
const root = fileURLToPath(new URL('../..', import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function verify(file, machine) {
  assert.deepEqual(
    [...file.subarray(0, 7)],
    [0x7f, 0x45, 0x4c, 0x46, 2, 1, 1],
    'Expected little-endian ELF64',
  )
  assert.equal(file.readUInt16LE(16), 2, 'Expected an executable')
  assert.equal(file.readUInt16LE(18), machine, 'Unexpected target CPU')
  const entry = file.readBigUInt64LE(24)
  const table = Number(file.readBigUInt64LE(32))
  const width = file.readUInt16LE(54),
    count = file.readUInt16LE(56)
  let executable = false
  for (let i = 0; i < count; i++) {
    const header = table + width * i
    const type = file.readUInt32LE(header)
    assert.notEqual(type, 2, 'Unexpected dynamic section')
    assert.notEqual(type, 3, 'Unexpected dynamic interpreter')
    if (type !== 1) continue
    const flags = file.readUInt32LE(header + 4)
    const address = file.readBigUInt64LE(header + 16)
    const size = file.readBigUInt64LE(header + 32)
    if (flags & 1 && entry >= address && entry < address + size) executable = true
  }
  assert.ok(executable, 'Entry point outside executable file data')
}

console.log('Zig', execFileSync(zig, ['version'], { encoding: 'utf8' }).trim())
const wasm = read(join(root, 'compiler/veyrac.wasm'))
const source = compilerSource(),
  engine = createCompiler(wasm)
assert.ok(wasm.equals(engine.compile(source).bytes), 'Rebuild compiler/veyrac.wasm first')
const generated = engine.emitC(source, { module: true })
const scratch = resolve(root, '.tmp')
mkdirSync(scratch, { recursive: true })
const dir = mkdtempSync(join(scratch, 'compile-linux-'))
try {
  write(join(dir, 'veyrac.vey'), source)
  write(join(dir, 'veyrac.wasm'), wasm)
  viewFixtures(engine, (name, data) => write(join(dir, name), data))
  write(join(dir, 'check-views.sh'), linuxViewRunner())
  const core = join(dir, 'core.c')
  write(core, generated)
  console.log('Generated C11 SHA-256', sha(generated))
  for (const [target, machine] of [
    ['x86_64-linux-musl', 62],
    ['aarch64-linux-musl', 183],
  ]) {
    const name = 'veyrac-' + target
    const output = join(dir, name)
    execFileSync(
      zig,
      [
        'cc',
        '-target',
        target,
        '-static',
        '-s',
        '-O3',
        '-std=c11',
        '-ffp-contract=off',
        '-fno-math-errno',
        join(root, 'compiler/driver.c'),
        core,
        '-lm',
        '-o',
        output,
      ],
      { stdio: 'inherit' },
    )
    const file = read(output)
    verify(file, machine)
    console.log(name, file.length, 'bytes · SHA-256', sha(file))
  }
  console.log('Static ELF headers verified in', dir)
  console.log('Execution on a matching Linux host is a separate check.')
} catch (error) {
  rmSync(dir, { recursive: true, force: true })
  throw error
}
