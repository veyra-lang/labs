// Recompile both measured programs without starting a timer or running a demo.
// The catalogue decides which files may be opened, never the saved JSON.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { catalog } from '../gallery/catalog.mjs'
import { compile, version } from '../src/index.mjs'
import { cases } from './lib/demo-work.mjs'

const text = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const hash = value => createHash('sha256').update(value).digest('hex')
export const demoRounds = 15

export function demoMethod() {
  return {
    version,
    rounds: demoRounds,
    unit: 'µs',
    driverHash: hash(text('tools/evidence.mjs')),
    workloadHash: hash(text('tools/lib/demo-work.mjs')),
  }
}

export function prepareDemo(id) {
  if (!catalog.some(demo => demo.id === id)) throw Error('Unknown demo')
  const paths =
    id === 'play'
      ? ['profile', 'flight', 'bridge', 'bot'].map(k => 'game/' + k + '.vey')
      : ['gallery/' + id + '/sim.vey']
  const inputs = paths.map(path => ({
    name: id === 'play' ? path.split('/').at(-1) : id + '.vey',
    source: text(path),
  }))
  const optimized = compile(inputs)
  const scalar = compile(inputs, { simd: false, optimize: false })
  const { bytes, manifest } = optimized
  const [work, unit] = cases[id]
  return {
    optimized,
    scalar,
    evidence: {
      paths,
      sourceHashes: inputs.map(f => hash(f.source)),
      moduleHash: hash(bytes),
      scalarModuleHash: hash(scalar.bytes),
      lines: inputs.reduce(
        (sum, f) =>
          sum + f.source.split('\n').filter(l => l.trim() && !l.trim().startsWith('//')).length,
        0,
      ),
      bytes: bytes.length,
      memory: manifest.memory,
      footprint: manifest.footprint,
      work,
      unit,
    },
  }
}

function checkFields(id, record, expected) {
  for (const [field, value] of Object.entries(expected)) {
    if (!isDeepStrictEqual(record?.[field], value))
      throw Error(
        'Demo measurement mismatch for ' + id + ' (' + field + '). Run npm run bench:demos.',
      )
  }
}

export function verifyDemo(id, record) {
  checkFields(id, record, prepareDemo(id).evidence)
  for (const [key, samples] of [
    ['optimized', record.samples],
    ['scalar', record.scalarSamples],
  ]) {
    if (
      !Array.isArray(samples) ||
      samples.length !== demoRounds ||
      !samples.every(n => Number.isFinite(n) && n > 0) ||
      samples.toSorted((a, b) => a - b)[demoRounds >> 1] !== record[key]
    )
      throw Error('Invalid ' + key + ' timings for ' + id + '. Run npm run bench:demos.')
  }
  if (!Number.isSafeInteger(record.batch) || record.batch < 1 || !Number.isFinite(record.value))
    throw Error('Invalid demo result for ' + id + '. Run npm run bench:demos.')
}

export function verifyDemoEvidence(report) {
  checkFields('measurement method', report?._meta, demoMethod())
  if (Object.keys(report).length !== catalog.length + 1)
    throw Error('Demo catalogue changed. Run npm run bench:demos.')
  for (const { id } of catalog) verifyDemo(id, report[id])
  return catalog.length
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const count = verifyDemoEvidence(JSON.parse(text('results/proof.json')))
  console.log(count, 'demo measurements match the sources, both WebAssembly builds and the driver.')
}
