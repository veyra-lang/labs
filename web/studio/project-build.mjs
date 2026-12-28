// The two Studio archives carry their own compiler sources. A user can
// inspect the implementation and test the edited game before npm install.
import { build } from 'esbuild'
import { init, parse } from 'es-module-lexer'
import { strFromU8, strToU8 } from 'fflate'
import { readFileSync as read, lstatSync, readdirSync } from 'node:fs'
import ts from 'typescript-compat'
import { engineFiles } from '../../tools/engine-files.mjs'

await init
const json = data => strToU8(JSON.stringify(data, null, 2) + '\n')
const local = 'vendor/veyra/'
const rounded = 'three/addons/geometries/RoundedBoxGeometry.js'
const aliases = new Map([
  ['@veyra-lang/veyra', '#veyra'],
  ['@veyra-lang/veyra/trace', '#veyra/trace'],
  ['@veyra-lang/veyra/review', '#veyra/review'],
  ['@veyra-lang/veyra/native', '#veyra/native'],
  ['fflate', '#fflate'],
  ['three', '#three'],
  [rounded, '#rounded-box'],
])

function compiler(files, pkg) {
  function copy(path) {
    if (!lstatSync(path).isFile()) throw Error('Expected a regular compiler input ' + path)
    files[local + path] = read(path)
  }
  // Keep the command line, its bundled starters and the Wasm compiler.
  // Exclude the standalone compiler's own build system and native toolchain.
  for (const path of ['src', 'src/gen', 'src/standard', 'src/starter', 'examples/seeds']) {
    if (!lstatSync(path).isDirectory()) throw Error('Expected a compiler directory ' + path)
    for (const name of readdirSync(path).sort())
      if (/^[A-Za-z0-9_-]+\.(?:mjs|d\.mts|vey)$/.test(name)) copy(path + '/' + name)
  }
  for (const file of [
    'LICENSE',
    'compiler/browser.mjs',
    'compiler/browser.d.mts',
    'compiler/veyrac.wasm',
  ])
    copy(file)
  const { name, version, engines, license, type, exports } = pkg
  files[local + 'package.json'] = json({
    name,
    version,
    engines,
    license,
    type,
    exports,
    private: true,
    bin: { veyra: './src/cli.mjs' },
  })
}

// Collect only the library exports the headless engine needs. Rendering a
// browser page after a host edit still uses the normal installed libraries.
function collect(libraries, file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  for (const node of tree.statements) {
    if (!ts.isImportDeclaration(node)) continue
    const name = node.moduleSpecifier.text
    if (name.startsWith('.') || name.startsWith('node:') || name.startsWith('@veyra-lang/'))
      continue
    const bindings = node.importClause?.namedBindings
    if (!aliases.has(name) || !bindings || node.importClause.name)
      throw Error('Unsupported runtime import in ' + file + ': ' + name)
    if (!libraries.has(name)) libraries.set(name, new Set())
    const keys = libraries.get(name)
    if (ts.isNamedImports(bindings)) {
      for (const id of bindings.elements) keys.add((id.propertyName ?? id.name).text)
    } else {
      const visit = part => {
        if (part === bindings) return
        if (ts.isIdentifier(part) && part.text === bindings.name.text) {
          const member = part.parent
          if (!ts.isPropertyAccessExpression(member) || member.expression !== part)
            throw Error('Use a static library member in ' + file)
          keys.add(member.name.text)
        }
        ts.forEachChild(part, visit)
      }
      visit(tree)
    }
  }
}

async function platform(stage) {
  const entries = ['runtime.mjs', 'play/index.mjs', 'assets/index.mjs']
  if (stage) entries.push('mesh/index.mjs')
  const libraries = new Map()
  for (const [file, source] of engineFiles(entries)) collect(libraries, file, source)
  const dependencies = [...libraries].map(
    ([id, names]) => 'export {' + [...names].sort().join(',') + '} from ' + JSON.stringify(id),
  )
  const bundle = await build({
    stdin: { contents: dependencies.join('\n'), resolveDir: process.cwd() },
    banner: { js: '// Geometry and compression for local builds. See CREDITS.txt for licences.' },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    minify: true,
    target: 'es2022',
    write: false,
    legalComments: 'none',
  })
  return bundle.outputFiles[0].contents
}

export async function projectTools(files, config, stage) {
  // Only rewrite module specifiers in the exported host. Never transform a
  // user script, a code example or one of the source strings inside it.
  for (const [path, bytes] of Object.entries(files)) {
    if (path !== 'build.mjs' && !(path.startsWith('engine/') && path.endsWith('.mjs'))) continue
    let text = strFromU8(bytes)
    for (const { specifier, start, end, type } of parse(text)[0].reverse()) {
      if (type !== 'static' || !aliases.has(specifier)) continue
      text = text.slice(0, start) + aliases.get(specifier) + text.slice(end)
    }
    files[path] = strToU8(text)
  }
  compiler(files, config)
  files['vendor/platform.mjs'] = await platform(stage)
  files['build-support.mjs'] = read('web/studio/build-support.mjs')
  const shared = name => ({ node: './vendor/platform.mjs', default: name })
  const { esbuild, fflate, three } = config.devDependencies
  files['package.json'] = json({
    name: stage ? 'veyra-game' : 'studio-project',
    private: true,
    type: 'module',
    engines: config.engines,
    scripts: {
      test: 'node build.mjs --test',
      preview: 'node build.mjs --preview',
      build: 'node build.mjs',
      'build:desktop': 'node build.mjs --desktop',
    },
    imports: {
      '#veyra': './vendor/veyra/src/index.mjs',
      '#veyra/*': './vendor/veyra/src/*.mjs',
      '#fflate': shared('fflate'),
      '#three': shared('three'),
      ...(stage ? { '#rounded-box': shared(rounded) } : {}),
    },
    dependencies: { '@veyra-lang/veyra': 'file:vendor/veyra', three, fflate },
    devDependencies: { esbuild },
  })
}
