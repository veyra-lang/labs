import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { englishStudy, withStudyRu } from '../gallery/localize.mjs'
import { catalog } from '../gallery/catalog.mjs'
import { describeTrial } from '../gallery/measure.mjs'
import { compile } from '../src/index.mjs'
import { flightTrial } from '../game/flight-case.mjs'
const proof = JSON.parse(read('results/proof.json'))
test('Localised gallery studies keep the published trial separate from an editable project', () => {
  assert.equal(catalog.length, 32)
  for (const meta of catalog) {
    const local = withStudyRu(meta)
    assert.equal(local.panelRu.length, 4)
    assert.match(local.genreRu, /[а-яё]/i)
    const publicCopy = withStudyRu(meta, proof[meta.id])
    assert.equal(publicCopy.panelRu.length, 6)
    assert(!JSON.stringify(publicCopy).includes('{n}'))
    const trial = describeTrial(meta.id, proof[meta.id])
    const heading = publicCopy.panelRu[3][0]
    assert.equal(heading === 'Явной разницы в скорости нет', trial.close)
    assert.equal(meta.panelRu, undefined)
  }
})
test('Both languages distinguish close results even when the published label rounds them equally', () => {
  const record = structuredClone(proof.bridge)
  record.optimized = 1351.667
  record.scalar = 1354.958
  record.panel[3][1] = 'With optimisation 1.35 ms and without it 1.35 ms.'
  const input = structuredClone(record)
  assert.equal(englishStudy(record)[3][1], 'With optimisation 1.352 ms and without it 1.355 ms.')
  assert.match(withStudyRu({ id: 'bridge' }, record).panelRu[3][1], /1,352 мс.+1,355 мс/)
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
    assert.deepEqual(withStudyRu(chess, record), withStudyRu(chess))
  }
  const project = { id: 'future', genre: 'future', ru: 'Будущее' }
  assert.equal(withStudyRu(project), project)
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
