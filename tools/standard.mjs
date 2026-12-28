// Embed templates for the differential test oracle. Production compilers carry their own library.
import { readFileSync as read, writeFileSync as write, mkdirSync, readdirSync } from 'node:fs'
import { experiments } from '../web/ideas/experiments.mjs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
mkdirSync('src/gen', { recursive: true })
mkdirSync('tests/reference/gen', { recursive: true })
for (const filename of readdirSync('src/standard').sort()) {
  if (!/^[a-z][a-z0-9]*\.vey$/.test(filename)) throw Error(filename)
  const target = 'tests/reference/gen/' + filename.slice(0, -4) + '.mjs'
  const source = read('src/standard/' + filename, 'utf8').replaceAll('\r\n', '\n')
  const module =
    '// Generated from src/standard/' +
    filename +
    ' by tools/standard.mjs\nexport default ' +
    JSON.stringify(source) +
    '\n'
  if (process.argv.includes('--check')) {
    if (read(target, 'utf8') !== module)
      throw Error('Run node tools/standard.mjs to update ' + target)
  } else write(target, module)
}
const entries = experiments.map(({ id, name, input, min, max, output, pitch }) => ({
  id,
  name,
  input,
  min,
  max,
  output,
  pitch,
}))
const registry =
  '// Generated starter descriptions. Run node tools/standard.mjs after editing the experiments.\nexport default ' +
  JSON.stringify(entries, null, 2) +
  '\n'
const location = 'src/gen/starts.mjs'
if (process.argv.includes('--check')) {
  if (read(location, 'utf8') !== registry)
    throw Error('Refresh starter descriptions with node tools/standard.mjs')
} else write(location, registry)

// Keep the worker usable in an offline, single-file browser bundle. The
// standalone ESM file remains available for applications that disallow blobs.
for (const [source, target, encoding] of [
  ['src/flow-worker.mjs', 'src/gen/worker.mjs', 'utf8'],
  ['compiler/veyrac.wasm', 'src/gen/compiler.mjs', 'base64'],
]) {
  const data = read(source, encoding)
  const generated =
    '// Generated from ' +
    source +
    ' by tools/standard.mjs\nexport default ' +
    JSON.stringify(data) +
    '\n'
  if (process.argv.includes('--check')) {
    if (read(target, 'utf8') !== generated)
      throw Error('Run node tools/standard.mjs to update ' + target)
  } else write(target, generated)
}
