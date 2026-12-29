import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { compile, instantiate } from '../src/index.mjs'
import { program } from '../web/ledger/build.mjs'
import { loadWeights, predict, modelTokens, runtime } from '../web/ledger/model.mjs'
import {
  cap,
  csv,
  columns,
  dimensions,
  unit,
  words,
  maxBytes,
  validRow,
  normalize,
  checkPlan,
  parse,
  sample,
  totals,
  writeOrders,
} from '../web/ledger/orders.mjs'

const source = file => read('examples/ledger/' + file, 'utf8')
const info = JSON.parse(source('ledger.json'))
const weights = read('examples/ledger/ledger.bin')
const kernel = source('query.vey')

test('a Ledger table is editable and exports the same typed columns', () => {
  const rows = sample()
  assert.deepEqual(parse(csv(rows)), rows)
  const swapped =
    '\ufeff"channel","status",city,Minutes,Items,Amount\r\napp,cancelled,Kyoto,15,4,0\r\n'
  assert.deepEqual(parse(swapped), [[3, 2, 2, 0, 15, 4]])
  assert.equal(serialize([2, 1, 1, 12, 17, 3]), 'Bristol,web,paid,12,17,3')
  function serialize(row) {
    return words(row).join(',')
  }
  const head = columns.join(',') + '\n'
  for (const sample of [
    head,
    head + 'NY,web,paid,1,2,3',
    head + 'Bristol,web,paid,,7,3',
    head + 'Austin,app,paid,"12,15",7,3',
    head + 'Austin,web,paid,-1,2,3',
    head + 'Austin,app,paid,2,1,3,',
    head + 'Porto,app,paid,100000001,7,3',
    head + 'Austin,web,paid,4,7,3\n"Porto,app,paid,4,3,2',
    'city,channel,status,amount,amount,items\nKyoto,app,refunded,4,7,1',
    'a'.repeat(maxBytes + 1),
  ])
    assert.throws(() => parse(sample))
  assert.throws(() => csv([[2, 3, 4, 1, 2, 3]]))
  assert.throws(() => normalize('3.2', 3))
  assert.equal(validRow([0, 2, 2, 13, 22, 11]), false)
  for (const p of [
    [1, 0, 0, 0, 0, 1],
    [0, 2, 0, 0, 0, 0],
    [1, 1, 0, 0, 0, 9],
    [1, 1, 0, 0, 0, NaN],
    [2, 1, 0, 0, 0],
  ])
    assert.equal(checkPlan(p), false)
  assert.equal(unit(8), 'minutes')
})

function oracle(rows, [metric, group, ...rest]) {
  const filtered = rows.filter(row => row.slice(0, 3).every((v, i) => !rest[i] || v === rest[i]))
  const ranking = rest[3]
  const buckets = group ? dimensions[group - 1] : ['Total']
  const all = buckets.flatMap((name, ix) => {
    const entries = filtered.filter(row => !group || row[group - 1] === ix + 1)
    if (group && !entries.length) return []
    let value = entries.length
    if (metric > 1) {
      const numbers = entries.map(row => row[Math.floor((metric - 2) / 4) + 3])
      const sum = numbers.reduce((a, b) => a + b, 0)
      value = numbers.length
        ? [sum, sum / numbers.length, Math.max(...numbers), Math.min(...numbers)][(metric - 2) % 4]
        : null
    }
    return [{ name, value, count: entries.length }]
  })
  all.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  if (ranking)
    all.sort(
      (a, b) => (ranking === 1 || (ranking >= 3 && ranking < 6) ? -1 : 1) * (a.value - b.value),
    )
  return ranking > 2 ? all.slice(0, ((ranking - 3) % 3) + 1) : all
}
test('every valid measure, group, filter and rank matches an independent reference', () => {
  const vm = runtime(program(kernel))
  const rows = sample().slice(0, 36)
  rows.push(...rows.slice(0, 3))
  writeOrders(vm, rows)
  let checked = 0
  for (let m = 1; m <= 13; m++)
    for (let g = 0; g <= 3; g++)
      for (let c = 0; c <= 4; c++)
        for (let h = 0; h <= 3; h++)
          for (let s = 0; s <= 3; s++)
            for (let r = 0; r <= (g === 0 ? 0 : 8); r++) {
              const plan = [m, g, c, h, s, r]
              assert.deepEqual(totals(vm, rows.length, plan), oracle(rows, plan), plan.join(' '))
              checked++
            }
  assert.equal(checked, 29120)
})
test('numeric limits, fresh counters, empty groups, malformed columns and native declarations', () => {
  const result = compile(kernel, { tests: true })
  const vm = instantiate(result)
  assert.equal(result.manifest.tests.length, 2)
  for (const t of result.manifest.tests) vm.call(t.name)
  for (const name of columns.slice(0, 3)) vm.arrays[name].fill(1)
  vm.arrays.amount.fill(100000000)
  assert.equal(totals(vm, cap, [2, 0, 0, 0, 0, 0])[0].value, 6553600000000)
  assert.equal(totals(vm, 0, [1, 0, 0, 0, 0, 0])[0].value, 0)
  assert.equal(totals(vm, 0, [2, 0, 0, 0, 0, 0])[0].value, null)
  assert.deepEqual(totals(vm, 0, [1, 1, 0, 0, 0, 0]), [])
  vm.arrays.status[7] = 7
  assert.equal(vm.call('query', 8, 2, 0, 0, 0, 0, 0), -2)
  assert.throws(() => writeOrders(vm, [[1, 2, 0, 4, 2, 3]]))
})
test('the frozen transformer returns real scores in SIMD and scalar WebAssembly', () => {
  const src = source('shape.vey') + '\n' + source('transformer.vey')
  assert.equal(createHash('sha256').update(weights).digest('hex'), info.sha256)
  const modes = [true, false].map(simd => {
    const vm = runtime(program(src, simd))
    assert.throws(() => loadWeights(vm, weights.subarray(0, weights.length - 1)))
    loadWeights(vm, weights)
    return vm
  })
  const inputs = [
    'Total revenue by city, highest first',
    'How many paid orders in Bristol?',
    'Average delivery time by channel for paid orders',
    'Which customer spent the most last month?',
  ]
  for (const q of [...inputs, inputs[0]]) {
    const [a, b] = modes.map(vm => predict(vm, info, q))
    assert.deepEqual(a.plan, b.plan)
    assert.ok(a.activations.every(v => Number.isFinite(v) && v > 0))
    assert.ok(a.likelihood.every(v => Number.isFinite(v) && v >= 0 && v <= 1))
    assert.equal(a.plan.length, 6)
  }
  assert.deepEqual(predict(modes[0], info, inputs[1]).plan, [1, 0, 2, 0, 1, 0])
  assert.deepEqual(modelTokens(info, 'Sundial').unknown, ['sundial'])
  assert.throws(() => predict(modes[0], info, 'total '.repeat(31)), /Shorten/)
  assert.throws(() => predict(modes[0], info, ''), /Enter a question/)
})
