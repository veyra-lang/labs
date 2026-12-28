import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync as write,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder, build } from '../packages/build/index.mjs'
import { moduleLoader } from '../packages/build/lib/module-cache.mjs'
import { publish } from '../packages/build/lib/output.mjs'

const html =
  '<!doctype html><html><head><title>Scores</title></head><body><main></main><script type="module" src="./app.ts"></script></body></html>'
const fixture = t => {
  mkdirSync('.tmp', { recursive: true })
  const root = mkdtempSync(resolve('.tmp/builder-production-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = name => join(root, name)
  return { root, file, outDir: file('dist') }
}
const view = result => Object.fromEntries(result.files.map(n => [n, read(join(result.outDir, n))]))
const app = names =>
  [
    ...names.map(id => `import ${id} from './${id}.vey'`),
    "import {fee} from './fee.ts'",
    `globalThis.moduleCacheProof=[${names.map(id => id + '.read()').join(',')},fee]`,
  ].join('\n')

test('a session reuses only identical source, keeps outputs on errors, and agrees with a clean build', async t => {
  const { root, file } = fixture(t)
  write(file('index.html'), html)
  write(file('app.ts'), app(['price', 'bonus']))
  write(file('price.vey'), 'pub fn read()->int=20')
  write(file('bonus.vey'), 'pub fn read()->int=40')
  write(file('fee.ts'), 'export const fee:number=3')
  const session = createBuilder({ root })
  let id = 0
  async function check(values, compiled, reused) {
    const result = await session.rebuild()
    assert.equal(result.veyra.compiled, compiled)
    assert.equal(result.veyra.reused, reused)
    assert.ok(result.veyra.retainedBytes > 0)
    const fresh = await build({ root, outDir: 'clean' })
    assert.deepEqual(fresh.veyra, { compiled: values.length - 1, reused: 0, retainedBytes: 0 })
    assert.deepEqual(result.graph, fresh.graph)
    assert.deepEqual(view(result), view(fresh))
    const entry = result.files.find(n => n.endsWith('.js'))
    await import(pathToFileURL(join(result.outDir, entry)).href + '?call=' + ++id)
    assert.deepEqual(globalThis.moduleCacheProof, values)
    delete globalThis.moduleCacheProof
    return result
  }
  try {
    const first = await check([20, 40, 3], 2, 0)
    first.graph.inputs.length = 0
    first.graph.edges = 0
    const repeat = await check([20, 40, 3], 0, 2)
    assert.deepEqual(repeat.written, [])
    write(file('fee.ts'), 'export const fee:number=8')
    await check([20, 40, 8], 0, 2)
    const time = statSync(file('price.vey')).mtime
    write(file('price.vey'), 'pub fn read()->int=21')
    utimesSync(file('price.vey'), time, time)
    const published = await check([21, 40, 8], 1, 1)
    const before = view(published)
    write(file('price.vey'), 'pub fn read()->int=missing')
    for (let i = 0; i < 2; i++) await assert.rejects(session.rebuild(), /price\.vey:1:.*missing/)
    assert.deepEqual(view(published), before)
    assert.deepEqual(session.affected(['price.vey']), ['price.vey', 'app.ts', 'index.html'])
    write(file('price.vey'), 'pub fn read()->int=22')
    await check([22, 40, 8], 1, 1)
    write(file('app.ts'), app(['price']))
    const less = await check([22, 8], 0, 1)
    assert.ok(less.veyra.retainedBytes < repeat.veyra.retainedBytes)
    assert.deepEqual(session.affected(['bonus.vey']), [])
    write(file('app.ts'), app(['bonus', 'price']))
    await check([40, 22, 8], 1, 1)
    const batch = await Promise.all([session.rebuild(), session.rebuild()])
    assert.ok(batch.every(item => item.veyra.reused === 2 && item.veyra.compiled === 0))
  } finally {
    await session.close()
    delete globalThis.moduleCacheProof
  }
  assert.deepEqual(session.affected(['price.vey']), [])
})

test('reuse compares directed links at the same module and edge counts', async t => {
  const { root, file } = fixture(t)
  write(file('index.html'), html)
  const imports = (a, b) =>
    "import {x} from './" +
    a +
    ".ts'\nimport {x as y} from './" +
    b +
    ".ts'\nexport const total=x+y"
  write(file('a.ts'), 'export const x=5')
  write(file('b.ts'), 'export const x=7')
  write(
    file('app.ts'),
    "import {x} from './a.ts'\nimport {x as y} from './b.ts'\nimport {total} from './sum.ts'\nglobalThis.answer=x+y+total",
  )
  const session = createBuilder({ root })
  try {
    write(file('sum.ts'), imports('a', 'a'))
    const first = await session.rebuild()
    assert.ok(session.affected(['a.ts']).includes('sum.ts'))
    assert.ok(!session.affected(['b.ts']).includes('sum.ts'))
    write(file('sum.ts'), imports('b', 'b'))
    const second = await session.rebuild()
    assert.deepEqual(second.graph, first.graph)
    assert.ok(!session.affected(['a.ts']).includes('sum.ts'))
    assert.ok(session.affected(['b.ts']).includes('sum.ts'))
  } finally {
    await session.close()
  }
})

test('retained adapter strings have both a size and an entry limit', async () => {
  const loader = moduleLoader(async source => source, true)
  const inputs = {}
  loader.begin()
  for (let i = 0; i < 128; i++) {
    const name = 'node' + i
    inputs[name] = {}
    await loader.load('x', name)
  }
  await loader.load('x', 'node0')
  await loader.load('x', 'node128')
  inputs.node128 = {}
  await loader.load('x', 'node1')
  let result = loader.finish(inputs)
  assert.deepEqual([result.compiled, result.reused], [130, 1])
  loader.begin()
  const wide = 'a'.repeat(1 << 20)
  await loader.load(wide, 'node1')
  await loader.load(wide, 'node2')
  await loader.load(wide, 'node1')
  result = loader.finish(inputs)
  assert.equal(result.compiled, 3)
  assert.ok(result.retainedBytes <= 8 * 1024 * 1024)
  loader.begin()
  const huge = wide.repeat(3)
  await loader.load(huge, 'node1')
  await loader.load(huge, 'node1')
  assert.deepEqual(loader.finish(inputs), { compiled: 2, reused: 0, retainedBytes: 0 })
  loader.clear()
})

test('initial publication is one directory rename and refuses a concurrent destination', t => {
  const { root, file, outDir } = fixture(t)
  const marker = '.veyra-build.json'
  const config = { root, outDir }
  const files = new Map([
    ['index.html', 'page'],
    ['assets/logo.svg', 'image'],
  ])
  for (const name of ['../foreign', 'assets/../foreign', '.hidden', 'assets\\x', 'assets//file']) {
    const bad = new Map(files)
    bad.set(name, 'invalid')
    assert.throws(() => publish(config, bad), /output path/)
    assert.deepEqual(readdirSync(root), [])
  }
  const interrupted = {
    *[Symbol.iterator]() {
      yield ['index.html', 'proposed']
      assert.ok(!existsSync(outDir))
      mkdirSync(outDir)
      write(file('dist/index.html'), 'handwritten')
      yield ['assets/logo.svg', 'image']
    },
  }
  assert.throws(() => publish(config, interrupted), /changed during build/)
  assert.equal(read(file('dist/index.html'), 'utf8'), 'handwritten')
  assert.deepEqual(readdirSync(root), ['dist'])
  assert.deepEqual(readdirSync(outDir), ['index.html'])
  const first = file('with spaces 雪')
  assert.deepEqual(publish({ root, outDir: first }, files), {
    written: ['assets/logo.svg', 'index.html'],
    removed: 0,
  })
  assert.equal(read(join(first, 'index.html'), 'utf8'), 'page')
  assert.deepEqual(Object.keys(JSON.parse(read(join(first, marker))).files), [...files.keys()])
  assert.deepEqual(publish({ root, outDir: first }, files), { written: [], removed: 0 })
  assert.throws(() => publish({ root, outDir: root }, files), /ancestors/)
  if (process.platform !== 'win32') {
    symlinkSync(first, file('alias'))
    assert.throws(() => publish({ root, outDir: file('alias/other') }, files), /symbolic link/)
    assert.ok(!existsSync(join(first, 'other')))
  }
})
