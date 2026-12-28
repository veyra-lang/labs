import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { compile, instantiate } from '../../src/index.mjs'
import assert from 'node:assert/strict'
const file = 'web/goldsrc/tiles.vey'
const source = read(file, 'utf8')
const checked = compile(source, { file, tests: true })
for (const test of checked.manifest.tests) instantiate(checked).call(test.name)
const out = compile(source, { file, metadata: false })
const offset = out.manifest.arrays.find(d => d.name === 'pixels').offset
const encoded = Buffer.from(out.bytes).toString('base64')
const text =
  '// Generated from web/goldsrc/tiles.vey by tools/arena-map/art.mjs\nexport const offset = ' +
  offset +
  "\nexport default '" +
  encoded +
  "'\n"
const path = 'web/goldsrc/gen/atlas.mjs'
if (process.argv.includes('--check'))
  assert.equal(read(path, 'utf8'), text, 'Refresh the arena materials')
else write(path, text)
console.log(checked.manifest.tests.length, 'paint tests passed,', out.bytes.length, 'bytes of Wasm')
