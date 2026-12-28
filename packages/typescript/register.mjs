// Opt into local .vey, ESM TypeScript and TSX modules in a trusted process.
import { registerHooks, stripTypeScriptTypes, createRequire } from 'node:module'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { emitModule, transformKernels } from './index.mjs'

const runtime = import.meta.resolve('@veyra-lang/veyra')
const require = createRequire(import.meta.url)
const local = name => !name.replaceAll('\\', '/').includes('/node_modules/')
const entry = name => /\.(?:m?ts|tsx)$/.test(name) && !/\.d\.m?ts$/.test(name) && local(name)
const mapping = { '.js': ['.ts', '.tsx'], '.mjs': ['.mts'], '.jsx': ['.tsx'] }

function nearestConfig(name) {
  let dir = dirname(name)
  for (;;) {
    const file = join(dir, 'tsconfig.json')
    if (existsSync(file)) return file
    const parent = dirname(dir)
    if (parent === dir) return
    dir = parent
  }
}

// NodeNext projects commonly write ./lib.js in their source imports. Let the
// default resolver and earlier hooks win. Only supply a missing, unambiguous
// sibling of a local TypeScript source. Never reinterpret bare dependencies.
function resolve(specifier, context, next) {
  try {
    return next(specifier, context)
  } catch (error) {
    const parent = context.parentURL
    if (
      error.code !== 'ERR_MODULE_NOT_FOUND' ||
      !parent?.startsWith('file:') ||
      !/^\.{1,2}\//.test(specifier) ||
      !entry(fileURLToPath(parent))
    )
      throw error
    const url = new URL(specifier, parent)
    const suffix = url.pathname.match(/\.m?js$|\.jsx$/)?.[0]
    if (!suffix || !local(fileURLToPath(url))) throw error
    const files = []
    for (const extension of mapping[suffix]) {
      const candidate = new URL(url)
      candidate.pathname = url.pathname.slice(0, -suffix.length) + extension
      if (
        entry(fileURLToPath(candidate)) &&
        statSync(fileURLToPath(candidate), { throwIfNoEntry: false })?.isFile()
      )
        files.push(candidate.href)
    }
    if (files.length !== 1) throw error
    return next(files[0], context)
  }
}

function jsxModule(name, contents) {
  // Use the nearest project's JSX and jsxImportSource settings, including
  // extends. buildSync with stdin needs an explicit path to that config.
  const { buildSync } = require('esbuild')
  const result = buildSync({
    stdin: { contents, loader: 'tsx', sourcefile: name, resolveDir: dirname(name) },
    tsconfig: nearestConfig(name),
    format: 'esm',
    target: 'es2022',
    platform: 'node',
    bundle: false,
    write: false,
    sourcemap: 'inline',
    logLevel: 'silent',
  })
  return result.outputFiles[0].text
}

export function register() {
  return registerHooks({
    resolve,
    load(url, context, next) {
      if (!url.startsWith('file:') || Object.keys(context.importAttributes ?? {}).length)
        return next(url, context)
      const name = fileURLToPath(url)
      if (name.endsWith('.vey')) {
        const { code } = emitModule(readFileSync(name, 'utf8'), name, runtime)
        return { format: 'module', source: code, shortCircuit: true }
      }
      if (!entry(name) || context.format?.startsWith('commonjs')) return next(url, context)
      const tsx = name.endsWith('.tsx')
      let code = readFileSync(name, 'utf8')
      if (code.includes('// @veyra')) {
        const result = transformKernels(code)
        for (const s of result.skipped)
          console.warn(`${name}:${s.line} · Original TypeScript kept. ${s.reason}`)
        if (!tsx && !result.kernels.length) return next(url, context)
        code = result.code
      } else if (!tsx) return next(url, context)
      return {
        format: 'module',
        source: tsx ? jsxModule(name, code) : stripTypeScriptTypes(code, { mode: 'strip' }),
        shortCircuit: true,
      }
    },
  })
}
export default register()
