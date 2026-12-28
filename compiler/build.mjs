#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  lstatSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { compilerSource } from './source.mjs'
import { createCompiler } from './browser.mjs'

const bundled = fileURLToPath(new URL('./veyrac.wasm', import.meta.url))
const boot = name => fileURLToPath(new URL('./boot/' + name, import.meta.url))
const driver = fileURLToPath(new URL('./driver.c', import.meta.url))
const windows = process.platform === 'win32'
const win32Driver = fileURLToPath(new URL('./win32.c', import.meta.url))
const flags = ['-O3', '-std=c11', '-ffp-contract=off', '-fno-math-errno']
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function identical(left, right, label) {
  if (!Buffer.from(left).equals(Buffer.from(right)))
    throw Error('Compiler stages disagree on ' + label)
}

// The site may be assembled on hosts with no C compiler. Its bootstrap is
// the previous Veyra-produced module. A native release independently builds
// a second copy from the C seed below and compares both output formats.
export function buildCompilerWasm(source = compilerSource()) {
  const first = createCompiler(readFileSync(bundled)).compile(source).bytes
  const second = createCompiler(first).compile(source).bytes
  identical(second, createCompiler(second).compile(source).bytes, 'the second WebAssembly rebuild')
  return second
}

// Windows uses the compiler emitted by the packaged Wasm stage. The
// standalone program's wmain needs a MinGW-w64 Unicode startup routine.
// Use the same argument list when cross-building verification binaries.
export function windowsLinkArgs(tool, unit, program, arch) {
  if (arch && !['aarch64', 'x86_64'].includes(arch))
    throw Error('Use aarch64 or x86_64 for Windows.')
  return [
    ...(arch || /(?:^|[\\/])zig(?:\.exe)?$/i.test(tool) ? ['cc'] : []),
    ...(arch ? ['-target', arch + '-windows-gnu'] : []),
    '-static',
    '-s',
    ...flags,
    '-municode',
    win32Driver,
    unit,
    '-lm',
    '-o',
    program,
  ]
}

function run(binary, args) {
  try {
    execFileSync(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 })
  } catch (error) {
    const message = error.stderr?.toString().trim() || error.message
    throw new Error(message, { cause: error })
  }
}

// Only replace previously built files whose recorded hashes still match.
// Never clean the caller's directory. The private staging directory is ours.
function publish(directory, stage, receipt) {
  const name = 'veyrac-build.json'
  const previous = join(directory, name)
  let owned = {}
  if (lstatSync(previous, { throwIfNoEntry: false })?.isFile()) {
    const saved = JSON.parse(readFileSync(previous, 'utf8'))
    if (saved.schema === receipt.schema) owned = saved.files
    else throw new Error('Unrecognized build receipt in ' + directory)
  } else if (lstatSync(previous, { throwIfNoEntry: false })) {
    throw new Error('The build receipt must be a regular file.')
  }
  for (const file of Object.keys(receipt.files)) {
    const path = join(directory, file)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (stat && (!stat.isFile() || !owned[file] || sha(readFileSync(path)) !== owned[file]))
      throw new Error('Refusing to overwrite an unrelated or modified file ' + path)
  }
  writeFileSync(join(stage, name), JSON.stringify(receipt, null, 2) + '\n')
  for (const file of [...Object.keys(receipt.files), name])
    renameSync(join(stage, file), join(directory, file))
}

export function buildCompiler(out = '.tmp/compile-bin', { prebuilt = windows, cc } = {}) {
  if (windows && !prebuilt)
    throw Error('The experimental Windows build uses --prebuilt. Omit --bootstrap.')
  if (cc && !prebuilt) throw Error('Use --prebuilt with --cc, or use the default source toolchain.')
  const tool = cc ?? (windows ? 'gcc.exe' : 'cc')
  const program = windows ? 'veyrac.exe' : 'veyrac'
  const directory = resolve(out)
  mkdirSync(directory, { recursive: true })
  const stage = mkdtempSync(join(directory, '.bootstrap-'))
  const path = file => join(stage, file)
  const read = file => readFileSync(path(file))
  try {
    const source = compilerSource()
    writeFileSync(path('veyrac.vey'), source)
    const wasm = prebuilt ? readFileSync(bundled) : buildCompilerWasm(source)
    const engine = createCompiler(wasm)
    if (prebuilt) identical(wasm, engine.compile(source).bytes, 'the packaged WebAssembly module')
    const code = engine.emitC(source, { module: true })

    if (prebuilt) writeFileSync(path('first.c'), code)
    else {
      run('cc', [...flags, boot('stage.c'), boot('seed.c'), '-lm', '-o', path('stage0')])
      const generate = (name, format) =>
        execFileSync(path(name), [format], { input: source, maxBuffer: 8 << 20, timeout: 180000 })
      writeFileSync(path('stage1.c'), generate('stage0', 'c'))
      run('cc', [...flags, boot('stage.c'), path('stage1.c'), '-lm', '-o', path('stage1')])
      const rebuilt = generate('stage1', 'c')
      identical(code, rebuilt, 'native and browser C output')
      identical(wasm, generate('stage1', 'wasm'), 'native and browser Wasm output')
      writeFileSync(path('first.c'), rebuilt)
    }
    const rebuild = (binary, name) => {
      run(path(binary), ['build', path('veyrac.vey'), '-o', path(name + '.wasm')])
      run(path(binary), ['build', path('veyrac.vey'), '--module-c', '-o', path(name + '.c')])
      identical(wasm, read(name + '.wasm'), name + ' WebAssembly')
      identical(code, read(name + '.c'), name + ' C11')
    }
    const args = windows
      ? windowsLinkArgs(tool, path('first.c'), path(program))
      : [
          ...(/(?:^|[\\/])zig$/i.test(tool) ? ['cc'] : []),
          ...flags,
          driver,
          path('first.c'),
          '-lm',
          '-o',
          path(program),
        ]
    try {
      run(tool, args)
    } catch (error) {
      if (windows && error.cause?.code === 'ENOENT')
        throw Error(
          'Missing compiler. Use --cc with the path to MinGW-w64 gcc.exe, clang.exe or zig.exe.',
        )
      throw error
    }
    rebuild(program, 'veyrac')
    const files = Object.fromEntries(
      ['veyrac.vey', 'veyrac.wasm', program].map(file => [file, sha(read(file))]),
    )
    const receipt = {
      schema: 'veyrac-build/1',
      seed: prebuilt ? 'packaged-wasm' : 'source-bootstrap',
      files,
      generatedC: sha(code),
      workspaceBytes: engine.workspaceBytes,
    }
    publish(directory, stage, receipt)
    return { directory, receipt }
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2)
  const usage =
    'Usage: veyra-boot [--out DIR] [--prebuilt [--cc PATH] | --bootstrap]\n' +
    '       veyra-boot --check-wasm\n' +
    '       node compiler/build.mjs --write-wasm\n'
  const either = (a, b) => args.length === 1 && (args[0] === a || args[0] === b)
  try {
    if (either('-h', '--help')) {
      console.log(
        usage +
          'Build and verify a local veyrac executable and veyrac.wasm. The default directory is .tmp/compile-bin.\n' +
          'On Windows, use --prebuilt --cc PATH_TO_COMPILER.exe with MinGW-w64 GCC, Clang or Zig (experimental).',
      )
    } else if (either('--check-wasm', '--write-wasm')) {
      const bytes = buildCompilerWasm()
      if (args[0] === '--write-wasm') {
        const current = lstatSync(bundled, { throwIfNoEntry: false })
        if (current && !current.isFile())
          throw Error('Use a regular file for compiler/veyrac.wasm.')
        const stage = mkdtempSync(fileURLToPath(new URL('./.wasm-', import.meta.url)))
        try {
          const temp = join(stage, 'veyrac.wasm')
          writeFileSync(temp, bytes)
          renameSync(temp, bundled)
        } finally {
          rmSync(stage, { recursive: true, force: true })
        }
      }
      identical(
        bytes,
        readFileSync(bundled),
        'the shipped module. Run node compiler/build.mjs --write-wasm',
      )
      console.log(
        'Verified compiler/veyrac.wasm · ' + bytes.length + ' bytes · SHA-256 ' + sha(bytes),
      )
    } else {
      let out, mode, cc
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '--out' && !out && args[i + 1] && !args[i + 1].startsWith('--'))
          out = args[++i]
        else if (args[i] === '--cc' && !cc && args[i + 1] && !args[i + 1].startsWith('-'))
          cc = args[++i]
        else if (['--prebuilt', '--bootstrap'].includes(args[i]) && !mode) mode = args[i]
        else {
          process.exitCode = 2
          throw Error(usage)
        }
      }
      const installed =
        import.meta.url.includes('/node_modules/') ||
        JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).private !==
          true
      const prebuilt = mode ? mode === '--prebuilt' : installed || windows
      const { directory, receipt } = buildCompiler(out, { prebuilt, cc })
      console.log(
        'Verified native and WebAssembly self-builds using ' + receipt.seed + ' in ' + directory,
      )
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode ??= 1
  }
}
