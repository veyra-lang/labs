// Untimed application coverage. A label records emitted code, not a guard hit.
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { parseArgs } from 'node:util'
import { createCompiler } from '../../compiler/browser.mjs'
import { catalog } from '../../gallery/catalog.mjs'
import { geometry, program } from './programs.mjs'
import { digest, suite, tasks } from './atlas_identity.mjs'

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '2601287331' },
    out: { type: 'string' },
  },
})
const seed = Number(values.seed)
assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)
const file = path => read(new URL('../../' + path, import.meta.url))
const wasm = file('compiler/veyrac.wasm')
const api = createCompiler(wasm)
const tables = { web: {}, native: {} }
const modules = []
function inspect(group, tag, source) {
  const item = { group, id: tag, sha256: digest(source) }
  for (const [target, table] of Object.entries(tables)) {
    const info = api.inspect(source, { native: target === 'native' })
    item[target] = info.functions.length
    const entries = new Set()
    for (const { fn, kind } of info.optimizations) {
      const key = kind + '\n' + fn
      if (entries.has(key)) continue
      entries.add(key)
      const row = (table[kind] ??= { suite: [], gallery: 0, examples: 0, generated: 0 })
      if (group === 'suite') {
        assert.match(fn, /^task\d+$/)
        row.suite.push(tasks[Number(fn.slice(4))].id)
      } else {
        row[group]++
      }
    }
  }
  modules.push(item)
}

inspect('suite', 'atlas', suite)
for (const { id } of catalog) {
  const paths =
    id === 'play'
      ? ['profile', 'flight', 'bridge', 'bot'].map(k => 'game/' + k + '.vey')
      : ['gallery/' + id + '/sim.vey']
  inspect('gallery', id, paths.map(name => file(name).toString('utf8')).join('\n'))
}
inspect('gallery', 'islands/raster', file('gallery/islands/raster.vey').toString('utf8'))
for (const id of ['stars', 'compute', 'offsets', 'prediction']) {
  inspect('examples', id, file('examples/' + id + '.vey').toString('utf8'))
}
for (let i = 0; i < 6; i++) inspect('generated', 'group-' + i, program(geometry(seed, i)))
const summary = {}
for (const [target, table] of Object.entries(tables)) {
  const all = Object.values(table).filter(v => v.suite.length)
  const single = all.filter(v => v.suite.length === 1)
  const beyond = v => v.gallery + v.examples + v.generated > 0
  const promoted = new Set()
  for (const [label, v] of Object.entries(table))
    if (label !== 'proved-bounds') for (const name of v.suite) promoted.add(name)
  summary[target] = {
    suiteLabels: all.length,
    singleUse: single.length,
    seenOutside: all.filter(beyond).length,
    singleSeenOutside: single.filter(beyond).length,
    casesWithoutAdditionalLabels: tasks.length - promoted.size,
  }
  console.log(target, summary[target])
}
if (values.out)
  write(
    values.out,
    JSON.stringify({ seed, compiler: digest(wasm), modules, summary, tables }, null, 2) + '\n',
  )
