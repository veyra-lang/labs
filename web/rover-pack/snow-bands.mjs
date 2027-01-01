// Eight strips of the rolling, detailed print map. Each strip remembers
// where wheels might have changed the snow, including its neighbours for
// oblique rays. Empty space can be intersected analytically.
export const BANDS = 8
export function snowBands(rows, cols, cd) {
  const first = new Uint16Array(rows)
  const last = new Uint16Array(rows)
  const bounds = new Float32Array(BANDS * 2)
  const group = rows / BANDS
  let changed = true
  first.fill(cols)
  return {
    bounds,
    clear(row) {
      if (!last[row]) return
      first[row] = cols
      last[row] = 0
      changed = true
    },
    mark(row, lo, hi) {
      if (lo >= hi) return
      if (lo < first[row]) {
        first[row] = lo
        changed = true
      }
      if (hi > last[row]) {
        last[row] = hi
        changed = true
      }
    },
    update() {
      if (!changed) return
      changed = false
      for (let j = 0; j < BANDS; j++) {
        bounds[2 * j] = 1e3
        bounds[2 * j + 1] = -1e3
      }
      for (let j = 0; j < BANDS; j++) {
        let min = cols,
          max = 0
        for (let i = Math.floor(j * group); i < Math.ceil((j + 1) * group); i++) {
          if (first[i] < min) min = first[i]
          if (last[i] > max) max = last[i]
        }
        if (max <= min) continue
        for (let i = j + BANDS - 1; i <= j + BANDS + 1; i++) {
          const k = (i % BANDS) * 2
          bounds[k] = Math.min(bounds[k], (min - 1 - cols / 2) * cd)
          bounds[k + 1] = Math.max(bounds[k + 1], (max + 1 - cols / 2) * cd)
        }
      }
    },
  }
}
