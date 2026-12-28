import test from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync as file } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { inspectWav, readWindow, previewChannel, exportWav, limit } from '../gallery/sound/wav.mjs'
import { numericFile } from './sound-window-data.mjs'

const src = file(new URL('../gallery/sound/sim.vey', import.meta.url), 'utf8')
const artifact = compile(src)
const tr = (_, en) => en
const data = async ({ data }) => Buffer.from(await data.arrayBuffer())

// Independent direct-form recurrence using the two preceding inputs and
// outputs. Compare across every boundary in both sweep directions.
test('A streamed pass matches a single native-rate recurrence in both directions', () => {
  for (const profile of [artifact, compile(src, { simd: false, optimize: false })]) {
    const { arrays: a, exports: e } = instantiate(profile)
    const block = a.sourceBlock
    for (const sr of [16000, 22050, 44100, 48000, 96000])
      for (const reverse of [false, true]) {
        const n = block.length * 2 + 73
        const values = Float64Array.from({ length: n }, (_, i) =>
          i < 8191 ? 0.25 : i > 9124 ? -0.5 : 0.125,
        )
        const result = new Float64Array(n)
        const w = (2 * Math.PI * 62) / sr,
          t = (Math.sin(w) * 3.5) / (62 * 2)
        const b = 1 / (1 + t),
          c = (1 - t) * b,
          f = -2 * Math.cos(w) * b
        let x1 = 0,
          x2 = 0,
          y1 = 0,
          y2 = 0
        e.beginBand(sr, 62, 3.5)
        for (let j = 0; j < n; j++) {
          const i = reverse ? n - 1 - j : j
          const x = values[i]
          const y = b * (x + x2) + f * (x1 - y1) - c * y2
          result[i] = y
          x2 = x1
          x1 = x
          y2 = y1
          y1 = y
        }
        for (let j = 0; j < n; j += block.length) {
          const len = Math.min(n - j, block.length),
            start = reverse ? n - j - len : j
          block.set(values.subarray(start, start + len))
          e.filterBlock(len, reverse)
          for (let i = 0; i < len; i++) assert.ok(Math.abs(block[i] - result[start + i]) < 3e-10)
        }
      }
    assert.throws(() => e.filterBlock(block.length + 1, 0))
    assert.throws(() => e.fadeBlock(7, 15, 20, 24000))
    assert.throws(() => e.beginBand(1, 60, 4))
  }
})

for (const format of [
  { sr: 16000, bits: 8, channels: 1 },
  { sr: 22050, bits: 16, channels: 2 },
  { sr: 24000, bits: 16, channels: 1 },
  { sr: 44100, bits: 24, channels: 2 },
  { sr: 48000, bits: 32, channels: 2 },
  { sr: 96000, bits: 32, type: 3, channels: 2 },
])
  test(
    'Native window preserves the file and channel codes · ' + JSON.stringify(format),
    async () => {
      const sample = numericFile(format)
      const { bytes, frames, sr, offset, align, channels, bits, type, value } = sample
      const source = new Blob([bytes]),
        requests = []
      const file = {
        size: source.size,
        slice(start, end) {
          requests.push([start, end])
          return source.slice(start, end)
        },
      }
      const info = await inspectWav(file, tr)
      assert.equal(info.frames, frames)
      assert.equal(info.offset, offset)
      assert.equal(info.bits, bits)
      assert.equal(info.type, type)
      assert.equal(info.lastStart, sr * 3 + 11)
      const part = await readWindow(info, info.lastStart)
      assert.equal(part.pcm.length, 288000)
      assert.ok(requests.every(([a, b]) => b - a <= 12 * align * sr))
      assert.equal(requests.filter(([a, b]) => b - a > 16).length, 1)
      if (channels === 2) {
        const left = previewChannel(part, 'left'),
          right = previewChannel(part, 'right')
        assert.equal(left[0], 0.25)
        assert.equal(right[0], -0.125)
        assert.equal(part.pcm[0], 0.0625)
      }
      const vm = instantiate(artifact),
        e = vm.exports
      vm.arrays.input.set(part.pcm)
      e.analyse(part.pcm.length)
      e.region(8 * 24000, 11 * 24000)
      e.filter(60, 4, 3)
      const loaded = { ...part, recording: { ...info, file: source } }
      assert.deepEqual(await data(exportWav(vm, loaded, 'input')), bytes)
      const patch = exportWav(vm, loaded, 'clean')
      const clean = await data(patch),
        removed = await data(exportWav(vm, loaded, 'removed'))
      assert.equal(clean.length, bytes.length)
      assert.equal(removed.length, bytes.length)
      assert.equal(patch.first, 11 * sr + 11)
      assert.equal(patch.last, 14 * sr + 11)
      const a = offset + patch.first * align,
        b = offset + patch.last * align
      assert.deepEqual(clean.subarray(0, a), bytes.subarray(0, a))
      assert.deepEqual(clean.subarray(b), bytes.subarray(b))
      assert.deepEqual(removed.subarray(0, offset), bytes.subarray(0, offset))
      assert.deepEqual(
        removed.subarray(offset + frames * align),
        bytes.subarray(offset + frames * align),
      )
      for (const region of [
        removed.subarray(offset, a),
        removed.subarray(b, offset + frames * align),
      ])
        assert.ok(region.every(x => x === (bits === 8 ? 128 : 0)))
      for (let ch = 0; ch < channels; ch++) {
        let altered = 0,
          maxError = 0
        for (let i = patch.first; i < patch.last; i++) {
          const x = value(bytes, i, ch),
            y = value(clean, i, ch),
            r = value(removed, i, ch)
          maxError = Math.max(maxError, Math.abs(y + r - x))
          if (y !== x) altered++
        }
        assert.ok(altered > 20, 'The actual native channel was unchanged')
        assert.ok(maxError <= (type === 3 ? 1.2e-7 : 0))
        for (const i of [patch.first, patch.last - 1]) {
          assert.equal(value(clean, i, ch), value(bytes, i, ch))
          assert.equal(value(removed, i, ch), 0)
        }
      }
      assert.ok(vm.arrays.sourceBlock.every(n => n === 0))
      assert.ok(vm.arrays.dryBlock.every(n => n === 0))
    },
  )

test('Bounded RIFF parsing and partial windows reject inconsistent inputs', async () => {
  const { bytes, offset } = numericFile({ type: 3, bits: 32 })
  await assert.rejects(inspectWav({ size: limit + 1 }, tr))
  await assert.rejects(inspectWav(new Blob([bytes.subarray(0, -5)]), tr))
  const misaligned = Buffer.from(bytes)
  misaligned.writeUInt16LE(5, 42)
  await assert.rejects(inspectWav(new Blob([misaligned]), tr))
  bytes.writeFloatLE(NaN, offset + 4)
  const info = await inspectWav(new Blob([bytes]), tr)
  await assert.rejects(readWindow(info))
  await assert.rejects(readWindow(info, info.lastStart + 1))
  const part = await readWindow(info, info.lastStart)
  assert.equal(part.count, 12 * info.sr)
})
