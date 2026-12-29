import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/voice/sim.vey', import.meta.url), 'utf8')
const artifact = compile(source)
const fresh = () => instantiate(artifact)

test('motion checks in Veyra and bitwise-equivalent portable workload', () => {
  for (const options of [{ tests: true }, { tests: true, simd: false, optimize: false }]) {
    const checked = compile(source, options)
    for (const entry of checked.manifest.tests) instantiate(checked).call(entry.name)
  }
  const main = fresh(),
    plain = instantiate(compile(source, { simd: false, optimize: false }))
  for (let i = 0; i < 5; i++) {
    assert.equal(main.call('benchmark'), 2)
    assert.equal(plain.call('benchmark'), 2)
  }
  assert.deepEqual(
    new Uint8Array(main.exports.memory.buffer),
    new Uint8Array(plain.exports.memory.buffer),
  )
  for (const state of main.manifest.globals)
    assert.equal(main.exports[state.name].value, plain.exports[state.name].value)
})

// Independent camera fixtures. These shapes, timings and colours do not
// import the examples used by the page. Every measurement goes through RGBA.
function movie(vm, mode, kind, variant, { visible = false, missing = 0, steps = 56 } = {}) {
  const {
    arrays: { pixels },
    exports: e,
  } = vm
  e.begin(mode, true)
  const frame = new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.length / 4)
  const rgba = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
  const trail = []
  for (let i = 0; i < steps; i++) {
    const time = i / (steps - 1)
    const t = time + 0.035 * Math.sin(time * Math.PI * 2) * Math.cos(variant * 1.35)
    const offset = Math.round(2.5 * Math.sin(variant))
    if (mode) {
      frame.fill(rgba(242, 236, 222))
      const x = Math.round(15 + offset + 94 * t)
      const y = Math.round(
        35 + offset + (17 + variant * 0.4) * Math.sin(2 * Math.PI * kind * t + 0.03 * variant),
      )
      trail.push(x + y * 128)
      if (visible) for (const at of trail) frame[at] = rgba(30, 43, 59)
      frame[247] = rgba(2, 189, 218)
      if (i >= missing)
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            frame[(y + dy) * 128 + x + dx] = rgba(6, 178, 203)
          }
    } else {
      const k = 1 + Math.cos(variant) * 0.12
      const color = (r, g, b) => rgba(Math.round(k * r), Math.round(k * g), Math.round(k * b))
      frame.fill(color(178, 140, 110))
      const pulse = Math.sin(Math.PI * kind * t) ** 2
      const rx = 29 + 3 * pulse,
        ry = 6 + 14 * pulse
      for (let y = -20; y <= 20; y++)
        for (let x = -32; x <= 32; x++) {
          const at = (y + 39 + offset) * 128 + x + 64 + offset
          if ((x / rx) ** 2 + (y / ry) ** 2 < 1) frame[at] = color(185, 65, 84)
          if ((x / (rx - 5)) ** 2 + (y / (1 + pulse * 12)) ** 2 < 1) frame[at] = color(52, 21, 34)
        }
      // A detached dark mark should not widen the mouth.
      for (let y = 9; y < 12; y++) frame.fill(color(55, 28, 21), y * 128 + 36, y * 128 + 46)
    }
    e.sample(time * 2.5)
  }
  return e.prepare()
}

for (const mode of [0, 1])
  test((mode ? 'pen' : 'mouth') + ' learns two takes and rejects new motion', () => {
    const vm = fresh(),
      e = vm.exports
    for (let kind = 1; kind <= 2; kind++)
      for (let v = 0; v < 2; v++) {
        assert.equal(movie(vm, mode, kind, v), 0)
        assert.equal(e.learn(kind - 1), v + 1)
      }
    for (const v of [3, 4, 5])
      for (const kind of [1, 2]) {
        assert.equal(movie(vm, mode, kind, v, { visible: v % 2 === 1, steps: 45 + v }), 0)
        assert.equal(e.recognize(), kind - 1)
        assert.ok(e.distance.value < e.limit.value && e.runner.value > e.distance.value)
      }
    assert.equal(movie(vm, mode, 4, 4), 0)
    assert.ok([-9, -10].includes(e.recognize()))
    e.begin(mode, false)
    assert.equal(e.examples(0), 0)
    e.begin(mode, true)
    assert.equal(e.examples(0), 2)
    e.erase(0)
    assert.equal(e.examples(0), 0)
  })

test('fixed colour tip path is independent of ink, while a long occlusion fails', () => {
  const vm = fresh(),
    e = vm.exports
  assert.equal(movie(vm, 1, 1, 0), 0)
  const hidden = vm.arrays['raw.x'].slice()
  assert.equal(movie(vm, 1, 1, 0, { visible: true }), 0)
  assert.deepEqual(vm.arrays['raw.x'], hidden)
  assert.equal(movie(vm, 1, 1, 0, { missing: 9 }), -2)
  assert.equal(e.recognize(), -1)
  assert.equal(e.learn(1), -1)
  assert.equal(e.examples(1), 0)
})

test('the margin rule declines an equal match even inside both distance limits', () => {
  const vm = fresh(),
    e = vm.exports
  e.begin(1, true)
  // Isolate the classifier from segmentation with deliberately equidistant
  // feature traces. The RGBA tests above cover the full acquisition path.
  function query(offset) {
    vm.arrays['query.x'].fill(offset)
    e.ready.value = 1
  }
  for (const id of [0, 1])
    for (const take of [0, 1]) {
      query(0.07 * id + 0.006 * take)
      assert.equal(e.learn(id), take + 1)
    }
  query(0.038)
  assert.equal(e.recognize(), -10)
  assert.ok(e.distance.value < e.limit.value)
  assert.equal(e.result.value, -1)
  query(0.012)
  assert.equal(e.learn(0), 3)
  assert.equal(e.learn(0), -4)
  query(0.4)
  assert.equal(e.recognize(), -9)
  assert.equal(e.result.value, -1)
})

import { readDictionary, saveDictionary, dictionaryLimit } from '../gallery/voice/dictionary.mjs'

const encoded = data => new TextEncoder().encode(JSON.stringify(data))
const words = () => {
  const names = Array(8).fill(null)
  names[0] = ['Rio', 'Spanish']
  names[7] = ['\u4eac\u90fd', 'Japanese']
  return names
}
function enrol(vm, mode) {
  for (const [slot, kind] of [
    [0, 1],
    [7, 2],
  ])
    for (const variant of [0, 1, 2]) {
      assert.equal(movie(vm, mode, kind, variant), 0)
      assert.equal(vm.exports.trainingTake(), 0)
      assert.equal(vm.exports.learn(slot), variant + 1)
      assert.equal(vm.exports.trainingTake(), 1)
    }
  return JSON.parse(saveDictionary(vm, mode, words()))
}

for (const mode of [0, 1])
  test(
    (mode ? 'Pen' : 'Lip') +
      ' dictionaries preserve only the selected measurements and survive a real recognition',
    () => {
      const vm = fresh(),
        next = fresh()
      const data = enrol(vm, mode)
      const other = enrol(next, 1 - mode)
      const before = next.arrays['words.size'].slice()
      assert.deepEqual(Object.keys(data), ['format', 'kind', 'words'])
      assert.deepEqual(
        data.words.map(w => w.slot),
        [0, 7],
      )
      for (const word of data.words) {
        assert.deepEqual(Object.keys(word), ['slot', 'word', 'language', 'examples'])
        for (const trace of word.examples) {
          assert.equal(trace.length, 48 * (mode ? 2 : 4))
          assert.ok(trace.every(Number.isFinite))
        }
      }
      const upload = encoded(data)
      assert.ok(upload.byteLength < dictionaryLimit)
      const staged = readDictionary(next, upload)
      assert.equal(staged.mode, mode)
      assert.equal(staged.words, 2)
      assert.equal(staged.examples, 6)
      assert.deepEqual(staged.names, words())
      assert.deepEqual(next.arrays['words.size'], before)
      staged.apply()
      assert.throws(() => staged.apply())
      assert.deepEqual(JSON.parse(saveDictionary(next, mode, staged.names)), data)
      assert.deepEqual(JSON.parse(saveDictionary(next, 1 - mode, words())), other)
      for (const [kind, expected] of [
        [1, 0],
        [2, 7],
      ]) {
        assert.equal(movie(next, mode, kind, 0), 0)
        assert.equal(next.exports.trainingTake(), 1)
        for (const unit of [vm, next]) {
          assert.equal(movie(unit, mode, kind, 5, { steps: 53 }), 0)
          assert.equal(unit.exports.trainingTake(), 0)
          assert.equal(unit.exports.recognize(), expected)
        }
        for (const name of ['closest', 'runner', 'distance', 'limit'])
          assert.equal(vm.exports[name].value, next.exports[name].value)
        assert.deepEqual(vm.arrays.scores, next.arrays.scores)
      }
      assert.equal(movie(next, mode, 4, 0), 0)
      assert.ok([-9, -10].includes(next.exports.recognize()))
    },
  )

test('Reject damaged imports and discarded previews without changing even one byte of the live dictionary', () => {
  const vm = fresh()
  const data = enrol(vm, 1)
  const initial = new Uint8Array(vm.exports.memory.buffer).slice()
  const unchanged = () => assert.deepEqual(new Uint8Array(vm.exports.memory.buffer), initial)
  for (const change of [
    f => (f.format = 'veyra.motion.2'),
    f => (f.kind = 'lips'),
    f => (f.extra = 'image payload'),
    f => (f.words[0].word = '\u202edirection'),
    f => (f.words[0].word = ''),
    f => (f.words[0].language = 'L'.repeat(25)),
    f => (f.words[1].slot = 0),
    f => (f.words[1].slot = 8),
    f => Object.assign(f.words[1], { word: 'RIO', language: 'Spanish' }),
    f => f.words[0].examples.push(f.words[0].examples[0]),
    f => f.words[1].examples[0].pop(),
    f => (f.words[1].examples[0][18] = null),
    f => (f.words[1].examples[0][0] = 0.5012),
    f => f.words[1].examples[0].fill(0),
    f => (f.words[1].examples[1] = f.words[1].examples[0]),
    f => (f.words[1].examples[1] = f.words[0].examples[2]),
  ]) {
    const bad = structuredClone(data)
    change(bad)
    assert.throws(() => readDictionary(vm, encoded(bad)), String(change))
    unchanged()
  }
  for (const bad of [Uint8Array.of(0xff), new Uint8Array(dictionaryLimit + 1)])
    assert.throws(() => readDictionary(vm, bad))
  const draft = readDictionary(vm, encoded(data))
  draft.discard()
  assert.throws(() => draft.apply())
  unchanged()
  vm.exports.begin(1, false)
  assert.equal(vm.exports.restoreTake(0), -12)
})
