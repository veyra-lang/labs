import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
  unlinkSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { instantiate, compile } from '../src/index.mjs'
import { createCompiler } from '../compiler/browser.mjs'
import { markupCheck } from '../bench/builder/markup-check.mjs'
import { exercise } from '../bench/compile/corpus.mjs'
import { markup } from '../packages/build/lib/markup.mjs'
import { readHtml, writeHtml } from '../packages/build/lib/html.mjs'
import { projectOptions } from '../packages/build/lib/project.mjs'
import { projectGraph } from '../packages/build/lib/project-graph.mjs'
import { build, createBuilder } from '../packages/build/index.mjs'

const page = body =>
  '<!doctype html><html><head><title>Results</title></head><body>\n' + body + '\n</body></html>'
const entry = '<script type="module" src="./main.js"></script>'
function local(t, html) {
  mkdirSync('.tmp', { recursive: true })
  const root = mkdtempSync(resolve('.tmp/builder-markup-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = name => join(root, name)
  write(file('index.html'), html)
  return { root, file, config: projectOptions({ root }) }
}

test('the checked scanner preserves UTF-16 offsets and delegates ambiguous or oversized pages', () => {
  const { all, accepted, delegated } = markupCheck(2000)
  assert.ok(accepted > 300 && delegated > 900)
  assert.equal(accepted + delegated, all)
  const path = 'packages/build/markup.vey'
  const source = read(path, 'utf8')
  const direct = createCompiler(read('compiler/veyrac.wasm'))
  const packed = read('packages/build/markup.wasm')
  assert.ok(packed.equals(direct.compile(source).bytes))
  for (const result of [
    compile(source),
    compile(source, { optimize: false }),
    direct.compile(source, { metadata: true }),
  ]) {
    const vm = instantiate(result)
    assert.equal(exercise(path, vm, result.bytes), 30)
    assert.equal(vm.call('scan', -1), -1)
    assert.equal(vm.call('scan', 0), -1)
  }
})

test('the full parser and the strict scanner share URL edits, validation and diagnostics', async t => {
  const { file, config } = local(t, '')
  const img = `<img alt="🚲" src = './logo.svg'>`
  const source = page('<main><h1>Привет</h1>' + img + '</main>\n' + entry)
  write(file('logo.svg'), '<svg/>')
  write(file('main.ts'), 'export const price:number=3')
  for (const fallback of [false, true]) {
    const html = fallback ? source.replace('<body>', '<body><!-- FAQ -->') : source
    assert.equal(Boolean(markup(html)), !fallback)
    write(config.index, html)
    const doc = await readHtml(config)
    assert.deepEqual(
      doc.references.map(r => [r.kind, r.name]),
      [
        ['asset', 'logo.svg'],
        ['script', 'main.ts'],
      ],
    )
    const result = writeHtml(doc, ref => ({ url: './out/' + ref.name }), 'New')
    assert.equal(
      result,
      html
        .replace(`src = './logo.svg'`, `src="./out/logo.svg"`)
        .replace('./main.js', './out/main.ts')
        .replace('</head>', 'New\n</head>'),
    )
    for (const [bad, message] of [
      [entry.replace('./main.js', '../out.js'), /leaves the public project tree/],
      [entry.replace('./main.js', './missing.js'), /Cannot resolve/],
      [entry.replace('type="module"', 'type="text"'), /Local scripts/],
      [entry.replace('./main.js', './logo.svg'), /module script/],
      [entry.replace('./main.js', './main.js#v1'), /plain file path/],
      [entry.replace('src=', 'srcset=') + entry, /Move this module/],
      [img.replace(' src ', ' srcset ') + entry, /single local src/],
    ]) {
      const wrong = html.replace(entry, bad)
      assert.equal(Boolean(markup(wrong)), !fallback)
      write(config.index, wrong)
      await assert.rejects(
        () => readHtml(config),
        error => {
          assert.match(error.message, message)
          assert.equal(error.file, 'index.html')
          assert.equal(error.line, 3)
          assert.equal(error.excerpt, bad)
          return true
        },
      )
    }
  }
  write(config.index, page('<base href="/">\n' + entry))
  await assert.rejects(() => readHtml(config), /Remove the base element/)
  write(config.index, page('<script type=module src="./main&#46;js"></script>'))
  assert.equal((await readHtml(config)).references[0].name, 'main.ts')
})

test('a new or removed entry can change resolution without changing index.html', async t => {
  const { file, root, config } = local(t, page(entry))
  write(file('main.ts'), 'globalThis.resolved = "typed"')
  const retained = createBuilder({ root })
  const model = projectGraph(config)
  try {
    for (const [step, expected] of ['main.ts', 'main.js', 'main.ts'].entries()) {
      if (step === 1) write(file('main.js'), 'globalThis.resolved = "plain"')
      if (step === 2) unlinkSync(file('main.js'))
      const result = await retained.rebuild()
      assert.deepEqual(result.graph.inputs, ['index.html', expected])
      const js = result.files.find(n => n.endsWith('.js'))
      assert.match(read(join(result.outDir, js), 'utf8'), step === 1 ? /plain/ : /typed/)
      const fresh = await build({ root, outDir: 'fresh' })
      assert.deepEqual(fresh.graph, result.graph)
      assert.deepEqual(fresh.files, result.files)
      const update = await model.stage(new Set([file('main.js')]))
      assert.equal(update.type, 'reload')
      assert.deepEqual(model.stats.inputs, [expected])
      assert.ok(model.files.has(file('main.js')))
    }
    unlinkSync(file('main.ts'))
    await assert.rejects(retained.rebuild(), error => {
      assert.equal(error.diagnostic.file, 'index.html')
      assert.equal(error.diagnostic.line, 2)
      assert.equal(error.diagnostic.column, entry.indexOf('src') + 1)
      return true
    })
  } finally {
    await retained.close()
  }
})

test('development re-resolves earlier module candidates and retains the last valid graph', async t => {
  const { file, config } = local(t, page(entry))
  write(file('main.js'), "import {rate} from './rates'\nglobalThis.answer=rate")
  write(file('rates.ts'), 'export const rate:number=3')
  const model = projectGraph(config)
  const stage = async changed => model.stage(new Set(changed.map(file)))
  assert.equal((await stage([])).type, 'reload')
  assert.deepEqual(model.stats.inputs, ['main.js', 'rates.ts'])
  assert.ok(model.files.has(file('rates.js')))
  mkdirSync(file('rates'))
  write(file('rates/index.js'), 'export const rate=4')
  await stage(['rates'])
  assert.deepEqual(model.stats.inputs, ['main.js', 'rates.ts'])
  unlinkSync(file('rates.ts'))
  await stage(['rates.ts'])
  assert.deepEqual(model.stats.inputs, ['main.js', 'rates/index.js'])
  const revision = model.revision
  write(file('rates.js'), 'export const rate=')
  await assert.rejects(stage(['rates.js']))
  assert.equal(model.revision, revision)
  assert.deepEqual(model.stats.inputs, ['main.js', 'rates/index.js'])
  write(file('rates.js'), 'export const rate=5')
  await stage(['rates.js'])
  assert.deepEqual(model.stats.inputs, ['main.js', 'rates.js'])
  unlinkSync(file('rates.js'))
  await stage(['rates.js'])
  assert.deepEqual(model.stats.inputs, ['main.js', 'rates/index.js'])
  write(file('rates.ts'), 'export const rate:number=3')
  unlinkSync(file('rates/index.js'))
  await stage(['rates/index.js'])
  assert.deepEqual(model.stats.inputs, ['main.js', 'rates.ts'])
})

test('local TypeScript substitutions and folder imports resolve to the same module as production', async t => {
  const { root, config, file } = local(t, page(entry))
  const files = [
    'auth.ts',
    'auth/index.js',
    'rate.mts',
    'video.tsx',
    'price.test.ts',
    'code.ts',
    'code.js.ts',
    'icon.jsx',
    'icon.tsx',
    'news.ts',
    'news.tsx',
  ]
  mkdirSync(file('auth'))
  for (const name of files) write(file(name), 'export const selected=' + JSON.stringify(name))
  const imports = [
    ['auth', 'auth.ts'],
    ['auth/', 'auth/index.js'],
    ['rate.mjs', 'rate.mts'],
    ['video.jsx', 'video.tsx'],
    ['price.test', 'price.test.ts'],
    ['code.js', 'code.js.ts'],
    ['icon.jsx', 'icon.jsx'],
    ['news.jsx', 'news.ts'],
  ]
  for (const [request, expected] of imports) {
    write(file('main.js'), "import {selected} from './" + request + "'\nexport {selected}")
    const model = projectGraph(config)
    await model.stage(new Set())
    assert.deepEqual(model.stats.inputs, ['main.js', expected], request)
    const result = await build({ root })
    const output = result.files.find(n => n.endsWith('.js'))
    const module = await import(pathToFileURL(join(result.outDir, output)).href)
    assert.equal(module.selected, expected, request)
  }
})
