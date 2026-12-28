import { realpathSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { Graph } from './graph.mjs'

const graphModule = new WebAssembly.Module(readFileSync(new URL('../graph.wasm', import.meta.url)))
export const moduleGraph = () => new Graph(graphModule)
export const slash = path => path.split(sep).join('/')
export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export const scriptTypes = {
  '.js': 'js',
  '.mjs': 'js',
  '.jsx': 'jsx',
  '.ts': 'ts',
  '.mts': 'ts',
  '.tsx': 'tsx',
}
export const resolveExtensions = [...Object.keys(scriptTypes), '.json', '.vey']
export const assets = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
}
export const assetLoaders = Object.fromEntries(Object.keys(assets).map(ext => [ext, 'file']))
export const remote = ref => /^(?:https?:|data:|blob:|\/\/|#)/i.test(ref)
export const localRef = ref => ref.startsWith('.') || ref.startsWith('/')
export function inside(root, file) {
  const name = relative(root, file)
  return name !== '..' && !name.startsWith('..' + sep) && !isAbsolute(name)
}
export function projectRoot(path = '.') {
  const root = realpathSync(resolve(path))
  if (!statSync(root).isDirectory()) throw Error('A project root must be a directory')
  return root
}
export function publicName(root, file) {
  return slash(relative(root, file))
}
export function safeName(root, file) {
  const name = publicName(root, file)
  return (
    inside(root, file) &&
    name &&
    !name.split('/').some(part => part.startsWith('.') || part === 'node_modules')
  )
}
export function sourcePath(root, owner, ref, watch) {
  if (
    !ref ||
    ref.includes('\\') ||
    /[\u0000\r\n]/.test(ref) ||
    /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)
  )
    throw Error('Invalid local import ' + JSON.stringify(ref))
  if (/[?#]/.test(ref))
    throw Error('Use a plain file path instead of a query or fragment in ' + ref)
  let decoded
  try {
    decoded = decodeURIComponent(ref)
  } catch {
    throw Error('Invalid URL escape in ' + ref)
  }
  if (decoded.includes('\\') || /[\u0000\r\n]/.test(decoded)) throw Error('Invalid file path')
  const base = decoded.startsWith('/')
    ? resolve(root, '.' + decoded)
    : resolve(dirname(owner), decoded)
  if (!safeName(root, base))
    throw Error('Import leaves the public project tree in ' + publicName(root, owner))
  const ext = extname(base)
  const options = []
  // Match esbuild's local import order. Try files before a directory
  // index. A trailing slash explicitly asks for a directory.
  const append = !ext || Object.hasOwn(scriptTypes, extname(owner).toLowerCase())
  const directory = decoded.endsWith('/')
  if (!directory) {
    options.push(base)
    if (append) for (const suffix of resolveExtensions) options.push(base + suffix)
    const stem = base.slice(0, -ext.length)
    if (ext === '.js' || ext === '.jsx') options.push(stem + '.ts', stem + '.tsx')
    if (ext === '.mjs') options.push(stem + '.mts')
  }
  if (append || directory)
    for (const suffix of resolveExtensions) options.push(join(base, 'index' + suffix))
  for (const file of options) {
    const type = extname(file).toLowerCase()
    if (
      !Object.hasOwn(scriptTypes, type) &&
      !Object.hasOwn(assets, type) &&
      !['.json', '.css', '.vey', '.html'].includes(type)
    )
      continue
    const stat = statSync(file, { throwIfNoEntry: false })
    if (!stat?.isFile()) {
      // A new higher-priority file (e.g. main.js shadowing main.ts) can
      // change the result without an edit to the importer. Index variants
      // also need the directory creation event if it does not exist yet.
      if (watch) {
        watch.push(file)
        if (dirname(file) === base) watch.push(base)
      }
      continue
    }
    const canonical = realpathSync(file)
    if (!safeName(root, canonical) || canonical !== file)
      throw Error('Symbolic links are not served from ' + publicName(root, owner))
    return canonical
  }
  const problem = Error('Cannot resolve ' + ref + ' from ' + publicName(root, owner))
  problem.file = publicName(root, owner)
  problem.missing = base
  throw problem
}

export function projectOptions(options = {}) {
  const root = projectRoot(options.root)
  const index = sourcePath(root, join(root, 'index.html'), './index.html')
  const outDir = resolve(root, options.outDir ?? 'dist')
  if (inside(outDir, root)) throw Error('Choose an output directory separate from the source tree')
  const jsx = options.jsx ?? 'automatic'
  if (!['automatic', 'transform'].includes(jsx)) throw Error('Choose automatic or transform JSX')
  return {
    root,
    index,
    outDir,
    minify: options.minify ?? true,
    sourcemap: options.sourcemap ?? false,
    transform: {
      target: options.target ?? 'es2022',
      jsx,
      ...(options.jsxFactory ? { jsxFactory: options.jsxFactory } : {}),
      ...(options.jsxFragment ? { jsxFragment: options.jsxFragment } : {}),
      ...(options.jsxImportSource ? { jsxImportSource: options.jsxImportSource } : {}),
    },
  }
}

export function problem(error, root) {
  const issue = error.errors?.[0]
  const location = issue?.location
  let file = location?.file || error.file || 'index.html'
  if (isAbsolute(file)) file = inside(root, file) ? publicName(root, file) : basename(file)
  const line = location?.line ?? error.line ?? 1
  const column = location ? location.column + 1 : (error.column ?? 1)
  const message = (issue?.text || error.message || String(error)).replaceAll(root + sep, '')
  const excerpt = location?.lineText || error.excerpt || ''
  return { file, line, column, message, excerpt: excerpt.slice(0, 400) }
}
export function diagnosticText(data) {
  return [data.file + ':' + data.line + ':' + data.column + '  ' + data.message, data.excerpt]
    .filter(Boolean)
    .join('\n')
}

export function errorAt(error, file, source, offset = 0) {
  const lines = source.slice(0, offset).split(/\r\n?|\n/)
  error.file = file
  error.line = lines.length
  error.column = lines.at(-1).length + 1
  error.excerpt = source.split(/\r\n?|\n/)[error.line - 1]
  return error
}
