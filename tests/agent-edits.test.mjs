import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { cases } from '../bench/prompts/cases.mjs'
import { exchange, inspectCase, sideEffect } from '../bench/prompts/study.mjs'
import { inspect } from '../packages/mcp/index.mjs'

test('two tools really restrict the server, including undeclared source selection', async () => {
  const sample = cases.find(t => t.id === 'flight')
  const check = await exchange(sample, true, async (call, catalog) => {
    const schemas = catalog.tools.map(tool => tool.inputSchema)
    for (const entry of schemas) {
      assert.equal(entry.additionalProperties, false)
      for (const forbidden of ['id', 'source', 'path', 'file'])
        assert.ok(!Object.hasOwn(entry.properties, forbidden))
    }
    for (const rejected of [{ id: 'game' }, { source: 'pub fn f(){}' }, { path: 'sample.vey' }]) {
      const result = await call('veyra_focus', rejected)
      assert.equal(result.ok, false)
    }
    const accepted = await call('veyra_focus', { target: sample.target, goal: sample.goal })
    assert.equal(accepted.ok, true)
    assert.ok(accepted.prompt.includes('const OPENING'))
    return accepted
  })
  assert.equal(check.result.revision.length, 64)
  const full = await exchange(sample, false, async call =>
    call('veyra_focus', { target: sample.target, goal: sample.goal }),
  )
  assert.deepEqual(full.result, check.result)
  assert.ok(check.catalog.length < full.catalog.length)
})

test('attached-file memory and instruction limits stay explicit and bounded', async () => {
  await assert.rejects(inspect('veyra_focus', { memoryKiB: 65537 }), RangeError)
  await assert.rejects(
    inspect('veyra_patch', {
      target: 'mark',
      budget: 10000001,
      replacement: '=1',
      revision: 'a'.repeat(64),
    }),
    RangeError,
  )
  for (const [id, code] of [
    ['blast', 'V8013'],
    ['rain', 'V3004'],
  ]) {
    const sample = await inspectCase(cases.find(t => t.id === id))
    assert.deepEqual(sample.failures, [code])
    assert.equal(sample.verdict.checks.distinguished, 1)
  }
})

test('a change can pass a velocity test while violating a separate position invariant', async () => {
  const sample = await inspectCase(cases.find(t => t.id === 'prediction'))
  const measured = await sideEffect(sample)
  assert.deepEqual(measured, JSON.parse(read('bench/prompts/report.json', 'utf8')).observation)
})
