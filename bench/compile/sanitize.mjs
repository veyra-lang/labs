import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compilerSource } from '../../compiler/source.mjs'
import { buildCompilerWasm } from '../../compiler/build.mjs'
import { createCompiler } from '../../compiler/browser.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const cc = process.argv[2] || 'cc'
mkdirSync(resolve(root, '.tmp'), { recursive: true })
const dir = mkdtempSync(resolve(root, '.tmp/compile-sanitize-'))
const options = { timeout: 60000, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }
try {
  const c = join(dir, 'module.c')
  const program = join(dir, 'check')
  const engine = createCompiler(buildCompilerWasm())
  writeFileSync(c, engine.emitC(compilerSource(), { module: true }))
  console.log(execFileSync(cc, ['--version'], options).split('\n')[0])
  execFileSync(
    cc,
    [
      '-std=c11',
      '-O1',
      '-ffp-contract=off',
      '-fno-math-errno',
      '-fno-omit-frame-pointer',
      '-fsanitize=address,undefined,float-cast-overflow',
      '-fno-sanitize-recover=all',
      c,
      join(root, 'bench/compile/sanitize.c'),
      '-lm',
      '-o',
      program,
    ],
    options,
  )
  console.log(execFileSync(program, [], options).trim())
} finally {
  rmSync(dir, { recursive: true, force: true })
}
