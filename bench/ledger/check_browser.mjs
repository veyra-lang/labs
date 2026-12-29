// Compare every constrained browser plan, including abstentions, with
// the recorded native result. Give the checker the compact Qwen directory
// explicitly to verify it. This script never fetches a checkpoint.
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { runtime, loadWeights, predict } from '../../web/ledger/model.mjs'
import { program } from '../../web/ledger/build.mjs'
import { totals, writeOrders } from '../../web/ledger/orders.mjs'
const folder = process.argv[2] || 'examples/ledger'
const output = process.argv[3] || 'bench/ledger/evaluation'
const data = name => JSON.parse(read(name))
const info = data(join(folder, 'ledger.json'))
const nativeName = info.kind === 'Ledger' ? 'Ledger' : 'Qwen3-Ledger'
const workload = data(join(output, 'questions.json'))
const expected = data(join(output, nativeName + '.json')).runs.grammar.answers
const source =
  read(join(folder, 'shape.vey'), 'utf8') + '\n' + read('examples/ledger/transformer.vey', 'utf8')
const dist = read(join(folder, 'ledger.bin'))
assert.equal(createHash('sha256').update(dist).digest('hex'), info.sha256)
const net = runtime(program(source, true))
loadWeights(net, dist)
const metadata = {
  model: nativeName,
  sha256: info.sha256,
  memory: net.exports.memory.buffer.byteLength,
}
const answers = []
const diff = []
for (const [i, row] of workload.entries()) {
  try {
    const reply = predict(net, info, row.question)
    answers.push({
      plan: reply.plan,
      ms: +reply.ms.toFixed(5),
      input: reply.used,
      unknown: reply.unknown,
    })
  } catch (e) {
    if (!(e instanceof RangeError && e.message.startsWith('Shorten'))) throw e
    answers.push({ plan: null, overflow: true, ms: 0 })
  }
  if (JSON.stringify(answers.at(-1).plan) !== JSON.stringify(expected[i].plan)) diff.push(i)
}
const tables = data(join(output, 'tables.json'))
const engine = runtime(program(read('examples/ledger/query.vey', 'utf8')))
let checked = 0
for (const table of tables) {
  writeOrders(engine, table.rows)
  for (const [index, { plan }] of workload.entries()) {
    if (!plan[0]) continue
    const result = totals(engine, table.rows.length, plan)
    const actual = result.map(row => (plan[1] ? [row.name, row.value] : [row.value]))
    assert.deepEqual(actual, table.answers[index])
    checked++
  }
}
write(
  join(output, nativeName + '-wasm.json'),
  JSON.stringify({ ...metadata, diff, checked, answers }, null, 2) + '\n',
  { flag: 'wx' },
)
console.log(
  nativeName,
  'native and Wasm plans',
  workload.length - diff.length,
  'of',
  workload.length,
  'three-table checks',
  checked,
  'differences at',
  diff,
)
assert.deepEqual(diff, [], 'Native and WebAssembly predictions diverged')
