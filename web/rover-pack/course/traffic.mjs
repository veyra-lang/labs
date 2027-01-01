// Broad phase for the two longitudinal queries in a pilot decision.
// Rebuild after any teleport and before a new tick. Membership alone
// cannot decide a turn: the pilot checks the exact wrapped gap as usual.
export function neighbours(s, n, length) {
  const width = 8
  const cells = Math.floor(length / width)
  if (cells < 4 || n < 32) return null
  const words = Math.ceil(n / 32)
  const bins = new Uint32Array(cells * words)
  const ids = new Uint16Array(n)
  const scale = cells / length
  let current = false
  function bin(v) {
    const k = Math.floor(v * scale)
    return k >= 0 && k < cells ? k : ((k % cells) + cells) % cells
  }
  function rebuild() {
    bins.fill(0)
    for (let i = 0; i < n; i++) bins[bin(s[i]) * words + (i >>> 5)] |= 1 << (i & 31)
    current = true
  }
  return {
    ids,
    reset() {
      current = false
    },
    candidates(at, speed) {
      // At unusual speeds fall back to the full list. The farthest
      // stationary obstacle is 4 m away. A moving rival can matter from
      // -0.7 through 1.2 + speed * 0.5 m. Use a strict guard at 8 m.
      if (1.2 + speed * 0.5 >= width - 0.001) return n
      if (!current) rebuild()
      const center = bin(at),
        k = center * words
      const prev = (center ? center - 1 : cells - 1) * words
      const next = (center + 1 === cells ? 0 : center + 1) * words
      let count = 0
      // Least significant bit first preserves the original index order
      // even at the finish line. Floating-point additions cannot reorder.
      for (let j = 0; j < words; j++) {
        let mask = bins[prev + j] | bins[k + j] | bins[next + j]
        while (mask) {
          ids[count++] = (j << 5) + 31 - Math.clz32(mask & -mask)
          mask &= mask - 1
        }
      }
      return count
    },
  }
}
