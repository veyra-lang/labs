import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, linkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { createCompiler, CompilerDiagnostic } from '../compiler/browser.mjs'
import { compileC } from '../src/native.mjs'
import { buildNative } from '../src/native-build.mjs'

const compiler = createCompiler(readFileSync(new URL('../compiler/veyrac.wasm', import.meta.url)))
const hasCC = !spawnSync('cc', ['--version']).error && !spawnSync('ar', ['-V']).error
const source = `state n=2
field data[7]{x:real,y:real}
view "Проверка \\"??/\\"" = bars(data.x)
kernel fn move(dx:real){each p in data{p.x+=dx p.y=p.x/2.0}}
pub fn прибавить(k:int=1)->int{n+=k return n}
pub fn main()->int{move(0.5) return прибавить(3)}`

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'veyra library тест '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return name => join(dir, name)
}

test('the browser native adapter contains the Veyra module and no JavaScript compiler', async () => {
  const artifact = await build({
    entryPoints: ['src/native.mjs'],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    metafile: true,
  })
  const inputs = Object.keys(artifact.metafile.inputs)
  assert.ok(inputs.includes('src/gen/compiler.mjs'))
  for (const name of inputs)
    assert.doesNotMatch(
      name,
      /tests\/reference|src\/(?:check|emit|index|parser|binary|optimize|native-.+)\.mjs$/,
    )
  const bundled = await import(
    'data:text/javascript;base64,' +
      Buffer.from(artifact.outputFiles[0].contents).toString('base64')
  )
  const fromBundle = bundled.compileC(source, { library: true, prefix: 'play_2' })
  const result = compiler.emitLibrary(source, { prefix: 'play_2' })
  assert.deepEqual(fromBundle, { ...result, manifest: compiler.copyManifest() })
  assert.equal(fromBundle.manifest.views[0].title, 'Проверка "??/"')
  assert.equal(fromBundle.manifest.library.prefix, 'play_2')
  assert.ok(fromBundle.manifest.compute[0].range.cName.startsWith('play_2_call_'))
  assert.match(fromBundle.header, /int play_2_call_u__/u)
  assert.equal(fromBundle.manifest.library.functions.length, 3)
})

test('native interface reads are single-use and a failed build invalidates the slot', () => {
  const direct = compiler.emitC(source)
  const manifest = compiler.copyManifest()
  assert.deepEqual(compileC(source), { code: direct, header: '', manifest })
  assert.equal(manifest.compute[0].range, undefined)
  assert.throws(() => compiler.copyManifest(), /immediately/)
  compiler.emitC(source, { module: true })
  const module = compiler.copyManifest()
  assert.equal(module.compute[0].range.name, '$range0')
  compiler.emitLibrary(source)
  assert.throws(() => compiler.emitC(source + '???'), CompilerDiagnostic)
  assert.throws(() => compiler.copyManifest(), /immediately/)
  const built = compileC(source, { threads: 3 })
  assert.match(built.code, /VY_LANES 3/)
  assert.equal(built.manifest.compute[0].name, 'move')
  assert.throws(() => compileC(source, { threads: 3, budget: 100 }), RangeError)
  assert.throws(() => compileC(source, { library: true, record: true }), /WebAssembly/)
  assert.throws(() => compileC(source, { library: true, prefix: 'x'.repeat(129) }), TypeError)
  assert.deepEqual(compileC(source).manifest, manifest)
})

test('multiple source files retain aliases, signed defaults and file-local diagnostics', () => {
  const first = { name: 'lib.vey', source: 'fn inc(x:int)->int=x+1\r\n' }
  const last = { name: 'run.vey', source: 'pub fn main(x:real=-0.0)->int=inc(int(x))' }
  const program = compileC([first, last], { library: true })
  assert.equal(program.manifest.functions[0].params[0].default, '-0')
  assert.throws(
    () => compileC([first, { ...last, source: '\n\npub fn main()->int=missing' }]),
    e =>
      e.code === 'V8006' && e.file === 'run.vey' && e.line === 3 && e.excerpt.endsWith('missing'),
  )
  assert.throws(() => compileC('buffer a:int[2] pub fn main(){}', { maxBytes: 7 }), {
    code: 'V8013',
  })
})

test(
  'a failed archive update preserves the previous pair and every source inode',
  { skip: !hasCC },
  t => {
    const path = temp(t),
      archive = path('part.a'),
      header = path('part.h'),
      unit = path('input.vey')
    writeFileSync(unit, source)
    const file = [{ name: unit, source }]
    buildNative(file, archive, { library: true })
    const initial = [readFileSync(archive), readFileSync(header)]
    assert.throws(() =>
      buildNative(file, archive, { library: true, prefix: 'changed', archiver: path('missing') }),
    )
    assert.deepEqual([readFileSync(archive), readFileSync(header)], initial)
    assert.throws(() => buildNative(file, unit, { emitC: true }), /replace an input/)
    linkSync(unit, path('alias.h'))
    assert.throws(() => buildNative(file, path('alias.a'), { library: true }), /replace an input/)
    assert.equal(readFileSync(unit, 'utf8'), source)
    assert.deepEqual(readdirSync(path('')).sort(), ['alias.h', 'input.vey', 'part.a', 'part.h'])
  },
)

test(
  'native metering counts words, dot-product lanes and recursion across public calls',
  { skip: !hasCC },
  t => {
    const path = temp(t)
    const src = `mask m[65] tensor a[12] tensor b[12]
 pub fn counta()->int=count(m)
 pub fn product()->real=dot(a,b)
 pub fn recurse(n:int)->int=if n>0{recurse(n-1)+1}else{0}
 pub fn safe(n:int)->int=n*3`
    for (const budget of [3, 4, 3000]) {
      buildNative(src, path('probe.a'), { library: true, budget })
      writeFileSync(
        path('host.c'),
        `#include "probe.h"
int main(void){
    vy_state *s=vy_new();
    int32_t n=77;
    float p=77;
    if(!s)return 1;
    const int32_t *fuel=vy_global(s,"$fuel");
    if(vy_call_counta(s,&n)!=${budget < 4 ? 3 : 0}||n!=${budget < 4 ? 77 : 0}||*fuel!=${Math.max(budget - 4, 0)})return 2;
    if(vy_call_product(s,&p)!=${budget < 4 ? 3 : 0}||p!=${budget < 4 ? 77 : 0}||*fuel!=${Math.max(budget - 4, 0)})return 3;
    if(vy_call_recurse(s,256,&n)!=${budget < 257 ? 3 : 9})return 4;
    if(vy_call_safe(s,14,&n)||n!=42||*fuel!=${budget - 1})return 5;
    vy_free(s);
    return 0;
}`,
      )
      execFileSync('cc', [
        '-std=c11',
        '-O2',
        path('host.c'),
        path('probe.a'),
        '-lm',
        '-o',
        path('test'),
      ])
      execFileSync(path('test'))
    }
  },
)
