// Filesystem access belongs to explicit file commands. The compiler,
// browser API and attached-text protocols never traverse the disk.
import { createCompiler } from '@veyra-lang/veyra/compiler'
import {
  readFileSync as read,
  closeSync,
  constants,
  fstatSync,
  openSync,
  readSync,
  lstatSync,
  statSync,
} from 'node:fs'
import { join, basename, dirname } from 'node:path'

export function readSource(path, maximum, identity) {
  // Check byte limits before allocating a buffer. Never wait on a pipe.
  const info = identity ?? lstatSync(path, { bigint: true })
  if (!info.isFile() || info.size > maximum)
    throw Error('Choose a smaller, regular file for ' + basename(path) + '.')
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
  try {
    const before = fstatSync(fd, { bigint: true })
    if (
      !before.isFile() ||
      before.size !== info.size ||
      before.ino !== info.ino ||
      before.dev !== info.dev
    )
      throw Error('The input changed while opening it.')
    const bytes = Buffer.alloc(Number(before.size) + 1)
    let size = 0
    while (size < bytes.length) {
      const n = readSync(fd, bytes, size, bytes.length - size)
      if (!n) break
      size += n
    }
    if (size !== Number(before.size) || fstatSync(fd, { bigint: true }).mtimeNs !== before.mtimeNs)
      throw Error('The input changed while reading it.')
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes.subarray(0, size),
    )
    if (source.length > maximum) throw Error('The selected files exceed the source limit.')
    return source
  } finally {
    closeSync(fd)
  }
}

// Only the file CLI resolves paths. An in-memory compilation never
// reads from disk. Keep explicit source units in their supplied order.
export function localSources(roots, compiler, maxFiles = 256) {
  if (
    !Array.isArray(roots) ||
    roots.length === 0 ||
    !Number.isInteger(maxFiles) ||
    maxFiles < 1 ||
    maxFiles > 256 ||
    roots.length > maxFiles
  )
    throw RangeError('Expected 1 to ' + maxFiles + ' named source files.')
  if (!roots.some(unit => unit.source.includes('import') && unit.source.includes('from')))
    return roots
  compiler ??= createCompiler(read(new URL(import.meta.resolve('@veyra-lang/veyra/veyrac.wasm'))))
  const active = new Set()
  const seen = new Set()
  const ordered = []
  let total = 0
  function identity(name) {
    if (name === '-') return name
    const s = statSync(name, { bigint: true })
    return s.dev + ':' + s.ino
  }
  const files = new Map(roots.map(unit => [identity(unit.name), unit]))
  function visit(unit, id) {
    if (seen.has(id)) return
    active.add(id)
    total += Buffer.byteLength(unit.source) + (seen.size || active.size > 1 ? 3 : 0)
    if (total > 2097152 || files.size > maxFiles)
      throw RangeError('Too many or too large Veyra sources.')
    for (const { path, offset } of compiler.importPaths(unit.source, unit.name)) {
      function problem(code, message) {
        const prefix = Buffer.from(unit.source)
          .subarray(0, offset)
          .toString()
          .split(/\r\n?|\n/)
        return Object.assign(Error(message + ' ' + path), {
          file: unit.name,
          line: prefix.length,
          column: prefix.at(-1).length + 1,
          code,
        })
      }
      if (unit.name === '-') throw problem('V8022', 'A relative import needs a named source.')
      let child = dirname(unit.name)
      const parts = path.split('/')
      let info
      for (const [i, part] of parts.entries()) {
        child = join(child, part)
        info = lstatSync(child, { bigint: true, throwIfNoEntry: false })
        if (!info || !(i === parts.length - 1 ? info.isFile() : info.isDirectory()))
          throw problem('V8022', 'Expected a regular local .vey source without symbolic links.')
      }
      const key = info.dev + ':' + info.ino
      if (active.has(key)) throw problem('V8023', 'Cyclic source import of')
      if (!files.has(key)) {
        if (files.size >= maxFiles || info.size > 2097152n - BigInt(total))
          throw problem('V8002', 'Too many or too large Veyra sources at')
        files.set(key, { name: child, source: readSource(child, 2097152 - total, info) })
      }
      visit(files.get(key), key)
    }
    active.delete(id)
    seen.add(id)
    ordered.push(unit)
  }
  for (const root of roots) visit(root, identity(root.name))
  return ordered
}
