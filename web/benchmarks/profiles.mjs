// Keep all 960 summaries available immediately. The raw series stays
// in the corresponding download until a reader opens the samples.
import assert from 'node:assert/strict'
import { inputs, forTiming } from '../../bench/atlas/inputs.mjs'
import { evidence } from './standings.mjs'

const withoutSamples = ({ raw, elapsedNs, probes, ...values }) => ({
  ...values,
  ...(elapsedNs
    ? {
        medianBatch: [...elapsedNs].sort((a, b) => a - b)[elapsedNs.length >> 1],
        attempts: probes.length,
      }
    : {}),
})
function compact(record, target) {
  const standings = evidence(record, target)
  return {
    standings,
    pairedMedian: record.pairedMedian,
    results: Object.fromEntries(
      Object.entries(record.results).map(([name, value]) => [name, withoutSamples(value)]),
    ),
    previous: withoutSamples(record.previous),
  }
}

export function prepareProfiles(reports, stories, fixtures) {
  const base = reports[0]
  assert.equal(base.rows.length, 120)
  assert.equal(reports.length, inputs.length)
  const profiles = inputs.map(({ id, seed, title, description, file }, i) => {
    const data = reports[i]
    const ordered = forTiming(fixtures, id)
    assert.equal(data.timedSeed, seed)
    assert.equal(data.timedInput, id)
    assert.deepEqual(
      data.checked,
      ordered.map(f => f.seed),
    )
    for (const k of [
      'cpu',
      'os',
      'rounds',
      'ms',
      'protocol',
      'calibration',
      'seeds',
      'tools',
      'options',
      'artifacts',
      'order',
    ]) {
      assert.deepEqual(data[k], base[k], k + ' differs between timing runs')
    }
    assert.deepEqual(
      data.rows.map(r => r.id),
      base.rows.map(r => r.id),
    )
    return { id, title, description, seed, file, when: data.when }
  })
  return {
    profiles,
    cpu: base.cpu,
    os: base.os,
    tools: base.tools,
    rounds: base.rounds,
    seeds: base.seeds,
    rows: base.rows.map(({ web, native, ...row }, i) => ({
      ...row,
      // The historical report labels this checksum as a mean, but the result is the sum.
      title: row.id === 'mad' ? 'Sum of absolute deviations from the integer mean' : row.title,
      story: stories[i],
      runs: reports.map(r => ({
        web: compact(r.rows[i].web, 'web'),
        native: compact(r.rows[i].native, 'native'),
      })),
    })),
  }
}

export function inputPicker(fixtures) {
  const keys = ['a', 'b']
  const choices = inputs.map(({ title, id, seed }, index) => {
    const data = fixtures.find(f => f.seed === seed)
    const paths = keys.map(k => {
      const points = Array.from({ length: 24 }, (_, j) => {
        const value = data[k][Math.round((j * 255) / 23)]
        return [j * 3, 22 - Math.round((19 * value) / 255)].join(',')
      })
      return '<polyline points="' + points.join(' ') + '"/>'
    })
    return `<button type="button" aria-pressed="${index === 0}" data-input="${id}">
     <svg aria-hidden="true" viewBox="0 0 69 25" width="69" height="25" fill="none" stroke-width="1.8">${paths.join('')}</svg>
     <span>${title}</span></button>`
  })
  return `<section class="input-pick" aria-label="Timed inputs"><h2>Input data</h2>
    <div role="group" aria-label="Select one of four measured inputs">${choices.join('')}</div>
    <p id="input-note"></p></section>`
}
