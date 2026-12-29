import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import {
  prepare,
  preset,
  initialize,
  generate,
  assess,
  identity,
  checkpoint,
  loadCheckpoint,
} from '../gallery/verse/corpus.mjs'

const source = read(new URL('../gallery/verse/sim.vey', import.meta.url), 'utf8')
const artifact = compile(source)
const fresh = () => instantiate(artifact)
const tides = prepare(preset('tides'))
const city = prepare(preset('city'))
const close = (x, y, tolerance = 1e-8) =>
  assert.ok(Number.isFinite(x) && Math.abs(x - y) <= tolerance, x + ' vs ' + y)

test('causal example checks and deterministic scalar workload', () => {
  const tests = compile(source, { tests: true })
  for (const entry of tests.manifest.tests) instantiate(tests).call(entry.name)
  const a = fresh(),
    b = instantiate(compile(source, { simd: false, optimize: false }))
  assert.equal(a.call('benchmark'), b.call('benchmark'))
  assert.deepEqual(new Uint8Array(a.exports.memory.buffer), new Uint8Array(b.exports.memory.buffer))
})

test('the analytic backward pass agrees with central differences in every parameter group', () => {
  const vm = fresh(),
    e = vm.exports,
    a = vm.arrays
  initialize(vm, tides, 281)
  const epsilon = 1e-5
  let checked = 0
  for (const start of [0, 37, 93]) {
    e.objective(start, 1)
    const grad = a.gradient.slice()
    const ranges = [
      [0, 26 * 24],
      [3072, 3456],
      [3456, 4032],
      [4032, 4608],
      [4608, 5184],
      [5184, 5760],
      [5760, 6912],
      [6912, 8064],
      [8064, 8064 + 26 * 24],
    ]
    for (const [from, to] of ranges) {
      const picks = []
      for (let i = from; i < to; i++) if (Math.abs(grad[i]) > 1e-7) picks.push(i)
      assert.ok(picks.length >= 6, 'missing gradients from ' + from)
      picks.sort((a, b) => Math.abs(grad[b]) - Math.abs(grad[a]))
      for (let k = 0; k < 6; k++) {
        const i = picks[Math.floor((k * picks.length) / 6)]
        const old = a.weights[i]
        a.weights[i] = old + epsilon
        const plus = e.objective(start, 0)
        a.weights[i] = old - epsilon
        const minus = e.objective(start, 0)
        a.weights[i] = old
        close((plus - minus) / (2 * epsilon), grad[i], 2e-8)
        checked++
      }
    }
  }
  assert.equal(checked, 162)
})

test('future symbols cannot change earlier logits or attention rows', () => {
  const vm = fresh(),
    e = vm.exports,
    a = vm.arrays
  initialize(vm, tides, 12)
  e.objective(0, 1)
  const earlier = a.probabilities.slice(0, 10 * tides.alphabet.length)
  const heads = a.alignment.slice()
  for (let i = 10; i < 17; i++) a.corpus[i] = 1 + ((a.corpus[i] + 9) % (tides.alphabet.length - 1))
  e.objective(0, 1)
  assert.deepEqual(a.probabilities.slice(0, earlier.length), earlier)
  for (let h = 0; h < 2; h++)
    for (let t = 0; t < 16; t++) {
      const row = (h * 16 + t) * 16
      let sum = 0,
        deriv = 0
      for (let i = 0; i < 16; i++) {
        if (t < 10) assert.equal(a.alignment[row + i], heads[row + i])
        if (i > t) {
          assert.equal(a.alignment[row + i], 0)
          assert.equal(a.attentionGrad[row + i], 0)
        }
        sum += a.alignment[row + i]
        deriv += a.attentionGrad[row + i]
      }
      close(sum, 1, 1e-12)
      close(deriv, 0, 1e-12)
    }
})

test('validation-only symbols stay unknown and evaluation never changes training', () => {
  const text = 'abca'.repeat(60) + '😀'.repeat(60)
  const data = prepare(text)
  assert.equal(data.split, 240)
  assert.equal(data.unknown, 60)
  assert.equal(data.alphabet.includes('😀'), false)
  const a = fresh(),
    b = fresh()
  initialize(a, tides, 73)
  initialize(b, tides, 73)
  b.arrays.corpus.fill(0, tides.split)
  for (let i = 0; i < 5; i++) {
    a.exports.train(13, 0.003)
    assess(a)
    generate(a, tides.alphabet, 'the ', 29, 0.65, 533)
    a.exports.objective(47, 1)
  }
  b.exports.train(65, 0.003)
  assert.deepEqual(a.arrays.weights, b.arrays.weights)
  assert.deepEqual(a.arrays.firstMoment, b.arrays.firstMoment)
  assert.equal(a.exports.shuffle.value, b.exports.shuffle.value)
  assert.ok(b.exports.windowStart.value + 16 < tides.split)
  assert.notEqual(a.exports.evaluate(1), b.exports.evaluate(1))
  assert.equal(b.exports.unknown.value, b.exports.measured.value)
})

for (const [presetName, corpus] of [
  ['tides', tides],
  ['city', city],
])
  test(presetName + ' unseen suffix improves from seeded initialization', () => {
    const vm = fresh()
    initialize(vm, corpus, 281)
    const before = assess(vm)
    vm.exports.train(500, 0.003)
    const after = assess(vm)
    assert.ok(after.held < before.held * 0.6)
    assert.ok(after.hits > before.hits)
    const prefix = presetName === 'tides' ? 'the ' : 'the tram '
    const a = generate(vm, corpus.alphabet, prefix, 112, 0.55, 1928)
    const b = generate(vm, corpus.alphabet, prefix, 112, 0.55, 1928)
    assert.equal(a, b)
    assert.equal(Array.from(a).length, 112)
    assert.equal(vm.exports.step.value, 500)
  })

test('checkpoint resumes exactly, detaches from unrelated text and rejects invalid weights atomically', async () => {
  const a = fresh(),
    b = fresh()
  initialize(a, tides, 281)
  a.exports.train(74, 0.003)
  const id = await identity(tides.text)
  const data = checkpoint(a, { alphabet: tides.alphabet, seed: 281, rate: 0.003, id })
  const copy = JSON.parse(JSON.stringify(data))
  assert.equal(loadCheckpoint(b, copy, tides, id).attached, true)
  b.exports.train(48, 0.003)
  a.exports.train(48, 0.003)
  assert.deepEqual(a.arrays.weights, b.arrays.weights)
  assert.deepEqual(a.arrays.secondMoment, b.arrays.secondMoment)
  const existing = b.arrays.weights.slice()
  const wrong = structuredClone(copy)
  wrong.firstMoment[0] = NaN
  assert.throws(() => loadCheckpoint(b, wrong, tides, id), /model/)
  assert.deepEqual(b.arrays.weights, existing)
  assert.equal(loadCheckpoint(b, copy, city, await identity(city.text)).attached, false)
  assert.throws(() => b.exports.train(1, 0.003), WebAssembly.RuntimeError)
  assert.equal(b.exports.trainEnd.value, 0)
  assert.equal(generate(b, tides.alphabet, 'the ', 30, 0.7, 51).length, 30)
})

test('invalid inputs never start training', () => {
  assert.throws(() => prepare('short'), /length/)
  assert.throws(() => prepare('x'.repeat(300)), /alphabet/)
  assert.throws(() => prepare('a\0b'.repeat(70)), /encoding/)
  assert.throws(
    () => prepare(Array.from({ length: 220 }, (_, i) => String.fromCodePoint(0x430 + i)).join('')),
    /alphabet/,
  )
  const vm = fresh()
  initialize(vm, city, 55)
  assert.throws(() => generate(vm, city.alphabet, '?', 10, 0.5, 9), /prompt/)
  assert.throws(() => vm.exports.train(0, 0.01), WebAssembly.RuntimeError)
  assert.throws(() => vm.exports.train(1, 0.2), WebAssembly.RuntimeError)
})

test('training text normalizes combining accents and preserves whole Unicode symbols', () => {
  const decomposed = 'A cafe\u0301 in \u4eac\u90fd \u{1f6a4}\r\n'.repeat(16)
  const canonical = 'A caf\u00e9 in \u4eac\u90fd \u{1f6a4}\n'.repeat(16)
  const a = prepare(decomposed),
    b = prepare(canonical)
  assert.equal(a.text, canonical)
  assert.deepEqual(a.tokens, b.tokens)
  assert(a.alphabet.includes('\u{1f6a4}'))
  assert(!a.alphabet.includes('\u0301'))
  assert.equal(a.symbols.length, Array.from(canonical).length)
})
