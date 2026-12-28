import { context, build as bundle } from 'esbuild'
import { readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import {
  moduleGraph,
  resolveExtensions,
  assets,
  assetLoaders,
  sourcePath,
  safeName,
  publicName,
  projectOptions,
  localRef,
  remote,
  digest,
  problem,
  diagnosticText,
} from './project.mjs'
import { readHtml, writeHtml } from './html.mjs'
import { publish } from './output.mjs'
import { veyraModule, veyraDiagnostic } from './veyra.mjs'
import { moduleLoader } from './module-cache.mjs'

function compiler(config, entries, loader) {
  const { root, outDir, transform, minify, sourcemap } = config
  return {
    absWorkingDir: root,
    entryPoints: entries,
    bundle: true,
    write: false,
    metafile: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    outdir: outDir,
    logLevel: 'silent',
    entryNames: 'entry-[hash]',
    chunkNames: 'chunk-[hash]',
    assetNames: 'assets/file-[hash]',
    loader: assetLoaders,
    resolveExtensions,
    define: { 'import.meta.hot': 'undefined' },
    ...transform,
    minify,
    sourcemap,
    plugins: [
      {
        name: 'veyra',
        setup(build) {
          // Keep common relative imports inside esbuild. A round trip to
          // JavaScript for every ./file.js edge dominates large graphs.
          // Handle rooted paths, parent traversal and special names here,
          // then validate all resolved inputs before writing any file.
          build.onResolve(
            { filter: /^\/|(^|\/)\.\.(\/|$)|(^|\/)\.[^.\/]|[\\%?#]|(^|\/)node_modules\// },
            args => {
              if (
                args.kind === 'entry-point' ||
                /[/\\]node_modules[/\\]/.test(args.importer) ||
                remote(args.path)
              )
                return
              if (localRef(args.path) || args.kind === 'url-token' || args.kind === 'import-rule')
                return { path: sourcePath(root, args.importer, args.path) }
            },
          )
          build.onLoad({ filter: /\.vey$/ }, async ({ path }) => {
            const file = publicName(root, path)
            if (!safeName(root, path)) throw Error('Use a Veyra source inside the project.')
            try {
              const contents = await loader.load(readFileSync(path, 'utf8'), file)
              return { contents, loader: 'js' }
            } catch (error) {
              return { errors: [veyraDiagnostic(error, file)] }
            }
          })
        },
      },
    ],
  }
}

function materialize(config, doc, result) {
  const { root, outDir } = config
  const files = new Map()
  const entries = new Map()
  const sheets = new Set()
  const outputName = path => publicName(outDir, resolve(root, path))
  for (const file of result.outputFiles) files.set(outputName(file.path), file.contents)
  for (const [path, meta] of Object.entries(result.metafile.outputs)) {
    if (meta.entryPoint) entries.set(resolve(root, meta.entryPoint), outputName(path))
    else if (Object.hasOwn(assets, extname(path)) && Object.keys(meta.inputs).length === 1)
      entries.set(resolve(root, Object.keys(meta.inputs)[0]), outputName(path))
    if (meta.cssBundle) sheets.add(outputName(meta.cssBundle))
  }
  for (const ref of doc.references) if (ref.kind === 'style') sheets.delete(entries.get(ref.file))
  const extra = [...sheets]
    .map(name => '  <link rel="stylesheet" href="./' + name + '">')
    .join('\n')
  const html = writeHtml(
    doc,
    ref => {
      if (entries.has(ref.file)) return { url: './' + entries.get(ref.file) }
      if (ref.kind !== 'asset') throw Error('Missing output for ' + ref.name)
      const bytes = readFileSync(ref.file)
      const name = 'assets/' + digest(bytes).slice(0, 16) + extname(ref.file).toLowerCase()
      files.set(name, bytes)
      return { url: './' + name }
    },
    extra,
  )
  files.set('index.html', Buffer.from(html))
  return files
}

// The production graph describes the actual inputs reported by esbuild.
// Compare the actual ordered links, including duplicates. Never trust a
// digest or timestamps to decide whether to reuse the Veyra planner.
function equalLinks(before, items, html = false) {
  let i = 0
  for (const item of items) {
    if (!html && item.external) continue
    if (before[i++] !== (html ? item.name : item.path)) return false
  }
  return i === before.length
}
function indexInputs(doc, inputs, previous, reuse) {
  const entries = Object.entries(inputs)
  let same =
    previous &&
    previous.keys.length === entries.length &&
    equalLinks(previous.rows.get('index.html'), doc.references, true)
  for (let i = 0; i < entries.length; i++) {
    const [name, meta] = entries[i]
    const path = name.split('/')
    if (!path.includes('node_modules') && path.some(part => part.startsWith('.')))
      throw Error('An import resolves outside the public project tree.')
    if (same && (previous.keys[i] !== name || !equalLinks(previous.rows.get(name), meta.imports)))
      same = false
  }
  if (same) return previous
  const names = ['', 'index.html']
  const graph = moduleGraph()
  const rows = new Map([['index.html', doc.references.map(ref => ref.name)]])
  for (const [name, meta] of entries) {
    const imports = []
    for (const child of meta.imports) if (!child.external) imports.push(child.path)
    rows.set(name, imports)
  }
  const ids = new Map([['index.html', 1]])
  function id(name) {
    let i = ids.get(name)
    if (i === undefined) {
      i = names.length
      names.push(name)
      ids.set(name, i)
    }
    return i
  }
  for (const name of rows.get('index.html')) if (!rows.has(name)) rows.set(name, [])
  for (const [name, deps] of rows) graph.replace(id(name), deps.map(id), name === 'index.html')
  return {
    keys: reuse ? entries.map(([key]) => key) : null,
    rows: reuse ? rows : null,
    graph: { modules: graph.size, edges: graph.edges, inputs: names.slice(1) },
    affected: files =>
      graph.plan(files.map(f => ids.get(f)).filter(Boolean), false).affected.map(i => names[i]),
  }
}

function makeBuilder(options, reuse) {
  const config = projectOptions(options)
  const loader = moduleLoader(veyraModule, reuse)
  let doc, key, task, index
  let pending = Promise.resolve()
  let closed = false
  async function rebuild() {
    const started = performance.now()
    loader.begin()
    const next = await readHtml(config, doc)
    const entries = [
      ...new Set(next.references.filter(ref => ref.kind !== 'asset').map(ref => ref.file)),
    ]
    const fingerprint = JSON.stringify(entries)
    if (reuse && (key !== fingerprint || !task)) {
      await task?.dispose()
      task = null
      task = await context(compiler(config, entries, loader))
      key = fingerprint
    }
    const result = await (reuse ? task.rebuild() : bundle(compiler(config, entries, loader)))
    const files = materialize(config, next, result)
    const current = indexInputs(next, result.metafile.inputs, index, reuse)
    const changes = publish(config, files)
    doc = next
    index = current
    return {
      outDir: config.outDir,
      files: [...files.keys()],
      bytes: [...files.values()].reduce((sum, f) => sum + f.byteLength, 0),
      graph: { ...index.graph, inputs: index.graph.inputs.slice() },
      veyra: loader.finish(result.metafile.inputs),
      warnings: result.warnings.map(x => x.text),
      ...changes,
      ms: performance.now() - started,
    }
  }
  return {
    async rebuild() {
      if (closed) throw Error('This builder is closed.')
      const result = pending.then(rebuild)
      pending = result.catch(() => {})
      try {
        return await result
      } catch (error) {
        const detail = problem(error, config.root)
        throw Object.assign(Error(diagnosticText(detail), { cause: error }), { diagnostic: detail })
      }
    },
    affected(files) {
      return index?.affected(files) ?? []
    },
    async close() {
      if (closed) return
      closed = true
      await pending
      try {
        await task?.dispose()
      } finally {
        loader.clear()
        doc = key = task = index = undefined
      }
    },
  }
}

export function createBuilder(options = {}) {
  return makeBuilder(options, true)
}

export async function build(options = {}) {
  const builder = makeBuilder(options, false)
  try {
    return await builder.rebuild()
  } finally {
    await builder.close()
  }
}
