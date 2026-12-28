import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { decode, encode } from '../gallery/sound/wav.mjs'

const source = read(new URL('../gallery/sound/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
const rate = 24000
const tr = (_, en) => en
function studio() {
  const { exports: e, arrays: a } = instantiate(module)
  return { e, a, get: key => e[key].value }
}

// Independent direct projection at the original rate. The app uses a
// folded sum and a recurrence. This reference neither folds nor resamples.
function energy(value, hz, lo, hi, hann = true) {
  let x = 0,
    y = 0
  for (let i = lo; i < hi; i++) {
    const phase = (i * 2 * Math.PI * hz) / rate
    const weight = hann ? 0.5 - 0.5 * Math.cos(((i - lo + 0.5) / (hi - lo)) * 2 * Math.PI) : 1
    x += value[i] * weight * Math.cos(phase)
    y += value[i] * weight * Math.sin(phase)
  }
  return 20 * Math.log10(Math.max(1e-6, (Math.hypot(x, y) * (hann ? 4 : 2)) / (hi - lo)))
}

test('Deep Frequency models a delayed interference band without audio samples', () => {
  const { e, a, get } = studio()
  e.calibration(true)
  const n = get('length')
  assert.equal(n, rate * 8)
  e.brush(n, 4 * rate, 58, 58, 3)
  assert.equal(get('hz'), 60)
  assert.equal(get('first'), 4 * rate)
  assert.equal(get('last'), n)
  assert.ok(get('difference') > 20)
  const col = t => Math.floor((192 * t) / 8)
  assert(a.water[col(6) * 171 + 20] > a.water[col(3) * 171 + 20] + 25)
  assert.ok(a.water.every(Number.isFinite))
  for (const name of ['input', 'clean', 'removed']) assert(a[name].every(x => x === 0))
  // Check every displayed value independently using the complex transfer
  // function coefficients of the actual forward-backward filter.
  for (const center of [20, 60, 182, 353])
    for (const width of [0.5, 9, 25]) {
      e.filter(center, width, 3)
      const power = (f, k) => {
        const w = (2 * Math.PI * center * k) / rate
        const alpha = (Math.sin(w) * width) / (2 * center * k)
        const b = 1 / (1 + alpha),
          a = -2 * Math.cos(w) * b,
          c = (1 - alpha) * b
        const t = (2 * Math.PI * f) / rate
        const numerator = Math.hypot(
          b + a * Math.cos(t) + b * Math.cos(t * 2),
          a * Math.sin(t) + b * Math.sin(t * 2),
        )
        const denominator = Math.hypot(
          1 + a * Math.cos(t) + c * Math.cos(t * 2),
          a * Math.sin(t) + c * Math.sin(t * 2),
        )
        return (numerator / denominator) ** 4
      }
      for (let i = 0; i < 341; i++) {
        const values = [-0.375, -0.125, 0.125, 0.375].map(d => {
          const f = 20 + i + d
          return power(f, 1) * power(f, 2) * power(f, 3)
        })
        const expected = Math.max(
          -120,
          a['bin.before'][i] + 10 * Math.log10(values.reduce((acc, t) => acc + t, 0) / 4),
        )
        assert(Math.abs(a['bin.after'][i] - expected) < 0.0001)
      }
    }
  e.analyse(rate)
  e.filter(60, 4, 3)
  assert.equal(get('diagram'), 0)
  assert.equal(get('difference'), 0)
})

test('Deep Frequency: the readout cannot mistake a 2060 Hz line for residual 60 Hz', () => {
  const { e, a, get } = studio()
  const n = 8 * rate
  for (let i = 0; i < n; i++) {
    const t = (i * 2 * Math.PI) / rate
    a.input[i] =
      0.15 * Math.sin(60 * t) +
      0.18 * Math.sin(119 * t) +
      0.2 * Math.sin(273 * t) +
      0.4 * Math.sin(2060 * t)
  }
  e.analyse(n)
  for (const [lo, hi, width] of [
    [4 * rate, n, 4],
    [42316, 103477, 4],
    [123, rate + 123, 0.5],
    [190000, 96000, 16],
  ]) {
    e.region(lo, hi)
    e.filter(60, width, 1)
    const first = get('first'),
      last = get('last')
    const before = energy(a.input, 60, first, last),
      after = energy(a.clean, 60, first, last)
    assert.ok(Math.abs(before - a['bin.before'][40]) < 0.001)
    assert.ok(Math.abs(after - a['bin.after'][40]) < 0.001)
    assert.ok(Math.abs(before - after - get('difference')) < 0.001)
    assert.deepEqual(a.clean.subarray(0, first), a.input.subarray(0, first))
    assert.deepEqual(a.clean.subarray(last, n), a.input.subarray(last, n))
  }
})

test('Deep Frequency: brush coordinates clamp, reverse, snap to a local peak and stay isolated at both edges', () => {
  const { e, a, get } = studio()
  const n = 12 * rate
  for (let i = 0; i < n; i++) a.input[i] = 0.8 * Math.sin((i * 2 * Math.PI * 88) / rate)
  e.analyse(n)
  e.brush(n - 3, -490, 92, 86, 5)
  assert.equal(get('first'), 0)
  assert.equal(get('last'), n - 3)
  assert.equal(get('width'), 6)
  assert.equal(get('harmonics'), 3)
  assert.equal(get('hz'), 88)
  assert.ok(get('difference') > 40)
  e.brush(n + 1, n + 9, 90, 90, 1)
  assert.equal(get('first'), n - rate / 4)
  assert.equal(get('last'), n)
  assert.equal(a.clean[n - 1], a.input[n - 1])
  assert.equal(a.clean[n - rate / 4], a.input[n - rate / 4])
  e.filter(87, 0, 0)
  assert.equal(get('hz'), 87)
  assert.equal(get('width'), 0.5)
  assert.equal(get('harmonics'), 1)
  assert.ok(a.clean.every(Number.isFinite))
  a.input.fill(0)
  e.analyse(1)
  e.filter(360, 25, 3)
  assert.equal(get('difference'), 0)
  assert.equal(get('peak'), 0)
})

test('Deep Frequency: a full-scale 16-bit import round-trips exactly, including odd RIFF chunks', async () => {
  const input = Float32Array.from({ length: 65536 }, (_, i) => (i - 32768) / 32768)
  const file = encode(input)
  const { pcm } = await decode(file.buffer, tr)
  assert.deepEqual(pcm, input)
  assert.deepEqual(encode(pcm), file)
  const extra = new Uint8Array(file.length + 10)
  extra.set(file.subarray(0, 12))
  extra.set([74, 85, 78, 75, 1, 0, 0, 0, 70, 0], 12)
  extra.set(file.subarray(12), 22)
  new DataView(extra.buffer).setUint32(4, extra.length - 8, true)
  assert.deepEqual((await decode(extra.buffer, tr)).pcm, input)
  await assert.rejects(decode(file.slice(0, -1).buffer, tr), /PCM WAV/)
  await assert.rejects(decode(encode(input.slice(0, rate - 1)).buffer, tr), /at least one/)
})

test('Deep Frequency: stereo downmix and twelve-second truncation never change the sample rate', async () => {
  const channels = new Float32Array(2 * rate * 13)
  for (let i = 0; i < channels.length; i += 2) {
    channels[i] = 0.25
    channels[i + 1] = -0.125
  }
  const bytes = encode(channels)
  const header = new DataView(bytes.buffer)
  header.setUint16(22, 2, true)
  header.setUint16(32, 4, true)
  header.setUint32(28, rate * 4, true)
  const { pcm, trimmed } = await decode(bytes.buffer, tr)
  assert.equal(trimmed, true)
  assert.equal(pcm.length, 12 * rate)
  assert.ok(pcm.every(x => x === 0.0625))
})
