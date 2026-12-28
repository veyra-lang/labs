import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  existsSync,
  symlinkSync,
  rmSync,
  unlinkSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { Graph, createBuilder, build, createProject } from '../packages/build/index.mjs'
import { projectGraph } from '../packages/build/lib/project-graph.mjs'
import { projectOptions } from '../packages/build/lib/project.mjs'
import { buildPlanner } from '../tools/builder-kernels.mjs'

const planner = read('packages/build/graph.wasm')
const temp = async fn => {
  mkdirSync('.tmp', { recursive: true })
  const root = mkdtempSync(resolve('.tmp/builder-test-'))
  try {
    return await fn(root, name => join(root, name))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
const entry = src =>
  '<!doctype html><html><body><main></main><script type=module src="' +
  src +
  '"></script></body></html>'
const execute = async result => {
  const file = join(
    result.outDir,
    result.files.find(name => name.startsWith('entry-') && name.endsWith('.js')),
  )
  return import(pathToFileURL(file).href)
}

test('checked-in Veyra planner agrees with source and releases import slots', () => {
  const result = buildPlanner({ check: true })
  assert.equal(result.bytes, planner.byteLength)
  assert.ok(result.tests >= 3)
  const graph = new Graph(planner)
  const free = graph.free
  graph.replace(2, [])
  graph.replace(3, [])
  for (let i = 0; i < 20000; i++) graph.replace(1, i % 2 ? [2, 3, 2] : [3], true)
  assert.equal(graph.edges, 2)
  assert.throws(() => graph.replace(0, []), RangeError)
  assert.throws(() => graph.replace(1, [graph.capacity + 1]), RangeError)
  assert.throws(() => graph.accept(2, 3))
  graph.drop(1)
  assert.equal(graph.free, free)
  assert.deepEqual(graph.plan([2], false).affected, [2])
})

test('the hot graph follows every reverse path and detects an unhandled cycle', () => {
  const graph = new Graph(planner)
  graph.replace(1, [2, 3], true)
  graph.replace(2, [4])
  graph.replace(3, [4])
  graph.replace(4, [])
  graph.accept(2, 4)
  assert.equal(graph.plan([4]).reason, 'entry')
  graph.accept(3)
  const plan = graph.plan([4, 4])
  assert.equal(plan.reload, false)
  assert.deepEqual(plan.order, [4, 3])
  assert.deepEqual(plan.boundaries, [
    { owner: 2, child: 4 },
    { owner: 3, child: 3 },
  ])
  graph.replace(4, [2])
  graph.replace(2, [4])
  assert.equal(graph.plan([4]).reason, 'cycle')
  assert.deepEqual(graph.plan([99]).affected, [])
})

test('Veyra computes the same affected set as a traversal over a changing source graph', () => {
  const graph = new Graph(planner)
  const links = new Map()
  let seed = 137
  function next(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 4294967296) * n)
  }
  for (let i = 1; i <= 128; i++) graph.replace(i, [])
  for (let step = 0; step < 500; step++) {
    const id = 1 + next(128)
    const deps = Array.from({ length: next(8) }, () => 1 + next(128))
    graph.replace(id, deps)
    links.set(id, deps)
    const changed = [1 + next(128), 1 + next(128)]
    const expected = new Set(changed)
    for (const n of expected)
      for (const [owner, children] of links) if (children.includes(n)) expected.add(owner)
    assert.deepEqual(new Set(graph.plan(changed, false).affected), expected)
  }
})

test('production builds support typed imports, stylesheets, assets, dynamic imports and Veyra instances', () =>
  temp(async (root, path) => {
    write(path('index.html'), entry('app.ts').replace('<main>', '<img src="logo.svg"><main>'))
    write(path('logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
    write(path('theme.css'), 'body { background:url(./logo.svg) }')
    write(path('math.vey'), 'state n=0 pub fn add(a:int)->int{ n+=a return n }')
    write(path('part.ts'), 'export const price:number=7')
    write(
      path('app.ts'),
      `import './theme.css'
    import logo from './logo.svg'
    import model, {create,add} from './math.vey'
    const {price} = await import('./part.ts')
    globalThis.builderResult = [model.add(price),add(price),create().add(2),logo]`,
    )
    const compiler = createBuilder({ root, sourcemap: true })
    try {
      const first = await compiler.rebuild()
      assert.equal(first.graph.modules, 6)
      assert.ok(first.files.some(x => x.endsWith('.map')))
      assert.equal(first.files.filter(x => x.endsWith('.svg')).length, 1)
      const markup = read(path('dist/index.html'), 'utf8')
      assert.match(markup, /^<!doctype html>/)
      assert.match(markup, /<link rel="stylesheet"/)
      assert.doesNotMatch(markup, /app\.ts|@veyra/)
      await execute(first)
      assert.deepEqual(globalThis.builderResult.slice(0, 3), [7, 14, 2])
      assert.equal(globalThis.builderResult[3], './' + first.files.find(x => x.endsWith('.svg')))
      assert.deepEqual(compiler.affected(['part.ts']), ['part.ts', 'app.ts', 'index.html'])
      assert.deepEqual((await compiler.rebuild()).written, [])
      write(path('part.ts'), 'export const price:number=8')
      const second = await compiler.rebuild()
      await execute(second)
      assert.deepEqual(globalThis.builderResult.slice(0, 3), [8, 16, 2])
      assert.ok(second.removed >= 2)
      for (const file of first.files)
        if (!second.files.includes(file)) assert.ok(!existsSync(path('dist/' + file)))
      const before = read(path('dist/index.html'), 'utf8')
      write(path('math.vey'), 'pub fn broken()->int = missing')
      await assert.rejects(compiler.rebuild(), /math\.vey:1:.*Unknown name missing/)
      assert.equal(read(path('dist/index.html'), 'utf8'), before)
      write(path('math.vey'), 'pub fn add(a:int)->int=a+1')
      const recovered = await compiler.rebuild()
      await execute(recovered)
      assert.deepEqual(globalThis.builderResult.slice(0, 3), [9, 9, 3])
    } finally {
      await compiler.close()
      delete globalThis.builderResult
    }
    await assert.rejects(compiler.rebuild(), /closed/)
  }))

test('source and output protections preserve unrelated content and reject symlink replacement', () =>
  temp(async (root, path) => {
    createProject(root)
    assert.throws(() => createProject(root), /overwrite/)
    assert.throws(() => createBuilder({ root, outDir: root }), /separate/)
    mkdirSync(path('dist'))
    write(path('dist/index.html'), 'hand edited')
    await assert.rejects(build({ root }), /overwrite/)
    assert.equal(read(path('dist/index.html'), 'utf8'), 'hand edited')
    unlinkSync(path('dist/index.html'))
    write(path('dist/custom.txt'), 'keep')
    const builder = createBuilder({ root })
    try {
      await builder.rebuild()
      write(path('dist/index.html'), 'local change')
      await assert.rejects(builder.rebuild(), /modified output/)
      assert.equal(read(path('dist/custom.txt'), 'utf8'), 'keep')
      if (process.platform !== 'win32') {
        unlinkSync(path('main.ts'))
        symlinkSync('settings.ts', path('main.ts'))
        await assert.rejects(builder.rebuild(), /symbolic link/i)
      }
    } finally {
      await builder.close()
    }
  }))

test('development graph keeps serving the previous revision on errors and relinks changed imports', () =>
  temp(async (root, path) => {
    write(path('index.html'), entry('main.ts'))
    write(path('main.ts'), "import { value } from './a.ts'; window.answer=value")
    write(path('a.ts'), 'export const value:number=6')
    const model = projectGraph(projectOptions({ root }))
    assert.equal((await model.stage(new Set())).type, 'reload')
    const previous = model.serve('/@veyra/modules/1.mjs').data
    assert.match(previous, /modules\/2.mjs\?v=1/)
    write(path('main.ts'), "import { value } from './b.ts'; window.answer=value")
    await assert.rejects(model.stage(new Set([path('main.ts')])), /Cannot resolve/)
    assert.equal(model.revision, 1)
    assert.equal(model.serve('/@veyra/modules/1.mjs').data, previous)
    write(path('b.ts'), 'export const value:number=9')
    const next = await model.stage(new Set([path('b.ts')]), true)
    assert.deepEqual(next.removed, [2])
    assert.equal(model.serve('/@veyra/modules/2.mjs'), null)
    assert.match(model.serve('/@veyra/modules/1.mjs').data, /modules\/3.mjs\?v=2/)
    assert.equal(model.serve('/b.ts'), null)
    assert.equal(model.stats.edges, 1)
    write(path('main.ts'), "import '../outside.js'")
    await assert.rejects(model.stage(new Set([path('main.ts')])), /leaves the public project tree/)
    write(path('main.ts'), "const name='./a.ts';import(name)")
    await assert.rejects(model.stage(new Set([path('main.ts')])), /string literal/)
  }))

test('the generated starter type-checks and its command produces a static site', () =>
  temp(async (root, path) => {
    const command = (...args) =>
      execFileSync(process.execPath, ['packages/build/cli.mjs', ...args], { encoding: 'utf8' })
    assert.match(command('init', root), /Created/)
    execFileSync(resolve('node_modules/.bin/tsc'), ['--project', path('tsconfig.json')])
    assert.match(command('build', root, '--out-dir', 'site'), /modules/)
    assert.ok(existsSync(path('site/index.html')))
  }))
