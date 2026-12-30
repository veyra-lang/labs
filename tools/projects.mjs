// Produce one runnable project per gallery entry. Follow module imports,
// keeping the same paths and authored resources as the source tree. No git
// checkout, environment file or local dependency directory is copied.
import { init, parse } from 'es-module-lexer'
import { zipSync, strToU8 } from 'fflate'
import ts from 'typescript-compat'
import { format } from 'prettier'
import {
  readFileSync as read,
  writeFileSync as write,
  existsSync,
  mkdirSync,
  lstatSync,
  readdirSync as ls,
} from 'node:fs'
import { relative, dirname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile, instantiate, version } from '../src/index.mjs'
import { catalog } from '../gallery/catalog.mjs'
import { studyPanel } from '../gallery/localize.mjs'
import { notes } from '../gallery/notes.mjs'
import { studies } from '../gallery/studies.mjs'
import { cases, workload } from './lib/demo-work.mjs'
import { edit, readme } from './kit/readme.mjs'
import { galleryPaths } from './lib/gallery-source.mjs'
import { protect } from './policy.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
const text = path => read(join(root, path), 'utf8')
const config = JSON.parse(text('package.json'))
const packages = JSON.parse(text('package-lock.json')).packages
const portable = path => path.split(sep).join('/')
const home = 'https://veyra-lang.github.io/veyra/'
const encode = strToU8
const json = obj => JSON.stringify(obj, null, 2) + '\n'
const workshop = {
  id: 'workshop',
  name: 'The Veyra Workshop',
  pitch:
    'Inspect the same data in a Veyra kernel, a JavaScript wrapper and an interactive browser view.',
  url: 'workshop/',
}
const relay = {
  id: 'relay',
  name: 'Signal Lab and Veyra Rooms',
  pitch:
    'Compare three RPC services and build a small room with a host in the browser or a WebSocket process.',
  url: 'rpc/',
}

function exerciseCode(id) {
  const source = text('tools/lib/demo-work.mjs')
  const syntax = ts.createSourceFile(
    'demo-work.mjs',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  )
  const fn = syntax.statements.find(s => ts.isFunctionDeclaration(s) && s.name.text === 'workload')
  const cases = fn.body.statements.find(ts.isSwitchStatement).caseBlock.clauses
  const i = cases.findIndex(c => c.expression?.text === id)
  if (i < 0) throw Error('Missing workload ' + id)
  const statements = cases.slice(i).find(c => c.statements.length).statements
  const code = statements.map(node => node.getText(syntax)).join('\n')
  return format('export function work(vm){const {exports:e,arrays:a}=vm\n' + code + '\n}', {
    ...config.prettier,
    parser: 'babel',
  })
}
const checksFor = folder =>
  ls(folder)
    .filter(n => n.endsWith('.vey'))
    .sort()
    .map(n => [folder + '/' + n])
const bundleCache = new Map()
function readModule(path) {
  if (bundleCache.has(path)) return bundleCache.get(path)
  if (
    !/^[A-Za-z0-9._/-]+$/.test(path) ||
    path.split('/').some(s => !s || s.startsWith('.') || s === 'node_modules') ||
    !/^(?:game|gallery|bench|brand|web|examples|packages|src|tools|manual|results|docs)\/|^(?:THIRD_PARTY\.md|LICENSE)$/.test(
      path,
    )
  )
    throw Error('Unexpected project path ' + path)
  const full = join(root, path)
  if (!lstatSync(full).isFile()) throw Error('Expected regular file ' + path)
  // Downloaded projects expose the local package at src/. The compiler
  // therefore lives in src/compiler/ rather than beside the src/ folder.
  // Change only these two references, before following their imports.
  let bytes = read(full)
  if (path === 'src/compiler-instance.mjs')
    bytes = Buffer.from(
      bytes.toString().replace("'../compiler/browser.mjs'", "'@veyra-lang/veyra/compiler'"),
    )
  if (path === 'src/agent-context.mjs')
    bytes = Buffer.from(
      bytes.toString().replace("'../compiler/veyrac.wasm'", "'./compiler/veyrac.wasm'"),
    )
  let links = []
  if (path.endsWith('.mjs'))
    links = parse(bytes.toString())[0]
      .map(l => l.specifier)
      .filter(Boolean)
  const result = { bytes, links }
  bundleCache.set(path, result)
  return result
}
function linked(page, path) {
  const pieces = page.split(/(<script\b[^>]*>[\s\S]*?<\/script\s*>)/gi)
  return pieces
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/(<a\b[^>]*\shref=")(\.\.\/[^"]*)"/gi, (all, open, target) => {
            if (/^(\.\.\/)+(?:assets|workshop|LICENSE.txt)/.test(target)) return all
            if (path === 'network/positions/index.html' && target === '../index.html') return all
            if (
              (path === 'network/index.html' || path === 'd/link/index.html') &&
              /^(\.\.\/)+(?:network|d\/link)\//.test(target)
            )
              return all
            return open + new URL(target, home + path).href + '"'
          }),
    )
    .join('')
}
async function project(meta) {
  const id = meta.id,
    flight = id === 'play'
  const kind = id === 'relay' || id === 'workshop' ? id : flight ? 'flight' : 'gallery'
  const dir = flight ? 'game' : 'gallery/' + id
  const files = Object.create(null),
    devDependencies = {}
  let local = false
  const pin = dep => {
    const v = config.devDependencies[dep] ?? packages['node_modules/' + dep]?.version
    if (!v) throw Error('Unpinned package ' + dep)
    devDependencies[dep] = v
  }
  function include(path) {
    path = portable(normalize(path))
    if (Object.hasOwn(files, path)) return
    const { bytes, links } = readModule(path)
    files[path] = bytes
    for (const spec of links) {
      if (spec.startsWith('node:')) continue
      if (spec.startsWith('.')) include(join(dirname(path), spec))
      else if (spec === '@veyra-lang/veyra/compiler') {
        local = true
        for (const leaf of ['browser.mjs', 'veyrac.wasm']) {
          files['src/compiler/' + leaf] = read(join(root, 'compiler', leaf))
        }
      } else if (spec === '@veyra-lang/veyra/shader-tree') {
        local = true
        include('src/shader-tree.mjs')
      } else if (spec === '@veyra-lang/veyra/review') {
        local = true
        include('src/review.mjs')
      } else if (spec === '@veyra-lang/veyra') {
        local = true
        include('src/index.mjs')
      } else
        pin(
          spec
            .split('/')
            .slice(0, spec.startsWith('@') ? 2 : 1)
            .join('/'),
        )
    }
  }
  function all(folder, pattern) {
    for (const part of ls(folder, { recursive: true }).sort()) {
      if (pattern.test(part)) include(folder + '/' + part)
    }
  }
  all('src/starter', /\.(?:mjs|vey)$/)
  all('examples/seeds', /\.vey$/)
  const sources = []
  const list = (path, why) => sources.push({ path, why })
  const entry = meta.url + 'index.html'
  const info = { id, kind, title: meta.name, entry, description: meta.pitch, inputs: [] }
  for (const name of [
    'LICENSE',
    'THIRD_PARTY.md',
    'tools/serve.mjs',
    'brand/mark.svg',
    'brand/sails.vey',
    'web/site/term-help.css',
    'tools/build.mjs',
    'src/cli.mjs',
    // A worker URL is not an ES module import.
    'src/agent-worker.mjs',
  ])
    include(name)
  for (const font of ['manrope', 'ibm-plex-mono']) pin('@fontsource/' + font)
  files['project.mjs'] = encode(text('tools/kit/run.mjs'))
  if (kind === 'gallery' || kind === 'flight') {
    info.inputs = [
      flight
        ? ['profile', 'flight', 'bridge', 'bot'].map(k => 'game/' + k + '.vey')
        : // The extension is appended by the build, so no import leads to it.
          galleryPaths(id),
    ]
    for (const path of info.inputs[0]) include(path)
    const inputs = info.inputs[0].map(path => ({ name: path, source: text(path) }))
    const result = workload(id, instantiate(compile(inputs)))()
    if (!Number.isFinite(result)) throw Error('No numeric check for ' + id)
    const [operation, unit] = cases[id]
    info.exercise = { operation, unit, expected: result }
    files['exercise.mjs'] = encode(await exerciseCode(id))
    if (!edit(id)) throw Error('Missing first edit for ' + id)
    const [key] = studies[id]
    if (flight) {
      for (const path of [
        'game/index.html',
        'game/ui.css',
        'gallery/passport.css',
        'game/main.mjs',
        'game/work.mjs',
        'bench/kernels.rs',
        'bench/kernels.cpp',
      ])
        include(path)
      pin('@fontsource/russo-one')
      list('game/profile.vey', 'Editable flight constants')
      list('game/flight.vey', 'Flight physics and checkpoint rules')
      list('game/bot.vey', 'Autopilot decisions')
      list('game/main.mjs', 'Keyboard, touch and the frame loop')
      list('game/world.mjs', 'Veyra scene, lights and camera')
      list('game/index.html', 'Controls and lab')
      list('game/ui.css', 'Responsive interface')
    } else {
      info.meta = meta
      info.notes = studyPanel(id)
      for (const file of [
        'tools/gallery-entry.mjs',
        'gallery/shell.mjs',
        'gallery/shell.css',
        'gallery/passport.css',
        'gallery/shell.html',
        dir + '/view.mjs',
      ])
        include(file)
      pin('@fontsource/' + meta.face)
      if (existsSync(dir + '/style.css')) include(dir + '/style.css')
      if (['bulb', 'coral'].includes(id)) include('tools/fractal-compiler.mjs')
      if (id === 'islands') {
        const raster = dir + '/raster.vey'
        include(raster)
        info.inputs.push([raster])
        list(raster, 'Software 3D rendering for the shattering islands')
      }
      if (id === 'bridge') {
        include('tools/bridge-source.mjs')
        include(dir + '/puzzle.vey')
        all('packages/engine/physics', /\.(?:vey|mjs|mts)$/)
        list(dir + '/puzzle.vey', 'Editable bridge plans and train rules')
        list('packages/engine/physics/physics.vey', 'Particles, joints and collisions')
        list('tools/bridge-source.mjs', 'Combine the simulation with the game')
      }
      list(dir + '/sim.vey', id === 'bridge' ? 'Combined Veyra program' : key)
      if (files[dir + '/extension.vey'])
        list(dir + '/extension.vey', 'Campaign, daily and endless rules')
      list(dir + '/view.mjs', 'Rendering, input and events')
      if (existsSync(dir + '/style.css'))
        list(dir + '/style.css', 'Appearance and responsive layout')
      list('gallery/shell.html', 'Controls and source dialog')
      list('gallery/shell.mjs', 'WebAssembly loading and frame loop')
      if (files['gallery/paint.mjs']) list('gallery/paint.mjs', 'Drawing and file helpers')
      if (id === 'link') {
        include('docs/d/link/probe.bin')
        include('tools/npm/release.json')
        include('web/site/site.css')
        include('web/site/header.mjs')
        include('manual/network.md')
        include('examples/prediction.vey')
        all('examples/positions', /\.(?:mjs|css|html|vey|c|md)$/)
        all('docs/network/positions', /\.(?:js|vey|wasm)$/)
        files['docs/network/positions/index.html'] = encode(
          linked(text('docs/network/positions/index.html'), 'network/positions/index.html'),
        )
        all('web/network', /\.(?:mjs|css)$/)
        all(
          'docs/assets',
          /^(?:site\.js|site\.css|fonts\.txt|mark\.svg|[a-z-]+-latin-\d+-normal\.woff2)$/,
        )
        include('docs/LICENSE.txt')
        pin('@fontsource/literata')
        files['docs/network/index.html'] = encode(
          linked(text('docs/network/index.html'), 'network/index.html'),
        )
        info.inputs.push(['examples/prediction.vey'], ['examples/positions/snapshot.vey'])
        list('examples/positions/snapshot.vey', 'Pack player positions and input flags in a worker')
        list('examples/prediction.vey', 'Movement prediction, input history and corrections')
        list('web/network/player.mjs', 'Inspect missed replies and replay a flight')
        list('web/network/style.css', 'Flight controls and packet diagram')
      }
    }
    if (files['packages/engine/render/index.mjs']) {
      const render = 'packages/engine/render'
      info.renderer = true
      include('tools/render-program.mjs')
      include('tools/render-shapes.mjs')
      // The graphics modules import the compiled geometry and matrix kernels.
      // Include the editable programs alongside their generated byte modules.
      for (const file of ls(render)
        .filter(s => s.endsWith('.vey'))
        .sort()) {
        const path = render + '/' + file
        include(path)
      }
      list(render + '/index.mjs', 'Scene, geometry and rendering APIs')
      if (files['gallery/colored-batch.mjs'])
        list('gallery/colored-batch.mjs', 'Combine painted geometry in one draw')
      if (files['packages/engine/terrain.mjs'])
        list('packages/engine/terrain.mjs', 'Rebuild edited terrain and export a binary model')
    }
    for (const path of Object.keys(files).sort()) {
      if (!path.startsWith(dir + '/') || sources.some(s => s.path === path)) continue
      if (path.includes('/gen/')) continue
      const type = path.split('.').at(-1)
      list(
        path,
        type === 'mjs' ? 'Application module' : type === 'vey' ? 'Veyra module' : 'Source asset',
      )
    }
    info.firstChange = edit(id)
    info.operations = notes[id]?.operations ?? studies[id]?.[0]
    files['docs/' + entry] = encode(linked(read('docs/' + entry, 'utf8'), entry))
  } else if (kind === 'relay') {
    include('web/relay/build.mjs')
    all('web/relay', /\.(?:mjs|css|html)$/)
    all('packages/relay', /\.(?:mjs|vey|md|mts|gz)$/)
    include('manual/relay.md')
    include('results/relay.json')
    pin('@fontsource/unbounded')
    info.inputs = checksFor('packages/relay/kernels')
    for (const kind of ['rpc', 'meet'])
      files['docs/' + kind + '/index.html'] = encode(
        linked(text('docs/' + kind + '/index.html'), kind + '/index.html'),
      )
  } else {
    include('tools/npm/release.json')
    include('tools/kernels.mjs')
    include('web/site/site.css')
    include('web/site/header.mjs')
    include('manual/tools.md')
    include('results/workshop.json')
    include('docs/benchmarks/workshop.json')
    all('web/workshop', /\.(?:mjs|css)$/)
    all('packages/tools', /\.(?:vey|mjs|mts|md)$/)
    all('packages/react', /\.(?:vey|mjs|mts|md)$/)
    all(
      'docs/assets',
      /^(?:site\.js|site\.css|fonts\.txt|mark\.svg|[a-z-]+-latin-\d+-normal\.woff2)$/,
    )
    include('docs/LICENSE.txt')
    all('docs/workshop', /\.(?:txt|html|js)$/)
    for (const path of Object.keys(files))
      if (path.startsWith('docs/workshop/') && path.endsWith('.html'))
        files[path] = encode(linked(files[path].toString(), path.slice(5)))
    pin('@fontsource/literata')
    pin('scheduler')
    info.inputs = [...checksFor('packages/tools/kernels'), ...checksFor('packages/react/kernels')]
  }
  if (files['tools/npm/native-status.mjs']) {
    // Registry checks use a data file, so an import walk misses this dependency.
    const { kit } = JSON.parse(text('tools/npm/release.json'))
    include('tools/npm/release.json')
    include('tools/native-npm/releases/' + kit + '/packages.json')
  }
  if (!info.firstChange)
    info.firstChange =
      id === 'relay'
        ? 'Change the admission rule for the last available seat, then try two simultaneous arrivals. Check that the host and guest agree.'
        : 'Add one edge case to the selected tool. Check its output in the view and verify the corresponding exported data.'
  info.references = info.inputs.map((paths, i) => {
    const dest = info.inputs.length === 1 ? 'reference.vey' : 'reference/module-' + (i + 1) + '.vey'
    files[dest] = encode(paths.map(p => text(p)).join('\n'))
    return dest
  })
  if (local) {
    files['src/package.json'] = encode(
      json({
        name: '@veyra-lang/veyra',
        private: true,
        type: 'module',
        version,
        exports: {
          '.': './index.mjs',
          './review': './review.mjs',
          './shader-tree': './shader-tree.mjs',
          './context': './agent-context.mjs',
          './compiler': './compiler/browser.mjs',
          './veyrac.wasm': './compiler/veyrac.wasm',
        },
      }),
    )
    devDependencies['@veyra-lang/veyra'] = 'file:./src'
  }
  const manifest = {
    name: 'veyra-' + id,
    private: true,
    version,
    type: 'module',
    engines: config.engines,
    scripts: {
      start: 'node tools/serve.mjs',
      review: 'node project.mjs review',
      test: 'node project.mjs test',
      build: 'node project.mjs build',
      ...(id === 'relay' ? { server: 'node packages/relay/cli.mjs serve' } : {}),
    },
    devDependencies,
  }
  files['package.json'] = encode(json(manifest))
  files['project.json'] = encode(json(info))
  const pages =
    kind === 'relay'
      ? [
          ['rpc/index.html', 'Signal Lab'],
          ['meet/index.html', 'Veyra Rooms'],
        ]
      : id === 'link'
        ? [
            [entry, meta.name],
            ['network/index.html', 'The missing reply'],
            ['network/positions/index.html', 'Five bytes per player'],
          ]
        : [[entry, meta.name]]
  const links = pages
    .map(([href, name]) => '<p><a href="' + href + '">' + name + '</a></p>')
    .join('')
  const redirect =
    pages.length === 1 ? '<meta http-equiv="refresh" content="0;url=' + entry + '">' : ''
  files['docs/index.html'] = encode(
    protect(
      '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
        redirect +
        '<meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
        meta.name +
        '</title><style>body{background:#f8f6ef;color:#171a18;max-width:760px;margin:12vh auto;padding:24px;font:18px system-ui}a{color:#176247}</style></head><body><h1>' +
        meta.name +
        '</h1>' +
        links +
        '</body></html>',
    ),
  )
  files['README.md'] = encode(readme(info))
  files['FILES.txt'] = encode(
    Object.keys(files)
      .filter(p => !p.startsWith('docs/'))
      .sort()
      .join('\n') + '\n',
  )
  mkdirSync('docs/projects', { recursive: true })
  const data = zipSync(files, { level: 6, mtime: new Date(2025, 0, 1) })
  write('docs/projects/' + id + '.zip', data)
  const content = {
    id,
    entry,
    bytes: data.length,
    files: Object.keys(files).sort(),
    sources,
    change: info.firstChange,
  }
  console.log(id, content.files.length, 'files', data.length, 'B')
  return content
}

export async function buildProjects(only = []) {
  await init
  bundleCache.clear()
  const records = {}
  for (const meta of [...catalog, relay, workshop]) {
    if (only.length && !only.includes(meta.id)) continue
    records[meta.id] = await project(meta)
  }
  if (!only.length) write('docs/projects/list.json', json(records))
  return records
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildProjects(process.argv.slice(2))
