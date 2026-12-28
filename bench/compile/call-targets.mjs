// Verify the complete C host protocol on a local compiler or prepare
// static binaries for a separate, matching test environment.
import { readFileSync as read, writeFileSync as write, mkdirSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { compileC } from '../../src/native.mjs'
import { calls, budget, host } from './call-cases.mjs'
import { buildTargets } from './loop-targets.mjs'

const option = key => process.argv.find(v => v.startsWith('--' + key + '='))?.slice(key.length + 3)
const cross = option('cross'),
  sanitize = process.argv.includes('--sanitize')
if (cross && sanitize)
  throw RangeError('Run the local sanitizers and cross compilation separately.')
const compiler = cross ?? option('cc') ?? (sanitize ? 'clang' : 'cc')
const root = fileURLToPath(new URL('../../.tmp/', import.meta.url))
mkdirSync(root, { recursive: true })
const dir = mkdtempSync(join(root, 'compile-call-targets-'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const toolchain = execFileSync(compiler, [cross ? 'version' : '--version'], {
  encoding: 'utf8',
}).split('\n')[0]
const data = { toolchain, sanitize, source: sha(calls), cases: [] }
write(join(dir, 'probes.vey'), calls)
for (const [name, amount] of [
  ['single', 1],
  ['recursive', budget],
]) {
  const path = file => join(dir, name, file)
  mkdirSync(path(''))
  const module = compileC(calls, { library: true, budget: amount })
  const source = module.code + host(amount)
  write(path('checks.c'), source)
  const row = { name, budget: amount, c: sha(source) }
  if (cross) row.binaries = buildTargets(compiler, path)
  else {
    const bin = path(process.platform === 'win32' ? 'check.exe' : 'check')
    execFileSync(
      compiler,
      [
        '-std=c11',
        '-ffp-contract=off',
        '-fno-math-errno',
        ...(sanitize
          ? [
              '-O2',
              '-g',
              '-fsanitize=address,undefined,float-cast-overflow',
              '-fno-sanitize-recover=all',
              '-fno-omit-frame-pointer',
            ]
          : ['-O3']),
        path('checks.c'),
        '-lm',
        '-o',
        bin,
      ],
      { stdio: 'inherit', timeout: 120000 },
    )
    const result = execFileSync(bin, [], { encoding: 'utf8', timeout: 15000 }).trim()
    assert.match(result, /^\d+ native call checks passed$/)
    row.checks = Number.parseInt(result, 10)
    row.binary = sha(read(bin))
    console.log(name, result)
  }
  data.cases.push(row)
}
write(join(dir, 'fixtures.json'), JSON.stringify(data, null, 2) + '\n')
console.log(cross ? 'Prepared target binaries in' : 'Verified C calls in', dir)
