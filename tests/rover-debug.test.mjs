import test from 'node:test'
import assert from 'node:assert/strict'
import { historyWindow, sequence, trace } from '../web/rover-pack/debug.mjs'
test('the local diagnostics gesture requires fifteen consecutive presses', () => {
  const press = sequence()
  for (let i = 0; i < 14; i++) assert.ok(press(i * 200) < 15)
  assert.equal(press(6000), 1)
  for (let i = 1; i <= 14; i++) assert.equal(press(6000 + i * 130), i + 1)
  assert.equal(press(1), 1)
})
test('the last minute of telemetry stays bounded, skips gaps and clears', () => {
  const window = historyWindow()
  for (let i = 0; i < 1024; i++) window.add({ ms: i, cpu: i % 2 ? 0.7 : null })
  const data = window.read()
  assert.equal(data.length, 120)
  assert.equal(data[0].ms, 904)
  assert.equal(data.at(-1).ms, 1023)
  const graph = trace(data, 'cpu', 16)
  assert.equal(graph.match(/M/g).length, 60)
  assert.doesNotMatch(graph, /NaN|Infinity/)
  window.clear()
  assert.deepEqual(window.read(), [])
})
