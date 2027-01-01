// An export must remain buildable as new camera, material and input
// modules enter the runtime. Follow the actual runtime imports.
import { init, parse } from 'es-module-lexer'
import { posix, resolve, relative } from 'node:path'
import { readFileSync as read, realpathSync, lstatSync } from 'node:fs'

// A standalone HTML player executes an embedded program. Retaining
// the source compiler here adds hundreds of KiB to every downloaded game.
export function checkPlayerBundle(metafile) {
  for (const output of Object.values(metafile.outputs)) {
    for (const [name, input] of Object.entries(output.inputs)) {
      if (input.bytesInOutput && name.endsWith('/gen/compiler.mjs'))
        throw Error('A precompiled player unexpectedly contains the Veyra compiler.')
    }
  }
}

await init
const root = realpathSync('packages/engine')
const host = new Set(['@veyra-lang/veyra', '@veyra-lang/veyra/trace', 'fflate'])
export function engineFiles(entries) {
  const files = new Map()
  function visit(path) {
    if (files.has(path)) return
    if (!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.mjs$/.test(path))
      throw Error('Unexpected game import ' + path)
    const full = resolve(root, path)
    if (
      !lstatSync(full).isFile() ||
      realpathSync(full) !== full ||
      relative(root, full).startsWith('..')
    )
      throw Error('Use regular engine files in ' + path)
    const source = read(full, 'utf8')
    files.set(path, source)
    const [imports] = parse(source)
    for (const entry of imports) {
      if (entry.type === 'import.meta') continue
      const name = entry.specifier
      if (host.has(name)) continue
      if (!name || !name.startsWith('.'))
        throw Error(
          'Exported project dependency ' +
            String(name) +
            ' in ' +
            path +
            ' is not in the host manifest.',
        )
      visit(posix.join(posix.dirname(path), name))
    }
  }
  for (const name of entries) visit(name)
  return [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}
