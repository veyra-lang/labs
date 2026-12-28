// Pin example text into the bridge at build time. An agent never supplies
// a path to the host filesystem, even when requesting a starter by name.
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { create } from '../src/create.mjs'
let catalog
create(['--list'], v => {
  catalog = v.templates
})
const entries = catalog.map(t => {
  const dir = ['game', 'service', 'voxel', 'model'].includes(t.id)
    ? 'src/starter'
    : 'examples/seeds'
  if (!/^[a-z0-9-]+$/.test(t.id)) throw Error('Unexpected starter identifier.')
  const source = read(dir + '/' + t.id + '.vey', 'utf8')
  return { id: t.id, title: t.name, purpose: t.pitch, source }
})
const file = 'packages/mcp/gen/examples.mjs'
const source =
  '// Generated from the project starters by tools/mcp-templates.mjs.\nexport default ' +
  JSON.stringify(entries, null, 2) +
  '\n'
if (process.argv.includes('--check')) {
  if (read(file, 'utf8') !== source)
    throw Error('Refresh the starter catalogue with node tools/mcp-templates.mjs.')
} else {
  mkdirSync('packages/mcp/gen', { recursive: true })
  write(file, source)
}
console.log(entries.length, 'offline Veyra examples')
