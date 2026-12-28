import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { cases, atlas, checkWasm, nativeChecks, project } from './cases.mjs'

const run = (binary, args) => execFileSync(binary, args, { encoding: 'utf8' }).trim()
const rustFlags = ['--edition=2021', '-Copt-level=3', '-Cpanic=abort', '-Cstrip=symbols']
export const compilers = {
  wasm: ['veyrac', 'package', 'rustc', 'incremental'],
  native: ['veyrac', 'package', 'rustc', 'incremental', 'cached'],
}
export const phases = ['cold', 'warm', 'edit']

// A balanced Latin square. For five entries reverse the second square
// to balance immediate predecessors as well as starting positions.
function order(target, round, phase) {
  const values = compilers[target]
  const sequence = target === 'wasm' ? [0, 1, 3, 2] : [0, 1, 4, 2, 3]
  if (target === 'native' && round % 10 >= 5) sequence.reverse()
  return sequence.map(n => values[(round + phase + n) % values.length])
}

function directRust() {
  const local = join(homedir(), '.cargo/bin/rustc')
  const proxy = existsSync(local) ? local : 'rustc'
  const system = run(proxy, ['--print', 'sysroot'])
  const binary = join(system, 'bin', 'rustc')
  return existsSync(binary) ? binary : proxy
}

const isRust = compiler => compiler === 'rustc' || compiler === 'incremental'

function command(compiler, target, files, out) {
  if (isRust(compiler)) {
    return [
      'rustc',
      ...rustFlags,
      ...(target === 'wasm'
        ? ['--target', 'wasm32-unknown-unknown', '--crate-type=cdylib']
        : ['--crate-type=bin']),
      ...(compiler === 'incremental' ? ['-Cincremental=cache'] : []),
      'main.rs',
      '-o',
      out,
    ]
  }
  return [
    ...(compiler === 'package' ? ['node', 'src/cli.mjs'] : ['veyrac']),
    'build',
    'main.vey',
    ...files.slice(0, -1).flatMap(f => ['--with', f.name]),
    target === 'wasm' ? '--strip' : '--native',
    ...(compiler === 'cached' ? ['--incremental', 'cache'] : []),
    '-o',
    out,
  ]
}

function writeInputs(directory, files, edit) {
  let changes = 0
  for (const { name, source } of files) {
    const path = join(directory, name)
    if (edit && readFileSync(path, 'utf8') === source) continue
    writeFileSync(path, source)
    changes++
  }
  if (edit && changes !== 1) throw Error('A revision must change exactly one source file.')
}

function verifyNative(path, program) {
  const checks = nativeChecks(program)
  for (const { args, expected, floating } of checks) {
    const text = execFileSync(path, args.map(String), { encoding: 'utf8', timeout: 10000 }).trim()
    const value = Number(text)
    const tolerance = floating ? 1e-8 * Math.max(1, Math.abs(expected)) : 0
    if (!text || !Number.isFinite(value) || Math.abs(value - expected) > tolerance)
      throw Error(`${program.id} (${args}) returned ${text}, expected ${expected}`)
  }
  return checks.length
}

export function localRuns(root, binary, rounds, sourceDirectory) {
  const cli = join(sourceDirectory, 'cli.mjs')
  const rust = directRust()
  const tools = {
    rustc: run(rust, ['--version']),
    cc: run('cc', ['--version']).split('\n')[0],
  }
  const commands = {}
  const samples = []
  for (const target of ['wasm', 'native'])
    for (const { id } of cases) {
      const output = target === 'wasm' ? 'out.wasm' : 'out'
      const slug = target + '/' + id
      commands[slug] = {}
      console.log('Measuring local ' + slug)
      for (let round = 0; round < rounds[target]; ++round) {
        const group = join(root, target, id, String(round))
        const initial = project(id, 0, target)
        const revision = project(id, round + 1, target)
        for (const compiler of compilers[target]) {
          const cwd = join(group, compiler)
          mkdirSync(cwd, { recursive: true })
          writeInputs(cwd, isRust(compiler) ? initial.rust : initial.veyra, false)
        }
        for (const [phaseNumber, phase] of phases.entries()) {
          const program = phase === 'edit' ? revision : initial
          const batch = []
          for (const [position, compiler] of order(target, round, phaseNumber).entries()) {
            const cwd = join(group, compiler)
            const artifact = join(cwd, output)
            const files = isRust(compiler) ? program.rust : program.veyra
            if (phase === 'edit') writeInputs(cwd, files, true)
            const line = command(compiler, target, files, output)
            commands[slug][compiler] = line.join(' ')
            const programPath = isRust(compiler)
              ? rust
              : compiler === 'package'
                ? process.execPath
                : binary
            const args = line.slice(1)
            if (compiler === 'package') args[0] = cli
            const options = { cwd, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }
            if (existsSync(artifact)) unlinkSync(artifact)
            const begin = process.hrtime.bigint()
            const complete = spawnSync(programPath, args, options)
            const ms = Number(process.hrtime.bigint() - begin) / 1e6
            if (complete.error || complete.status !== 0)
              throw complete.error || Error(complete.stderr.toString())
            if (compiler === 'cached') {
              const mode = phase === 'warm' ? 'reused' : 'rebuilt'
              if (!complete.stderr.toString().includes('veyrac: ' + mode + ' object.'))
                throw Error('Unexpected cache decision for ' + slug + ' ' + phase)
            }
            batch.push({ artifact, compiler, position, ms })
          }
          // Every measured file is read and executed. Finish verification
          // before any warm build or edit can replace the same destination.
          let veyraDigest
          for (const { artifact, compiler, position, ms } of batch) {
            const bytes = readFileSync(artifact)
            const checks =
              target === 'wasm' ? checkWasm(bytes, program, atlas) : verifyNative(artifact, program)
            const sha256 = createHash('sha256').update(bytes).digest('hex')
            if (target === 'wasm' && !isRust(compiler)) {
              if (veyraDigest && sha256 !== veyraDigest)
                throw Error('Package and standalone command produced different Wasm for ' + slug)
              veyraDigest = sha256
            }
            samples.push({
              id,
              target,
              phase,
              compiler,
              round,
              position,
              revision: program.revision,
              ms,
              bytes: bytes.length,
              sha256,
              checks,
            })
          }
        }
        rmSync(group, { recursive: true, force: true })
      }
    }
  return { tools, commands, samples }
}
