// An imported .views.json file is data, never a program. Keep only the
// columns produced by captureViews, even when the file is a CLI response.
const kinds = new Set(['plot', 'bars', 'path', 'scatter', 'heatmap'])
const dimension = n => Number.isSafeInteger(n) && n > 0
const whole = (a, n) => Array.isArray(a) && a.length === n
function text(s, limit) {
  return (
    typeof s === 'string' &&
    s.length <= limit &&
    !!s.trim() &&
    !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/u.test(s) &&
    s.isWellFormed()
  )
}

export function readViews(input) {
  if (input?.format !== 'veyra.views.1' || !Array.isArray(input.views) || input.views.length > 32)
    throw Error('Expected up to 32 charts from veyra view --json.')
  const names = new Set()
  let total = 0
  const views = []
  for (const item of input.views) {
    const { title, kind, count, labels, indices, values, grid } = item ?? {}
    const channels = kind === 'path' || kind === 'scatter' ? 2 : 1
    if (!text(title, 100) || names.has(title)) throw Error('Each chart needs a unique title.')
    names.add(title)
    if (
      !kinds.has(kind) ||
      !dimension(count) ||
      !whole(labels, channels) ||
      !whole(values, channels) ||
      !Array.isArray(indices) ||
      !indices.length
    )
      throw Error('Invalid chart shape.')
    const n = indices.length
    total += n
    if (total > 262144) throw RangeError('A report can contain at most 262144 samples.')
    const view = { title, kind, count, labels: [], indices: [], values: [] }
    if (kind === 'heatmap') {
      const { columns, rows, width, height } = grid ?? {}
      if (
        ![columns, rows, width, height].every(dimension) ||
        columns > width ||
        rows > height ||
        width * height !== count ||
        rows * columns !== n
      )
        throw Error('Invalid heatmap dimensions.')
      view.grid = { columns, rows, width, height }
    } else if (grid !== undefined) throw Error('Only heatmaps have a grid.')
    let last = -1
    for (let i = 0; i < n; i++) {
      const index = indices[i]
      if (!Number.isSafeInteger(index) || index <= last || index >= count)
        throw Error('Sample indices must increase within the original data.')
      if (view.grid) {
        const { columns, width } = view.grid
        // Every sampled row must contain the same columns and refer to
        // one real source row. Never invent locations for imported pixels.
        const first = indices[i - (i % columns)]
        if (
          Math.floor(first / width) !== Math.floor(index / width) ||
          index % width !== indices[i % columns] % width
        )
          throw Error('Heatmap samples do not form a rectangular grid.')
      }
      last = index
      view.indices.push(index)
    }
    for (let j = 0; j < channels; j++) {
      if (!text(labels[j], 65536) || !whole(values[j], n))
        throw Error('Expected a named channel with one value per index.')
      view.labels.push(labels[j])
      const row = []
      for (let i = 0; i < n; i++) {
        const value = values[j][i]
        // The CLI uses "-0" for numbers that JSON.stringify would round to 0.
        if (value !== null && value !== '-0' && !Number.isFinite(value))
          throw Error('View samples must be finite numbers or null for a gap.')
        row.push(value === '-0' ? -0 : value)
      }
      view.values.push(row)
    }
    views.push(view)
  }
  return { format: 'veyra.views.1', views }
}

function mismatch(a, b) {
  if (a.kind !== b.kind) return 'Chart type changed.'
  if (a.labels.some((s, i) => s !== b.labels[i])) return 'Channel names or order changed.'
  if (a.count !== b.count) return 'Source length changed.'
  if (a.grid && ['width', 'height', 'columns', 'rows'].some(key => a.grid[key] !== b.grid[key]))
    return 'Grid dimensions changed.'
  if (a.indices.length !== b.indices.length || a.indices.some((x, i) => x !== b.indices[i]))
    return 'Recorded indices differ. Try the same sample limit.'
}

// Kept pure and self-contained so an offline report can repeat this exact
// calculation. A decision is true at the cut-off, including equality.
export function countCrossings(a, b, threshold, mask) {
  let up = 0,
    down = 0,
    gaps = 0,
    first = null
  for (let i = 0; i < b.indices.length; i++) {
    const x = a.values[0][i],
      y = b.values[0][i]
    const direction =
      x === null || y === null ? null : Number(y >= threshold) - Number(x >= threshold)
    if (mask) mask.push(direction)
    if (direction === null) gaps++
    if (!direction) continue
    first ??= b.indices[i]
    if (direction === 1) up++
    else down++
  }
  return { threshold, up, down, gaps, first }
}

// Both inputs have passed readViews. Match by declaration title so reordering
// views in the source cannot pair a chart with an unrelated data set.
export function diffReports(before, after, { threshold } = {}) {
  if (threshold !== undefined && !Number.isFinite(threshold)) throw Error('Use a finite threshold.')
  const prior = new Map(before.views.map((v, i) => [v.title, i]))
  const views = after.views.map(b => {
    const title = b.title
    const previous = prior.get(title)
    if (previous === undefined) return { title, status: 'added' }
    prior.delete(title)
    const a = before.views[previous]
    const reason = mismatch(a, b)
    if (reason) return { title, status: 'incompatible', reason }
    let first = null,
      peak = null,
      changed = 0,
      gaps = 0,
      largest = 0
    for (let i = 0; i < b.indices.length; i++) {
      let different = false,
        gap = false
      for (let j = 0; j < b.values.length; j++) {
        const x = a.values[j][i],
          y = b.values[j][i]
        if (x === null || y === null) gap = true
        if (x === y) continue
        different = true
        if (x === null || y === null) continue
        const size = Math.abs(y - x)
        // The subtraction of two finite doubles can overflow. Compare
        // half-distances only in that case, and mark the size as unavailable.
        const overflow = !Number.isFinite(size)
        const rank = overflow ? Math.abs(y / 2 - x / 2) : size
        if (!peak || (peak.overflow === overflow ? rank > largest : overflow)) {
          largest = rank
          peak = { index: b.indices[i], channel: j, size: overflow ? null : size, overflow }
        }
      }
      if (gap) gaps++
      if (different) {
        changed++
        first ??= b.indices[i]
      }
    }
    return {
      title,
      status: 'matched',
      previous,
      samples: b.indices.length,
      changed,
      gaps,
      first,
      peak,
      ...(threshold !== undefined && b.values.length === 1
        ? { crossings: countCrossings(a, b, threshold) }
        : {}),
    }
  })
  return { format: 'veyra.views.diff.1', views, removed: [...prior.keys()] }
}

export function compareViews(before, after, options) {
  return diffReports(readViews(before), readViews(after), options)
}
