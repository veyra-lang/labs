import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync as write,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { configs, manifest } from '../tools/npm/manifests.mjs'

// Exercise the package boundaries and exact distribution allowlists without
// a registry, npm lifecycle scripts or a network-dependent test. React,
// esbuild, Vite and tsc resolve from this checkout's pinned dev dependencies.
function project(t) {
  mkdirSync('.tmp', { recursive: true })
  const root = mkdtempSync(resolve('.tmp/compile-ts-project-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const put = (name, data) => {
    const target = join(root, name)
    mkdirSync(dirname(target), { recursive: true })
    write(target, data)
  }
  put('package.json', JSON.stringify({ name: 'checkout', private: true, type: 'module' }))
  for (const id of ['veyra', 'typescript', 'vite']) {
    const pkg = manifest(configs.find(c => c.id === id))
    const path = 'node_modules/' + pkg.name
    put(path + '/package.json', JSON.stringify(pkg))
    const source = id === 'veyra' ? '.' : 'packages/' + id
    const files = id === 'veyra' ? ['src', 'compiler'] : pkg.files
    for (const file of files)
      cpSync(file === 'LICENSE' ? 'LICENSE' : join(source, file), join(root, path, file), {
        recursive: true,
      })
  }
  const node = (...args) => {
    const r = spawnSync(process.execPath, args, {
      cwd: root,
      encoding: 'utf8',
      timeout: 45000,
      maxBuffer: 2 << 20,
    })
    if (r.error) throw r.error
    return { status: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim() }
  }
  const bin = (id, ...args) => node('node_modules/@veyra-lang/typescript/' + id + '.mjs', ...args)
  const run = (...args) => bin('cli', ...args)
  const tsc = (...args) => bin('tsc', ...args)
  const hooked = (...args) => node('--import', '@veyra-lang/typescript/register', ...args)
  return { root, put, node, run, tsc, hooked }
}

function ok(output) {
  assert.equal(output.status, 0, output.stderr || output.stdout)
  return output.stdout
}

test('a Node bundle keeps application bindings separate from the CommonJS adapter', t => {
  const { put, run, node } = project(t)
  put('leaf.cjs', "module.exports = require('node:path').basename('/articles/ok')")
  put(
    'entry.ts',
    `import label from './leaf.cjs'
export const __vyCreateRequire = 40
export const require = 2
console.log(label, __vyCreateRequire + require)`,
  )
  assert.equal(ok(run('run', 'entry.ts')), 'ok 42')
  ok(run('build', 'entry.ts', '--sourcemap', '-o', 'built.mjs'))
  assert.equal(ok(node('built.mjs')), 'ok 42')
})

test('React TSX, NodeNext, regular Veyra imports, Vite and server rendering agree in an installed project', async t => {
  const { root, put, node, run, tsc, hooked } = project(t)
  put('base.json', JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }))
  put(
    'tsconfig.json',
    JSON.stringify({
      extends: './base.json',
      compilerOptions: {
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        target: 'ES2022',
        strict: true,
        allowArbitraryExtensions: true,
        verbatimModuleSyntax: true,
        noEmit: true,
        types: ['node', 'react', 'react-dom'],
      },
      include: ['*.ts', '*.tsx', '*.mts', '*.d.vey.ts'],
    }),
  )
  put('tax.vey', 'pub fn total(cents:int,rate:int=7)->int=cents+cents*rate/100\n')
  const loop = `const x=new Float32Array([33554432])
f32(x)
// @veyra size=1
export function f32(x:Float32Array){for(let i=0;i<x.length;++i){x[i]=(x[i]+1)-x[i]}}
`
  put('particle.mts', loop + 'export const value=x[0]')
  put(
    'card.tsx',
    `import tax from './tax.vey'
import {value} from './particle.mjs'
${loop}
export const card=<output>{[x[0],value,tax.total(1800)].join('/')}</output>`,
  )
  put(
    'app.tsx',
    `import { renderToStaticMarkup } from 'react-dom/server'
import { card } from './card.js'
console.log(renderToStaticMarkup(<section>{card}</section>))`,
  )
  put(
    'vite.config.ts',
    `import veyra from '@veyra-lang/vite'
import type {Kernel} from '@veyra-lang/typescript'
export default {plugins:[veyra({declarations:'node',strictKernels:true,onKernel(k: Kernel){void k.precision}})]}`,
  )
  const dts = ok(run('types', '--node', 'tax.vey'))
  assert.match(dts, /tax\.d\.vey\.ts$/)
  assert.match(read(dts, 'utf8'), /rate\?: number/)
  // An unchanged declaration must not trigger the dev server's watchers.
  utimesSync(dts, 100, 100)
  ok(run('types', '--node', 'tax.vey'))
  assert.equal(statSync(dts).mtimeMs, 100000)
  ok(run('check', '-p', 'tsconfig.json'))
  ok(tsc('--noEmit'))
  assert.equal(
    ok(tsc('--version')),
    ok(node(resolve('node_modules/typescript/bin/tsc'), '--version')),
  )
  const expected = '<section><output>0/0/1926</output></section>'
  assert.equal(ok(run('run', 'app.tsx')), expected)
  const log = ok(
    run(
      'build',
      '--strict-kernels',
      '--sourcemap',
      '--tsconfig',
      'tsconfig.json',
      'app.tsx',
      '-o',
      'dist/app.mjs',
    ),
  )
  assert.match(log, /card\.tsx/)
  assert.match(log, /particle\.mts/)
  assert.ok(existsSync(join(root, 'dist/app.mjs.map')))
  assert.equal(ok(node('dist/app.mjs')), expected)
  assert.equal(ok(hooked('app.tsx')), expected)
  ok(run('build', 'card.tsx', '--browser', '-o', 'dist/card.mjs'))
  const cardBundle = read(join(root, 'dist/card.mjs'), 'utf8')
  assert.doesNotMatch(cardBundle, /from ['"]node:module['"]/)
  assert.equal(
    ok(
      node(
        '--input-type=module',
        '-e',
        "import {card} from './dist/card.mjs'; console.log(card.props.children)",
      ),
    ),
    '0/0/1926',
  )
  // Vite must leave ?raw to the asset loader and transform both .tsx and .mts.
  put(
    'client.ts',
    `export {card} from './card.js'
import text from './tax.vey?raw'
export const raw=text`,
  )
  put(
    'vite-test.mjs',
    `import { build } from 'vite'
import veyra from '@veyra-lang/vite'
const kernels=[]
await build({
  configFile:false,plugins:[veyra({declarations:'node',onKernel:k=>kernels.push(k.name)})],
  logLevel:'silent',build:{lib:{entry:'client.ts',fileName:'card',formats:['es']},outDir:'site'}
})
const {card,raw}=await import('./site/card.js')
console.log(JSON.stringify([card.props.children,raw.startsWith('pub fn total'),kernels.sort()]))`,
  )
  assert.deepEqual(JSON.parse(ok(node('vite-test.mjs'))), ['0/0/1926', true, ['f32', 'f32']])
  const existing = join(root, 'tax.vey.d.ts')
  put('tax.vey.d.ts', '// written by hand')
  assert.match(run('types', 'tax.vey').stderr, /Refusing to overwrite/)
  assert.equal(read(existing, 'utf8'), '// written by hand')
})

test('the loader keeps real JS and declines ambiguous extension substitution', t => {
  const { put, hooked } = project(t)
  put('entry.mts', "import {source} from './value.js'; console.log(source)")
  put('value.ts', 'export const source:string="ts"')
  assert.equal(ok(hooked('entry.mts')), 'ts')
  put('value.tsx', 'export const source:string="tsx"')
  const ambiguous = hooked('entry.mts')
  assert.notEqual(ambiguous.status, 0)
  assert.match(ambiguous.stderr, /ERR_MODULE_NOT_FOUND/)
  put('value.js', 'export const source="js"')
  assert.equal(ok(hooked('entry.mts')), 'js')
  put('other.cts', 'module.exports="plain commonjs"')
  put('from-cjs.mts', "import value from './other.cts'; console.log(value)")
  assert.equal(ok(hooked('from-cjs.mts')), 'plain commonjs')
})

test('the CLI distinguishes project tsc, standalone checking, unsupported syntax and strict marker handling', async t => {
  const { root, put, run, tsc, node } = project(t)
  put(
    'count.mts',
    'export const values = new Float32Array([1, 2]); export const answer: number = values[1] + 40',
  )
  const noEmit = JSON.parse(ok(tsc('--engine=veyra', 'count.mts', '--noEmit', '--json')))
  assert.equal(noEmit.engine, 'veyra')
  assert.equal(noEmit.output, null)
  assert.ok(!existsSync(join(root, 'count.mjs')))
  const emit = JSON.parse(ok(tsc('--engine=veyra', 'count.mts', '--json')))
  assert.equal(emit.output, 'count.mjs')
  assert.equal((await import(pathToFileURL(join(root, 'count.mjs')).href)).answer, 42)
  ok(run('fast', 'count.mts', '-o', 'out/nested/count.mjs'))
  assert.ok(existsSync(join(root, 'out/nested/count.mjs')))
  assert.match(run('fast', 'count.mts', '-o', 'count.mts').stderr, /replace input/)
  assert.match(tsc('--engine=veyra', '-p', 'tsconfig.json').stderr, /one standalone/)
  assert.match(tsc('--engine=veyra', 'component.tsx').stderr, /one standalone/)
  put('unsupported.ts', 'export function id<T>(x:T){return x}')
  const outside = run('fast', '--json', 'unsupported.ts')
  assert.notEqual(outside.status, 0)
  assert.equal(JSON.parse(outside.stdout).diagnostic.code, 90001)
  put('bad.ts', '// invoice\nexport const cost:number=false')
  const bad = run('fast', 'bad.ts', '--json')
  assert.notEqual(bad.status, 0)
  const diagnostic = JSON.parse(bad.stdout).diagnostic
  assert.equal(diagnostic.line, 2)
  assert.equal(diagnostic.code, 2322)
  put(
    'tsconfig.json',
    JSON.stringify({ compilerOptions: { strict: true, skipLibCheck: true }, files: ['bad.ts'] }),
  )
  const projectCheck = run('check', '--pretty', 'false')
  const nativeCheck = node(
    resolve('node_modules/typescript/bin/tsc'),
    '--pretty',
    'false',
    '--noEmit',
  )
  assert.deepEqual(projectCheck, nativeCheck)
  assert.notEqual(projectCheck.status, 0)
  assert.ok(!existsSync(join(root, 'bad.js')))
  put(
    'loop.ts',
    `// @veyra size=1
export function wave(x:Float32Array) {for(let i=0;i<x.length;i++){ x[i]=Math.sin(x[i]) }}`,
  )
  const inspect = run('inspect', '--strict-kernels', 'loop.ts')
  assert.equal(inspect.status, 1)
  assert.match(JSON.parse(inspect.stdout).skipped[0].reason, /math/)
  assert.match(run('build', 'loop.ts', '--strict-kernels').stderr, /math/)
  assert.equal(run('build', 'loop.ts').status, 0)
  assert.match(run('build', 'loop.ts', '--typo').stderr, /Unknown option/)
  assert.match(run('build', 'loop.ts', '-o').stderr, /Missing file/)
  put('args.ts', 'console.log(process.argv.slice(2).join(","))')
  assert.equal(ok(run('run', 'args.ts', '--browser', '-o', 'report')), '--browser,-o,report')
})
