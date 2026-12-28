#!/usr/bin/env node
import {
  readFileSync as read,
  writeFileSync as write,
  realpathSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
} from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { version } from '@veyra-lang/veyra'
import {
  safeOutput,
  checkProject,
  checkSource,
  buildTS,
  writeTypes,
  transformKernels,
} from './index.mjs'

const help = `tsv run entry.tsx [...args]       Bundle and run a trusted TypeScript entry
tsv build entry.ts -o app.mjs    Bundle TypeScript, .vey imports and marked kernels
tsv check [tsc options]          Project type check with the installed TypeScript compiler
tsv tsc [tsc options]            Pass all arguments to the installed TypeScript compiler
tsv fast input.ts [-o out.mjs]   Check the standalone Veyra subset, optionally emit JS
tsv types [--node] file.vey [...]  Generate bundler or NodeNext declarations
tsv inspect entry.ts             Print marked kernels, generated Veyra and skipped locations

Use tsv check -p tsconfig.json for JSX, imports, declarations and project semantics.
Use veyra-tsc --engine=veyra input.ts [--noEmit] [--json] for one standalone file.
Options for build: --browser --sourcemap --tsconfig FILE --strict-kernels
Options for inspect: --strict-kernels
Options for fast: --json --readable`

const subsetHint =
  'The Veyra-only checker expects one standalone .ts or .mts module. Use tsv check -p tsconfig.json for a project.'

function fast(input, outfile, json, readable = false) {
  if (!/\.m?ts$/.test(input) || /\.d\.m?ts$/.test(input)) throw Error(subsetHint)
  const result = checkSource(read(input, 'utf8'), input, { readable })
  if (!result.ok) {
    if (json) {
      process.exitCode = 1
      return console.log(JSON.stringify(result))
    }
    const { line, column, reason, code } = result.diagnostic
    throw Error(
      `${input}:${line}:${column} TSV${code} ${reason}` +
        (result.unsupported ? ' Run tsv check for project syntax.' : ''),
    )
  }
  if (outfile) {
    safeOutput(outfile, input)
    mkdirSync(dirname(outfile), { recursive: true })
    write(outfile, result.code)
  }
  const { ok, engine, tokens, erased } = result
  if (json)
    return console.log(
      JSON.stringify({ ok, engine, file: input, tokens, erased, output: outfile ?? null }),
    )
  console.log(`Veyra • ${tokens} tokens • ${erased} type bytes removed`)
}

function options(command, args) {
  const flags = {
    build: ['-o', '--tsconfig', '--browser', '--sourcemap', '--strict-kernels'],
    inspect: ['--strict-kernels', '--json'],
    fast: ['-o', '--json', '--readable'],
  }[command]
  if (!Array.isArray(flags)) throw Error(help)
  const values = new Map()
  let input
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith('-')) {
      if (input) throw Error('Provide exactly one entry file.')
      input = arg
    } else {
      if (!flags.includes(arg)) throw Error(`Unknown option for tsv ${command}: ${arg}`)
      if (values.has(arg)) throw Error('Duplicate option ' + arg)
      if (arg === '-o' || arg === '--tsconfig') {
        const file = args[++i]
        if (!file || file.startsWith('-')) throw Error('Missing file after ' + arg)
        values.set(arg, file)
      } else values.set(arg, true)
    }
  }
  if (!input) throw Error(help)
  return {
    input,
    outfile: values.get('-o'),
    json: values.has('--json'),
    strictKernels: values.has('--strict-kernels'),
    tsconfig: values.get('--tsconfig'),
    browser: values.has('--browser'),
    sourcemap: values.has('--sourcemap'),
  }
}

export async function main(argv) {
  const args = [...argv]
  if (!args.length || args[0] === '--help' || args[0] === '-h') return console.log(help)
  if (args[0] === '--version' || args[0] === '-v') return console.log(version)
  let cmd = args.shift()
  if (/\.(?:[mc]?ts|tsx)$/.test(cmd)) {
    args.unshift(cmd)
    cmd = 'run'
  }
  if (cmd === 'tsc' || cmd === 'check') {
    if (args.includes('--engine=veyra')) {
      const files = args.filter(x => !['--engine=veyra', '--noEmit', '--json'].includes(x))
      if (files.length !== 1 || files[0].startsWith('-')) throw Error(subsetHint)
      const output =
        cmd === 'check' || args.includes('--noEmit') ? null : files[0].replace(/\.m?ts$/, '.mjs')
      return fast(files[0], output, args.includes('--json'))
    }
    const result = checkProject(cmd === 'check' ? [...args, '--noEmit'] : args)
    process.exitCode = result.status
    return
  }
  if (cmd === 'types') {
    const node = args.includes('--node')
    const files = args.filter(n => n !== '--node')
    if (!files.length || files.some(name => !name.endsWith('.vey')))
      throw Error('Provide one or more .vey modules and optionally --node.')
    return files.forEach(n => console.log(writeTypes(n, { node })))
  }
  if (cmd === 'run') {
    const input = args.shift()
    if (!input) throw Error(help)
    const root = mkdtempSync(join(tmpdir(), 'tsv-'))
    try {
      const path = join(root, 'entry.mjs')
      await buildTS(input, { outfile: path })
      const child = spawnSync(process.execPath, [path, ...args], { stdio: 'inherit' })
      if (child.error) throw child.error
      process.exitCode = child.status ?? 1
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
    return
  }
  const { input, outfile, json, strictKernels, browser, sourcemap, tsconfig } = options(cmd, args)
  if (cmd === 'fast') return fast(input, outfile, json, args.includes('--readable'))
  if (cmd === 'inspect') {
    const { kernels, skipped } = transformKernels(read(input, 'utf8'))
    if (strictKernels && skipped.length) process.exitCode = 1
    return console.log(JSON.stringify({ kernels, skipped }, null, 2))
  }
  await buildTS(input, {
    outfile: outfile || 'app.mjs',
    platform: browser ? 'browser' : 'node',
    sourcemap,
    strictKernels,
    tsconfig,
    onKernel: k => console.log(`${k.file} · ${k.name} (${k.precision}) → ${k.bytes} bytes of Wasm`),
  })
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch(e => {
    console.error(e.message)
    process.exitCode = 1
  })
