// Prepare only. A matching device or compatibility environment runs
// these executables against the scalar WebAssembly transcript.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const hosts = [
  ['aarch64-linux-musl', 183, 'check-arm64'],
  ['x86_64-linux-musl', 62, 'check-x64'],
  ['aarch64-windows-gnu', 0xaa64, 'check-arm64.exe'],
]
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function runner(calls) {
  return [
    '#!/bin/sh',
    'set -eu',
    'if [ "$#" = 0 ]; then echo "Supply an executable or emulator and executable."; exit 2; fi',
    'result=$(mktemp)',
    'trap \'rm -f "$result"\' EXIT',
    '"$@" <input.bin >"$result"',
    'cmp expected.bin "$result"',
    'echo "' + calls + ' loop results and final memory images verified"',
    '',
  ].join('\n')
}

export function buildTargets(zig, path) {
  const binaries = []
  for (const [target, arch, name] of hosts) {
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
        path('checks.c'),
        '-lm',
        '-o',
        path(name),
      ],
      { stdio: 'inherit', timeout: 180000 },
    )
    const bytes = readFileSync(path(name))
    if (name.endsWith('.exe')) {
      assert.equal(bytes.readUInt16LE(0), 0x5a4d)
      const pe = bytes.readUInt32LE(60)
      assert.equal(bytes.readUInt32LE(pe), 0x4550)
      assert.equal(bytes.readUInt16LE(pe + 4), arch)
      assert.equal(bytes.readUInt16LE(pe + 24), 0x20b)
    } else {
      assert.deepEqual([...bytes.subarray(0, 7)], [0x7f, 69, 76, 70, 2, 1, 1])
      assert.equal(bytes.readUInt16LE(18), arch)
    }
    binaries.push({ name, target, bytes: bytes.length, sha256: sha(bytes) })
  }
  return binaries
}

export function prepareLoopTargets(root, zig, source, c, fixture, summary) {
  const dir = mkdtempSync(join(root, 'compile-loop-targets-'))
  try {
    const path = name => join(dir, name)
    const put = (name, data) => writeFileSync(path(name), data)
    put('probes.vey', source)
    put('checks.c', c)
    put('input.bin', fixture.input)
    put('expected.bin', fixture.reference)
    put('run.sh', runner(summary.functions * summary.inputs))
    const binaries = buildTargets(zig, path)
    const record = {
      zig: execFileSync(zig, ['version'], { encoding: 'utf8' }).trim(),
      functions: summary.functions,
      inputs: summary.inputs,
      traps: summary.traps,
      bytes: fixture.reference.length,
      source: sha(source),
      c: sha(c),
      input: sha(fixture.input),
      expected: sha(fixture.reference),
      binaries,
    }
    put('fixtures.json', JSON.stringify(record, null, 2) + '\n')
    console.log('Prepared loop checks for separate target execution in', dir)
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}
