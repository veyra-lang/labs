// Check every binary32 NaN bit pattern and a broad sample of binary64
// words. The reference uses JavaScript's IEEE classification, while the
// serializer operates on integer words and never mutates the source.
import assert from 'node:assert/strict'
import { canonicalFloatBytes } from '../labs/src/index.mjs'

let count32 = 0,
  count64 = 0,
  state = 116041
const random = () => {
  state ^= state << 13
  state ^= state >>> 17
  state ^= state << 5
  return state >>> 0
}
const width = 65536
const buf = new Uint32Array(width)
for (const base of [0x7f800000, 0xff800000]) {
  for (let first = 0; first < 0x800000; first += width) {
    for (let i = 0; i < width; i++) buf[i] = base + first + i
    const packet = canonicalFloatBytes(new Float32Array(buf.buffer))
    const view = new DataView(packet.buffer)
    for (let i = 0; i < width; i++) {
      assert.equal(buf[i], base + first + i)
      assert.equal(view.getUint32(4 * i, true), first + i === 0 ? base : 0x7fc00000)
      if (first + i !== 0) count32++
    }
  }
}
assert.equal(count32, 2 * (2 ** 23 - 1))
const wide = new Float64Array(buf.buffer)
const words = new BigUint64Array(buf.buffer)
for (let pass = 0; pass < 32; pass++) {
  for (let i = 0; i < buf.length; i++) buf[i] = random()
  for (let i = 0; i < words.length; i += 2) words[i] |= 0x7ff0000000000000n
  const saved = words.slice()
  const bytes = canonicalFloatBytes(wide)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < words.length; i++) {
    assert.equal(saved[i], words[i])
    assert.equal(
      view.getBigUint64(8 * i, true),
      Number.isNaN(wide[i]) ? 0x7ff8000000000000n : words[i],
    )
    count64++
  }
}
assert.equal(count64, 2 ** 20)
console.log(
  'Canonical wire bytes verified for',
  count32,
  'binary32 NaNs and',
  count64,
  'binary64 inputs.',
)
