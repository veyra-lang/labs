// An isolated npm install, including a negative control for accidental
// imports of unrelated host modules. This never runs an npm lifecycle script.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  renameSync,
  rmSync,
  writeFileSync as write,
  lstatSync,
} from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'

const root = fileURLToPath(new URL('../..', import.meta.url))
const scratch = resolve(root, '.tmp')
mkdirSync(scratch, { recursive: true })
const dir = mkdtempSync(join(scratch, 'compile-installed-'))
const path = (...names) => join(dir, ...names)
const run = (bin, args, options = {}) =>
  execFileSync(bin, args, {
    cwd: dir,
    timeout: 180000,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  }).trim()
const npm = [
  '--offline',
  '--ignore-scripts',
  '--cache',
  path('cache'),
  '--no-audit',
  '--no-fund',
  '--no-progress',
]
try {
  const packed = JSON.parse(
    run('npm', ['pack', '--json', ...npm, '--pack-destination', dir], { cwd: root }),
  )
  assert.equal(packed.length, 1)
  for (const name of ['compiler/veyrac.wasm', 'compiler/win32.c', 'compiler/driver.c'])
    assert.ok(
      packed[0].files.some(f => f.path === name),
      'Missing packaged file ' + name,
    )
  run('npm', [
    'install',
    ...npm,
    '--package-lock=false',
    '--prefix',
    dir,
    './' + packed[0].filename,
  ])
  const installed = path('node_modules', '@veyra-lang', 'veyra')
  assert.ok(lstatSync(installed).isDirectory())
  const bundled = join(installed, 'compiler', 'veyrac.wasm')
  assert.deepEqual(read(bundled), read(resolve(root, 'compiler/veyrac.wasm')))
  // Exercise an installed starter before disabling optional host modules. The
  // starter resolves its dependencies from this fresh installation.
  const cli = path('node_modules', '.bin', 'veyra')
  const starter = path('starter')
  const project = JSON.parse(run(cli, ['new', 'starter', '--template', 'game', '--json']))
  const json = (...args) => JSON.parse(run(cli, [...args, '--json'], { cwd: starter }))
  const before = read(path('starter', 'app.wasm'))
  assert.ok(json('check', 'main.vey', '--max-bytes', '16MiB').ok)
  assert.ok(json('test', 'main.vey', '--both', '--size').ok)
  run(process.execPath, ['build.mjs'], { cwd: starter })
  assert.deepEqual(read(path('starter', 'app.wasm')), before)
  assert.equal(json('build', 'main.vey', '--fast', '-o', 'fast.wasm').compiler, 'veyrac')
  assert.equal(json('build', 'main.vey', '--fast', '-Os', '-o', 'small.wasm').compiler, 'veyrac')
  for (const name of ['fast.wasm', 'small.wasm']) {
    assert.ok(json('inspect', name).functions.some(f => f.name === 'main'))
    assert.equal(json('run', name, 'main', String(project.input)).result, project.result)
  }
  // Negative controls only affect this temporary npm installation. Neither
  // the editor parser nor the high-level runtime should load during build.
  function disable(name) {
    const entry = join(installed, 'src', name)
    assert.ok(lstatSync(entry).isFile())
    renameSync(entry, entry + '.disabled')
  }
  write(path('hello.vey'), read(join(installed, 'examples', 'hello.vey')))
  for (const name of [
    'index.mjs',
    'parser.mjs',
    'native.mjs',
    'native-build.mjs',
    'guide.mjs',
    'counterexample.mjs',
  ])
    disable(name)
  for (const [target, output] of [
    [null, 'fast-cli.wasm'],
    ['--c', 'fast-cli.c'],
    ['--native', 'fast-cli'],
  ]) {
    const report = JSON.parse(
      run(cli, [
        'build',
        'hello.vey',
        '--fast',
        '--json',
        ...(target ? [target] : []),
        '-o',
        output,
      ]),
    )
    assert.equal(report.compiler, 'veyrac')
    assert.ok(report.bytes > 0)
  }
  assert.equal(run(path('fast-cli'), ['10']), '385')
  const grid =
    'buffer height:real[6] view "Height"=heatmap(height,3,2) pub fn main()->real{height[2]=1.25 return height[2]}'
  write(path('height.vey'), grid)
  const plotted = JSON.parse(
    run(cli, ['build', 'height.vey', '--fast', '--json', '-o', 'height.wasm']),
  )
  assert.equal(plotted.compiler, 'veyrac')
  const chartModule = new WebAssembly.Module(read(path('height.wasm')))
  const [section] = WebAssembly.Module.customSections(chartModule, 'veyra')
  const [view] = JSON.parse(new TextDecoder().decode(section)).views
  assert.deepEqual(view, {
    kind: 'heatmap',
    title: 'Height',
    width: 3,
    height: 2,
    count: 6,
    channels: [{ key: 'height', label: 'height' }],
  })
  assert.equal(new WebAssembly.Instance(chartModule).exports.main(), 1.25)
  for (const flags of [[], ['--fast'], ['--size'], ['--size', '--fast']]) {
    const report = JSON.parse(
      run(cli, ['build', 'hello.vey', ...flags, '--json', '-o', 'verified.wasm']),
    )
    assert.equal(report.compiler, 'veyrac')
    const module = new WebAssembly.Module(read(path('verified.wasm')))
    assert.equal(new WebAssembly.Instance(module).exports.main(10), 385)
  }
  write(path('prices.vey'), 'const PRICE = 19')
  write(path('entry.vey'), 'pub fn main(n:int=5)->int = PRICE*n')
  run(cli, [
    'build',
    'entry.vey',
    '--with',
    'prices.vey',
    '--lib',
    '--prefix',
    'shop',
    '-o',
    'prices.a',
  ])
  assert.match(read(path('prices.h'), 'utf8'), /int shop_call_main\(/)
  write(
    path('client.c'),
    '#include "prices.h"\nint main(void){shop_state *s=shop_new();int32_t r=0;int status=shop_call_main(s,5,&r);shop_free(s);return status||r!=95;}',
  )
  run('cc', ['-std=c11', 'client.c', 'prices.a', '-lm', '-o', 'client'])
  run(path('client'), [])
  disable('cli.mjs')
  write(
    path('run.mjs'),
    `
    import {readFileSync as read,writeFileSync as write} from 'node:fs'
    import {createCompiler} from '@veyra-lang/veyra/compiler'
    const bytes=read(new URL(import.meta.resolve('@veyra-lang/veyra/veyrac.wasm')))
    const module=new WebAssembly.Module(bytes)
    if(WebAssembly.Module.imports(module).length)throw Error('Compiler should be self-contained')
    const compiler=createCompiler(module)
    const result=compiler.compile(read('hello.vey','utf8'),{metadata:true})
    if(result.engine!=='veyrac')throw Error('Unexpected compiler')
    const compiled=new WebAssembly.Module(result.bytes)
    const app=new WebAssembly.Instance(compiled)
    if(app.exports.main(10)!==385)throw Error('Unexpected answer')
    write('node.wasm',result.bytes)
  `,
  )
  run(process.execPath, ['run.mjs'])
  assert.deepEqual(read(path('fast-cli.wasm')), read(path('node.wasm')))
  const bootstrap = run(path('node_modules', '.bin', 'veyra-boot'), ['--out', 'bin'])
  assert.match(bootstrap, /packaged-wasm/)
  const receipt = JSON.parse(read(path('bin', 'veyrac-build.json')))
  assert.equal(receipt.seed, 'packaged-wasm')
  assert.deepEqual(read(path('bin', 'veyrac.wasm')), read(bundled))
  const veyrac = path('bin', 'veyrac')
  run(veyrac, ['build', 'hello.vey', '--metadata', '-o', 'standalone.wasm'], { env: { PATH: '' } })
  assert.deepEqual(read(path('standalone.wasm')), read(path('node.wasm')))
  run(veyrac, ['build', 'height.vey', '--metadata', '-o', 'standalone-grid.wasm'], {
    env: { PATH: '' },
  })
  assert.deepEqual(read(path('height.wasm')), read(path('standalone-grid.wasm')))
  run(veyrac, ['build', 'hello.vey', '--c', '-o', 'standalone.c'])
  assert.deepEqual(read(path('standalone.c')), read(path('fast-cli.c')))
  run(veyrac, ['build', 'hello.vey', '--native', '-o', 'hello'])
  assert.equal(run(path('hello'), ['10']), '385')
  console.log(
    'Offline npm install',
    packed[0].id,
    '· package builds, a C library, native execution and no-PATH Wasm output verified.',
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
