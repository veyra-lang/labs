// The public line contains seven *quantized* motion channels per pose.
// Predict from the last difference, then place equal-significance bytes
// together. The transform is reversible, including wraparound of angles.
// The values fed to takePath are exactly the original bytes.
const PREFIX = 28,
  STEP = 14
export const MAX_LINE = PREFIX + STEP * (360 * 30 + 1)
export const CODEC = 'path-v1'
export function plane(bytes, undo = false) {
  const n = (bytes.length - PREFIX) / STEP
  if (!Number.isInteger(n) || n < 0 || bytes.length > MAX_LINE) throw Error('Invalid replay length')
  const output = new Uint8Array(bytes.length)
  output.set(bytes.subarray(0, PREFIX))
  for (let a = 0; a < 7; a++) {
    let last = 0
    let lo = PREFIX + a * n
    let hi = lo + 7 * n
    for (let p = PREFIX + 2 * a; p < bytes.length; p += STEP) {
      if (undo) {
        last = (last + (bytes[lo++] | (bytes[hi++] << 8))) & 65535
        output[p] = last & 255
        output[p + 1] = last >>> 8
      } else {
        const v = bytes[p] | (bytes[p + 1] << 8)
        const d = v - last
        output[lo++] = d & 255
        output[hi++] = (d >>> 8) & 255
        last = v
      }
    }
  }
  return output
}
export async function pathBytes(bytes, encoding) {
  if (!encoding) return bytes
  if (encoding !== CODEC || bytes.length > MAX_LINE) throw Error('Unsupported replay encoding')
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const data = new Uint8Array(MAX_LINE)
  let pos = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.length > data.length - pos) throw Error('Replay exceeds one run')
      data.set(value, pos)
      pos += value.length
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return plane(data.subarray(0, pos), true)
}
