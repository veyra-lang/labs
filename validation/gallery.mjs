import { readdirSync, existsSync } from 'node:fs'
import { compile, instantiate } from '../labs/src/index.mjs'
import { gallerySource } from '../labs/tools/lib/gallery-source.mjs'
const report = { games: 0, withTests: 0, checks: 0, traps: [] }
for (const id of readdirSync('labs/gallery').sort()) {
  if (!existsSync('labs/gallery/' + id + '/sim.vey')) continue
  report.games++
  const src = gallerySource(id).source
  try {
    const { bytes, manifest } = compile(src, {
      checked: true,
      tests: true,
      maxBytes: 256 << 20,
      fuel: 1000000000,
    })
    const module = new WebAssembly.Module(bytes)
    if (manifest.tests.length) report.withTests++
    for (const t of manifest.tests) {
      report.checks++
      try {
        const vm = instantiate(module)
        vm.call(t.name)
        const units = 1000000000 - vm.exports.$fuel.value
        if (units > (report.largest?.units ?? 0)) report.largest = { id, test: t.title, units }
      } catch (e) {
        report.traps.push({
          id,
          test: t.title,
          reason: String(e),
          line: src.split('\n')[e.line - 1],
        })
      }
    }
  } catch (e) {
    report.traps.push({ id, reason: String(e) })
  }
}
console.log(JSON.stringify(report, null, 2))
if (report.traps.length) process.exitCode = 1
