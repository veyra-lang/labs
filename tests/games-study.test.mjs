import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { englishStudy, studyPanel } from '../gallery/localize.mjs'
import { catalog } from '../gallery/catalog.mjs'
import { describeTrial } from '../gallery/measure.mjs'
import { compile } from '../src/index.mjs'
import { flightTrial } from '../game/flight-case.mjs'
const proof = JSON.parse(read('results/proof.json'))
test('Published studies include the paired trial and editable projects keep only editorial notes', () => {
  assert.equal(catalog.length, 32)
  for (const meta of catalog) {
    const local = studyPanel(meta.id)
    assert.equal(local.length, 4)
    assert(
      local.every(pair => pair.length === 2 && pair.every(s => typeof s === 'string' && s.trim())),
    )
    const measured = studyPanel(meta.id, proof[meta.id])
    assert.equal(measured.length, 6)
    assert.deepEqual([...measured.slice(0, 2), ...measured.slice(4)], local)
    assert(!JSON.stringify(measured).includes('{n}'))
    const trial = describeTrial(meta.id, proof[meta.id])
    assert.equal(measured[3][0], trial.label)
    assert.equal(measured[2][0], trial.title)
    assert.equal(measured[3][0] === 'No clear speed difference', trial.close)
    assert.equal(meta.panel, undefined)
  }
})
test('Extra precision distinguishes close values without changing the saved evidence', () => {
  const record = structuredClone(proof.bridge)
  record.optimized = 1351.667
  record.scalar = 1354.958
  record.panel[3][1] = 'With optimisation 1.35 ms and without it 1.35 ms.'
  const input = structuredClone(record)
  assert.equal(englishStudy(record)[3][1], 'With optimisation 1.352 ms and without it 1.355 ms.')
  assert.equal(studyPanel('bridge', record)[3][1], englishStudy(record)[3][1])
  assert.deepEqual(input, record)
})

test('Missing statistics and future projects use the available copy without inventing a measurement', () => {
  const chess = catalog.find(x => x.id === 'chess')
  for (const record of [
    null,
    {},
    { ...proof.chess, value: NaN },
    { ...proof.chess, samples: [1] },
    { ...proof.chess, scalar: 0 },
  ]) {
    assert.deepEqual(studyPanel(chess.id, record), studyPanel(chess.id))
  }
  assert.equal(studyPanel('future'), undefined)
})
test('The flight explainer uses a fresh instrumented ship for each 240-tick trial', () => {
  const files = ['profile', 'flight', 'bridge', 'bot'].map(k => ({
    name: k + '.vey',
    source: read('game/' + k + '.vey', 'utf-8'),
  }))
  const original = compile(files, { fuel: true }).bytes
  assert.equal(flightTrial(original), proof.play.value)
  files[0].source = files[0].source.replace('114.0', '172.0')
  const edited = compile(files, { fuel: true }).bytes
  assert(flightTrial(edited) > flightTrial(original))
  assert.equal(flightTrial(original), proof.play.value)
})
