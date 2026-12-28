import { build, transform } from 'esbuild'
import { init, parse } from 'es-module-lexer'
import { readFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { applyEdits } from './html.mjs'
import {
  scriptTypes,
  assetLoaders,
  assets,
  sourcePath,
  publicName,
  remote,
  localRef,
  digest,
  errorAt,
} from './project.mjs'
import { veyraModule } from './veyra.mjs'

const prefix = '/@veyra/'
const modulePath = id => prefix + 'modules/' + id + '.mjs'
export const versioned = (id, version) => modulePath(id) + '?v=' + version
const sourceKinds = new Set(['static', 'dynamic'])

function imports(code, file) {
  return parse(code, file)[0].filter(spec => sourceKinds.has(spec.type))
}

function replacement(item, url) {
  return [item.start, item.end, item.type === 'dynamic' ? JSON.stringify(url) : url]
}

async function style(config, file) {
  const virtual = join(config.root, '.veyra-css')
  const result = await build({
    absWorkingDir: config.root,
    entryPoints: [file],
    bundle: true,
    write: false,
    metafile: true,
    logLevel: 'silent',
    outdir: virtual,
    publicPath: prefix + 'assets',
    loader: assetLoaders,
    assetNames: '[name]-[hash]',
    target: config.transform.target,
    plugins: [
      {
        name: 'project-css',
        setup(api) {
          api.onResolve({ filter: /.*/ }, args => {
            if (args.kind === 'entry-point' || remote(args.path)) return
            return { path: sourcePath(config.root, args.importer, args.path) }
          })
        },
      },
    ],
  })
  const watch = Object.keys(result.metafile.inputs).map(name => resolve(config.root, name))
  const files = new Map()
  let css
  for (const entry of result.outputFiles) {
    if (entry.path.endsWith('.css')) css = entry.text
    else
      files.set(prefix + 'assets/' + publicName(virtual, entry.path), {
        data: entry.contents,
        type: assets[extname(entry.path)],
      })
  }
  if (css === undefined) throw Error('Missing stylesheet for ' + publicName(config.root, file))
  const code = `const hot = import.meta.hot
const sheet = hot.data.sheet ?? document.createElement('style')
sheet.textContent = ${JSON.stringify(css)}
if (!sheet.isConnected) document.head.append(sheet)
hot.data.sheet = sheet
hot.accept()
hot.prune(() => sheet.remove())
export default sheet
`
  return { code, css, watch, files }
}

export async function transformFile(config, file, id, idFor) {
  const name = publicName(config.root, file)
  const type = extname(file).toLowerCase()
  const common = {
    id,
    file,
    name,
    type,
    watch: [file],
    deps: [],
    references: [],
    bare: false,
    files: new Map(),
  }
  if (type === '.css') return { ...common, ...(await style(config, file)) }
  const data = readFileSync(file)
  if (Object.hasOwn(assets, type)) {
    const resource = prefix + 'assets/' + digest(data).slice(0, 20) + type
    common.files.set(resource, { data, type: assets[type] })
    return { ...common, resource, code: 'export default ' + JSON.stringify(resource) }
  }
  const input = data.toString('utf8')
  if (type === '.json') {
    try {
      JSON.parse(input)
    } catch (error) {
      throw errorAt(error, name, input)
    }
    return { ...common, code: 'export default JSON.parse(' + JSON.stringify(input) + ')' }
  }
  if (type === '.vey') return { ...common, code: await veyraModule(input, name, true) }
  if (!Object.hasOwn(scriptTypes, type)) throw Error('Unsupported module ' + name)
  const transformed = await transform(input, {
    ...config.transform,
    loader: scriptTypes[type],
    sourcefile: name,
    format: 'esm',
    charset: 'utf8',
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"development"' },
  })
  await init
  const code = transformed.code
  const edits = []
  for (const item of imports(code, name)) {
    const ref = item.specifier
    if (!ref) throw errorAt(Error('Use a string literal in import().'), name, code, item.start)
    if (remote(ref)) continue
    if (!localRef(ref)) {
      if (ref.startsWith('node:'))
        throw errorAt(Error('A browser module cannot load ' + ref), name, code, item.start)
      common.bare = true
      continue
    }
    let path
    try {
      path = sourcePath(config.root, file, ref, common.watch)
    } catch (error) {
      throw errorAt(error, name, code, item.start)
    }
    const child = idFor(path)
    common.deps.push(path)
    common.references.push([ref, child])
    edits.push(replacement(item, modulePath(child)))
  }
  return { ...common, code: applyEdits(code, edits) }
}

// Bundle npm imports together to keep a single React runtime across entries.
// Local modules stay external so their individual hot boundaries survive.
export async function vendor(config, rows, previous) {
  const bare = [...rows.values()].filter(row => row.bare)
  if (!bare.length) return { entries: new Map(), files: new Map(), key: '' }
  const key = digest(JSON.stringify(bare.map(row => [row.id, row.file, row.code])))
  if (previous?.key === key) return previous
  const virtual = join(config.root, '.veyra-vendor')
  const contents = new Map(bare.map(row => ['app-' + row.id, row]))
  const output = await build({
    absWorkingDir: config.root,
    entryPoints: Object.fromEntries([...contents.keys()].map(name => [name, 'entry:' + name])),
    target: config.transform.target,
    platform: 'browser',
    format: 'esm',
    bundle: true,
    splitting: true,
    write: false,
    logLevel: 'silent',
    outdir: virtual,
    publicPath: prefix + 'vendor',
    entryNames: '[name]',
    chunkNames: 'shared/[hash]',
    assetNames: 'static/[hash]',
    loader: assetLoaders,
    external: [prefix + '*'],
    define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [
      {
        name: 'local-entry',
        setup(api) {
          api.onResolve({ filter: /^entry:app-\d+$/ }, args => ({
            path: args.path.slice(6),
            namespace: 'entry',
          }))
          api.onLoad({ filter: /.*/, namespace: 'entry' }, args => {
            const row = contents.get(args.path)
            return { contents: row.code, resolveDir: dirname(row.file), loader: 'js' }
          })
        },
      },
    ],
  })
  const entries = new Map()
  const files = new Map()
  for (const file of output.outputFiles) {
    const name = publicName(virtual, file.path)
    const match = /^app-(\d+)\.js$/.exec(name)
    if (match) {
      entries.set(Number(match[1]), file.text)
      continue
    }
    const ext = extname(name)
    if (ext === '.css')
      throw Error('Import local CSS directly. CSS inside a package needs a public CSS file.')
    const type = ext === '.js' ? 'text/javascript; charset=utf-8' : assets[ext]
    files.set(prefix + 'vendor/' + name, { data: file.contents, type })
  }
  if (entries.size !== bare.length) throw Error('Could not prepare every package entry')
  return { entries, files, key }
}

export function linkModule(row, code, entries, version) {
  const edits = []
  if (row.references.length) {
    for (const item of imports(code, row.name)) {
      const match = /^\/@veyra\/modules\/(\d+)\.mjs$/.exec(item.specifier)
      if (!match) continue
      const child = Number(match[1])
      edits.push(replacement(item, versioned(child, version(child))))
    }
  }
  let binding = '__veyraContext'
  while (code.includes(binding)) binding += '_'
  const start =
    'import { hot as ' +
    binding +
    ' } from "/@veyra/client.mjs";\n' +
    'import.meta.hot = ' +
    binding +
    '(' +
    row.id +
    ',' +
    entries.has(row.id) +
    ',' +
    JSON.stringify(row.references) +
    ');\n'
  return start + applyEdits(code, edits)
}
