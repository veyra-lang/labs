import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve, join } from 'node:path'
import { createCompiler } from '../../labs/compiler/browser.mjs'
import { emitUnits } from '../../labs/src/units.mjs'
import {
  digest,
  files,
  gameCode,
  local,
  lock,
  traces,
  tape,
  units,
  verifyAll,
  webModules,
} from './fixtures.mjs'
import { summarize } from './stats.mjs'

const [dir = 'results', rawDir = dir, mode = 'check'] = process.argv.slice(2)
assert.ok(['check', 'write', 'trial'].includes(mode))
const folder = resolve(import.meta.dirname, dir)
const data = resolve(import.meta.dirname, rawDir)
const raw = read(join(folder, 'build.json'))
const manifest = JSON.parse(raw)
assert.equal(manifest.format, 'veyra.play.build.1')
assert.equal(
  manifest.sources['protocol.md'],
  '71737a587a2e7bd4295e081d1b6dda02d5a9a95496d7bf3903e814b10d265f06',
)
assert.equal(
  digest(JSON.stringify(manifest.settings)),
  'd65222c8ca9b5e9cee35475ce53985f19132d17887f22713dde55ae00caf96c7',
)
assert.deepEqual(manifest.sources, files())
const id = manifest.revision.slice(0, 7)
const archived = id === 'bf2b997'
const compiler = local(
  archived ? '../frozen/bf2b997/veyrac.wasm' : '../../labs/compiler/veyrac.wasm',
)
const core = archived ? JSON.parse(local('../frozen/bf2b997/language.lock.json')) : lock
const engineLock = archived
  ? '../frozen/bf2b997/engine.lock.json'
  : id === '11636ed' && manifest.engine === 'c70d5998ff84d5c1929796062efa3ad83e8c621b'
    ? '../frozen/11636ed/engine.lock.json'
    : '../../labs/engine.lock.json'
const engine = JSON.parse(local(engineLock))
assert.equal(manifest.engine, engine.revision)
assert.equal(manifest.revision, core.revision)
assert.equal(manifest.compiler, core.wasmSha256)
assert.equal(manifest.compiler, digest(compiler))
const cc = createCompiler(compiler)
const current = gameCode()
for (const file of Object.keys(current)) {
  const stored = read(join(folder, file))
  assert.equal(digest(stored), manifest.artifacts[file])
  if (!archived) assert.ok(stored.equals(current[file]), file)
  const name = file.split('.')[0]
  if (file.endsWith('.wasm')) {
    const opts = {
      maxBytes: 16777216,
      simd: name !== 'engine',
      optimize: !archived && name === 'engine' ? 'speed' : true,
      checked: name === 'checked',
      fuel: name === 'engine',
      metadata: true,
    }
    const program = emitUnits(cc, units, opts)
    assert.ok(stored.equals(Buffer.from(program.bytes)), file)
  } else {
    const code = emitUnits(cc, units, { module: true, checked: name === 'checked' }, 'program').code
    const wrapper = current[file].toString()
    const index = wrapper.lastIndexOf('\nvoid restart(void)')
    assert.ok(index > 0)
    assert.ok(stored.equals(Buffer.from(code + wrapper.slice(index))), file)
  }
}
const items = await traces()
assert.deepEqual(
  items.map(t => t.info),
  manifest.traces,
)
assert.equal(digest(tape(items)), manifest.tape)
const modules = webModules(folder, manifest)
assert.equal(verifyAll(modules, items), manifest.checked.web)
assert.deepEqual(manifest.checked, { web: 11270, native: 9016 })
const results = ['22', '25', 'native'].map(host => {
  const r = JSON.parse(read(join(data, host + '.json')))
  return summarize(raw, r, host)
})
assert.equal(new Set(results.map(r => r.cpu)).size, 1)
for (const trial of results)
  for (const s of trial.stats)
    console.log(
      id,
      trial.host,
      s.base,
      s.other,
      ...[s.geometric, s.arithmetic, s.whole, ...s.band].map(v => v.toFixed(4)),
      s.faster,
    )
const file = join(data, 'summary.json')
if (mode === 'write') write(file, JSON.stringify(results, null, 2) + '\n')
if (mode !== 'trial') {
  const prior = JSON.parse(read(file))
  const normalized = x =>
    JSON.stringify(x, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(11)) : v))
  assert.equal(normalized(prior), normalized(results))
}
