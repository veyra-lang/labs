// Format examples in place without reflowing prose or losing the flags on
// executable listings. The website and repository should show the same code.
import { readFileSync as read, writeFileSync as write, readdirSync } from 'node:fs'
import { format } from 'prettier'
import { displaySource } from './style.mjs'
import { configs } from './npm/manifests.mjs'

const options = JSON.parse(read('package.json', 'utf8')).prettier
const update = process.argv.includes('--write')
const allowed = new Set(process.argv.slice(2).filter(s => !s.startsWith('--')))
const members = [
  'README.md',
  ...readdirSync('manual')
    .filter(s => s.endsWith('.md'))
    .map(s => 'manual/' + s),
  ...configs
    .filter(p => p.id !== 'veyra')
    .map(p => (p.source ?? 'packages/' + p.id) + '/README.md'),
]
let files = 0,
  listings = 0,
  changes = 0,
  failures = 0
for (const file of members) {
  if (allowed.size && !allowed.has(file)) continue
  const source = read(file, 'utf8')
  let result = '',
    end = 0
  for (const match of source.matchAll(
    /^(\x60{3}(veyra|tsx|js|ts)(?: [^\n]*)?\n)([\s\S]*?)^(\x60{3})/gm,
  )) {
    const [all, header, type, before, footer] = match
    const index = match.index
    result += source.slice(end, index)
    end = index + all.length
    listings++
    try {
      const after =
        type === 'veyra'
          ? displaySource(before, file)
          : await format(before, {
              ...options,
              filepath: 'example.' + type,
              printWidth: 82,
              tabWidth: 2,
            })
      const current = after.trimEnd() + '\n'
      if (before !== current) changes++
      result += header + current + footer
    } catch (e) {
      console.error(
        file,
        'line ' + source.slice(0, index).split('\n').length,
        e.message.split('\n')[0],
      )
      result += all
      failures++
    }
  }
  result += source.slice(end)
  if (result === source) continue
  files++
  if (update) write(file, result)
  else console.log(file)
}
console.log(
  listings,
  'code blocks checked,',
  changes,
  update ? 'formatted in' : 'need formatting in',
  files,
  'files',
)
if (failures || (files && !update)) process.exitCode = 1
