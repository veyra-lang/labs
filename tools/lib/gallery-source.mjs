// The first unit is the original game. Append the optional extension with
// one newline so the viewer, the downloadable source and the release compiler
// agree on byte order. Leave single-file programs completely untouched.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repository = fileURLToPath(new URL('../../', import.meta.url))

export function galleryPaths(id, root = repository) {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(id)) throw Error('Invalid gallery ID')
  const base = 'gallery/' + id + '/'
  const paths = [base + 'sim.vey']
  const extra = base + 'extension.vey'
  if (existsSync(join(root, extra))) paths.push(extra)
  return paths
}

export function gallerySource(id, root = repository) {
  const paths = galleryPaths(id, root)
  const sources = paths.map(name => readFileSync(join(root, name), 'utf8'))
  return { paths, sources, source: sources.join('\n') }
}
