// Check authored sources only. Published HTML and generated modules have
// their own deterministic builders. The Veyra files use the Veyra formatter.
import { readFileSync as read, writeFileSync as write, readdirSync as ls } from 'node:fs'
import { format } from 'prettier'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const options = JSON.parse(read('package.json', 'utf8')).prettier
// Engine owns its source and generated modules. Only its pinned mirror can
// bypass local formatting. A one-character edit must fail even in write mode.
const engine = JSON.parse(read('engine.lock.json', 'utf8')).files
const roots = [
  'bench',
  'brand',
  'compiler',
  'editor',
  'examples',
  'gallery',
  'game',
  'packages',
  'src',
  'tests',
  'tools',
  'web',
]
function* sources(dir) {
  for (const entry of ls(dir, { withFileTypes: true })) {
    if (
      entry.name.startsWith('.') ||
      ['node_modules', 'generated', 'prebuilt', 'dist', 'gen'].includes(entry.name)
    )
      continue
    const name = dir + '/' + entry.name
    if (entry.isDirectory()) yield* sources(name)
    else if (entry.isFile() && /\.(?:mjs|js|mts|ts|jsx|tsx|css)$/.test(name)) yield name
  }
}
const update = process.argv.includes('--write')
let count = 0,
  checked = 0,
  changed = 0
for (const root of roots)
  for (const path of sources(root)) {
    const before = read(path, 'utf8')
    if (Object.hasOwn(engine, path)) {
      const digest = createHash('sha256').update(before.replaceAll('\r\n', '\n')).digest('hex')
      if (digest !== engine[path]) throw Error('Review the Engine mirror before formatting ' + path)
      checked++
      continue
    }
    count++
    let after
    try {
      after = await format(before, { ...options, filepath: path })
    } catch (error) {
      console.error(path, error.message)
      process.exitCode = 1
      continue
    }
    if (after === before) continue
    changed++
    if (update) write(path, after)
    else console.log(path)
  }
console.log(checked, 'Engine source digests checked')
console.log(count, 'authored files checked,', changed, update ? 'formatted' : 'need formatting')
if (changed && !update) process.exitCode = 1
