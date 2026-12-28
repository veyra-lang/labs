export function growthBytes(manifest, exports) {
  if (!manifest.growth) return manifest.memory
  let n = manifest.growth.start
  for (const a of manifest.arrays)
    if (a.flex) {
      const count = exports[a.flex.room].value
      const base = exports[a.flex.start].value
      if (count < 0 || count > a.size || base < 0 || base + a.offset > manifest.growth.maximum)
        throw RangeError('Invalid collection region')
      n = Math.max(n, a.offset + base + count * a.flex.step)
    }
  if (n > exports.memory.buffer.byteLength) throw RangeError('Invalid collection capacity')
  return n
}
