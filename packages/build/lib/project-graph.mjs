import { readFileSync, statSync } from 'node:fs'
import { moduleGraph, sourcePath, publicName } from './project.mjs'
import { readHtml, writeHtml } from './html.mjs'
import { transformFile, linkModule, vendor, versioned } from './transform.mjs'

const js = 'text/javascript; charset=utf-8'
const css = 'text/css; charset=utf-8'
const html = 'text/html; charset=utf-8'
const clientScript = (instance, revision) =>
  `<script type="module" src="/@veyra/client.mjs" data-veyra-instance="${instance}" data-veyra-revision="${revision}"></script>`
const planner = readFileSync(new URL('../graph.wasm', import.meta.url))
const infrastructure = new Map([
  [
    '/@veyra/client.mjs',
    {
      data: readFileSync(new URL('./client.mjs', import.meta.url), 'utf8').replace(
        '__PLANNER_BYTES__',
        planner.toString('base64'),
      ),
      type: js,
    },
  ],
  ['/@veyra/graph.mjs', { data: readFileSync(new URL('./graph.mjs', import.meta.url)), type: js }],
  ['/@veyra/graph.wasm', { data: planner, type: 'application/wasm' }],
])
const failedPage = instance =>
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>Build error</title>' +
  clientScript(instance, 0) +
  '<body></body></html>'

export function projectGraph(config, instance = '') {
  const { root, index } = config
  const graph = moduleGraph()
  let committed
  let sequence = 0
  let attempted = new Set()

  // Keep the last working graph accessible until all changed sources,
  // stylesheet dependencies and shared package chunks are valid.
  async function stage(changes, retry = false) {
    attempted = new Set([index])
    sourcePath(root, index, './index.html')
    const old = committed
    const doc = await readHtml(config, old?.doc)
    const ids = new Map(old?.ids)
    const idFor = file => {
      if (!ids.has(file)) {
        if (ids.size >= graph.capacity)
          throw RangeError('The module graph is full. Restart the server to release retired IDs.')
        ids.set(file, ids.size + 1)
      }
      return ids.get(file)
    }
    const rows = new Map()
    const scheduled = new Set(doc.references.map(ref => ref.file))
    const pending = [...scheduled]
    const roots = new Set(
      doc.references.filter(r => r.kind === 'script').map(ref => idFor(ref.file)),
    )
    const styles = new Set(
      doc.references.filter(r => r.kind === 'style').map(ref => idFor(ref.file)),
    )
    const assets = new Set(
      doc.references.filter(r => r.kind === 'asset').map(ref => idFor(ref.file)),
    )
    for (let i = 0; i < pending.length;) {
      const files = pending.slice(i, i + 48)
      i += files.length
      for (const file of files) {
        attempted.add(file)
        idFor(file)
      }
      const batch = await Promise.all(
        files.map(async file => {
          const cached = old?.rows.get(file)
          if (
            cached &&
            !retry &&
            !cached.watch.some(path => changes.has(path)) &&
            !cached.deps.some(
              path => changes.has(path) && !statSync(path, { throwIfNoEntry: false })?.isFile(),
            )
          )
            return cached
          const safe = sourcePath(root, index, './' + publicName(root, file))
          if (safe !== file)
            throw Error('Source path changed. Save index.html to refresh the entry points.')
          return transformFile(config, file, idFor(file), idFor)
        }),
      )
      for (const row of batch) rows.set(row.file, row)
      for (const row of batch)
        for (const child of row.deps)
          if (!scheduled.has(child)) {
            scheduled.add(child)
            pending.push(child)
          }
    }
    const vendors = await vendor(config, rows, old?.vendors)
    const watch = new Set([index, ...doc.watch])
    const resources = new Map(vendors.files)
    const modules = new Map()
    const changed = []
    const removed = []
    const replace = []
    let edges = 0
    for (const row of rows.values()) {
      for (const path of row.watch) watch.add(path)
      for (const [path, asset] of row.files) resources.set(path, asset)
      const prev = old?.rows.get(row.file)
      const source = vendors.entries.get(row.id) ?? row.code
      const prior = old?.modules.get(row.id)
      const deps = [...new Set(row.references.map(([, child]) => child))]
      edges += deps.length
      if (!prev || source !== prior.source) changed.push(row.id)
      if (!prev || row !== prev || old.roots.has(row.id) !== roots.has(row.id))
        replace.push([row.id, deps, roots.has(row.id)])
      modules.set(row.id, { row, source, version: prior?.version ?? 0 })
    }
    if (edges > graph.free + graph.edges) throw Error('Too many live import edges.')
    if (old) for (const [id] of old.modules) if (!modules.has(id)) removed.push(id)
    // A changed entry resolution also needs a fresh document. readHtml
    // preserves the same object only if the text and all resolved URLs match.
    const reload = !old || old.doc !== doc || changed.some(id => assets.has(id))
    const invalidated = new Set([...changed, ...graph.plan(changed, false).affected])
    const revision = sequence + 1
    for (const id of invalidated) {
      const current = modules.get(id)
      if (current) current.version = revision
    }
    const version = id => modules.get(id)?.version ?? revision
    const styleURL = id => '/@veyra/styles/' + id + '.css?v=' + version(id)
    const markup = writeHtml(
      doc,
      ref => {
        const id = idFor(ref.file)
        if (ref.kind === 'script') return { url: versioned(id, version(id)) }
        if (ref.kind === 'style')
          return { url: styleURL(id), mark: ' data-veyra-style="' + id + '"' }
        return { url: rows.get(ref.file).resource }
      },
      clientScript(instance, revision),
    )
    // All bounds and source checks have passed. Unlink old import lists
    // before replacing them so a full graph can still exchange two edges.
    for (const id of removed) graph.drop(id)
    for (const [id] of replace) graph.drop(id)
    for (const [id, deps, entry] of replace) graph.replace(id, deps, entry)
    committed = { doc, ids, roots, rows, modules, vendors, markup, resources, watch, version }
    attempted.clear()
    sequence = revision
    const sheetLinks = changed.filter(id => styles.has(id)).map(id => [id, styleURL(id)])
    return {
      type: reload ? 'reload' : 'update',
      revision,
      changed,
      removed,
      styles: sheetLinks,
      versions: [...invalidated].filter(id => modules.has(id)).map(id => [id, version(id)]),
    }
  }

  function serve(path) {
    if (path === '/' || path === '/index.html')
      return { data: committed?.markup ?? failedPage(instance), type: html }
    if (infrastructure.has(path)) return infrastructure.get(path)
    if (!committed) return null
    if (committed.resources.has(path)) return committed.resources.get(path)
    const script = /^\/@veyra\/modules\/(\d+)\.mjs$/.exec(path)
    if (script) {
      const current = committed.modules.get(Number(script[1]))
      if (!current) return null
      current.linked ??= linkModule(current.row, current.source, committed.roots, committed.version)
      return { data: current.linked, type: js }
    }
    const sheet = /^\/@veyra\/styles\/(\d+)\.css$/.exec(path)
    if (sheet) {
      const data = committed.modules.get(Number(sheet[1]))?.row.css
      if (data !== undefined) return { data, type: css }
    }
    return null
  }
  return {
    stage,
    serve,
    get revision() {
      return sequence
    },
    get files() {
      return attempted.size ? new Set([...(committed?.watch ?? []), ...attempted]) : committed.watch
    },
    get stats() {
      return {
        modules: graph.size,
        edges: graph.edges,
        inputs: [...(committed?.rows.values() ?? [])].map(row => row.name),
      }
    },
  }
}
