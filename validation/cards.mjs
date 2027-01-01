import { execFileSync } from 'node:child_process'
import { pathToFileURL, fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../labs/', import.meta.url)))
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { compile, instantiate } = await import(pathToFileURL(process.cwd() + '/src/index.mjs'))
const paths = ['gallery/cards/sim.vey', 'gallery/cards/extension.vey']
const old = paths
  .map(p => execFileSync('git', ['show', '9820e24:' + p], { encoding: 'utf8' }))
  .join('\n')
const updated = paths.map(p => readFileSync(p, 'utf8')).join('\n')
const { createCompiler } = await import(pathToFileURL(process.cwd() + '/compiler/browser.mjs'))
const baseline = createCompiler(readFileSync('../veyra/build/baseline/veyra.wasm'))
const a = baseline.compile(old, { metadata: true })
const b = compile(updated)
console.log(
  'size',
  a.bytes.length,
  b.bytes.length,
  baseline.compile(old, { metadata: false }).bytes.length,
  compile(updated, { metadata: false }).bytes.length,
)
const programs = [a, b, compile(updated, { checked: true })].map(art => instantiate(art))
function snapshot({ exports: e, manifest, arrays }) {
  return [
    Buffer.from(e.memory.buffer),
    manifest.globals.filter(x => !x.name.startsWith('$')).map(x => e[x.name].value),
  ]
}
for (let seed = 1; seed < 201; ++seed) {
  for (let id = 0; id < 15; ++id) {
    for (const vm of programs) {
      const e = vm.exports
      e.reignOpen(seed * 7717)
      e.hp.value = 9
      e.outcome.value = 1
      vm.call('reignOffer')
      vm.arrays.gifts[0] = id
      assert.equal(e.reignTake(0), 1)
    }
    const snap = snapshot(programs[0])
    for (const vm of programs.slice(1)) assert.deepEqual(snapshot(vm), snap)
  }
}
console.log('3000 comparisons passed')
