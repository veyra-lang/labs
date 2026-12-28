// In-memory parser fixtures made of constant code words and a handful of
// discontinuities. No playback device, user files or external data.
export function numericFile({ sr = 44100, bits = 24, type = 1, channels = 2, duration = 15 } = {}) {
  const align = (channels * bits) / 8,
    frames = sr * duration + 11,
    count = frames * align
  const offset = 54
  const bytes = Buffer.alloc(offset + count + (count & 1) + 12)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEJUNK', 8)
  bytes.writeUInt32LE(1, 16)
  bytes[20] = 121
  bytes.write('fmt ', 22)
  bytes.writeUInt32LE(16, 26)
  bytes.writeUInt16LE(type, 30)
  bytes.writeUInt16LE(channels, 32)
  bytes.writeUInt32LE(sr, 34)
  bytes.writeUInt32LE(sr * align, 38)
  bytes.writeUInt16LE(align, 42)
  bytes.writeUInt16LE(bits, 44)
  bytes.write('data', 46)
  bytes.writeUInt32LE(count, 50)
  bytes.write('JUNK', bytes.length - 12)
  bytes.writeUInt32LE(4, bytes.length - 8)
  bytes.write('keep', bytes.length - 4)
  for (let i = 0; i < frames; i++)
    for (let ch = 0; ch < channels; ch++) {
      const at = offset + i * align + (ch * bits) / 8
      const stop = sr * 12 + 831 + ch * 1703
      const x = ch === 0 ? (i < stop ? 0.25 : -0.5) : i < stop ? -0.125 : 0.375
      if (type === 3) bytes.writeFloatLE(x, at)
      else if (bits === 8) bytes[at] = 128 + x * 128
      else bytes.writeIntLE(x * 2 ** (bits - 1), at, bits / 8)
    }
  function value(buffer, i, ch) {
    const at = offset + i * align + (ch * bits) / 8
    if (type === 3) return buffer.readFloatLE(at)
    if (bits === 8) return (buffer[at] - 128) / 128
    return buffer.readIntLE(at, bits / 8) / 2 ** (bits - 1)
  }
  return { bytes, frames, sr, offset, align, channels, bits, type, value }
}
