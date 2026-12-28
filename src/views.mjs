// Charts are a host operation. The compiler records checked names and shapes.
// The guest executes no plotting instructions and owns no display buffers.
export { readViews, compareViews } from './view-diff.mjs'
export { mountViews, viewsHTML } from './views-ui.mjs'
const kinds = new Set(['plot', 'bars', 'path', 'scatter', 'heatmap'])
const at = (i, n, extent) =>
  n === 1 ? Math.floor((extent - 1) / 2) : Math.round((i * (extent - 1)) / (n - 1))
function shape(width, height, budget) {
  if (width * height <= budget) return [width, height]
  // Keep the aspect of non-square fields, including wide single-row maps.
  const ideal = Math.sqrt((budget * width) / height)
  const columns = Math.max(1, Math.min(width, budget, Math.floor(ideal)))
  const rows = Math.max(1, Math.min(height, Math.floor(budget / columns)))
  return [columns, rows]
}
export function captureViews(vm, { maxPoints = 65536 } = {}) {
  if (!Number.isInteger(maxPoints) || maxPoints < 128 || maxPoints > 262144)
    throw RangeError('Set maxPoints between 128 and 262144.')
  const specs = vm.manifest?.views ?? []
  if (!Array.isArray(specs) || specs.length > 32) throw RangeError('Invalid view count.')
  const share = Math.floor(maxPoints / Math.max(1, specs.length))
  return {
    format: 'veyra.views.1',
    views: specs.map(({ title, kind, channels, width, height, count }) => {
      const xy = kind === 'path' || kind === 'scatter'
      if (
        !kinds.has(kind) ||
        typeof title !== 'string' ||
        title.length > 100 ||
        !Number.isSafeInteger(count) ||
        count <= 0 ||
        !Array.isArray(channels) ||
        channels.length !== (xy ? 2 : 1)
      )
        throw Error('Invalid view description.')
      const sources = channels.map(({ key, label }) => {
        const a = Object.hasOwn(vm.arrays, key) && vm.arrays[key]
        if (
          typeof key !== 'string' ||
          typeof label !== 'string' ||
          label.length > 65536 ||
          !ArrayBuffer.isView(a) ||
          a.length !== count
        )
          throw Error('Missing or mismatched view channel.')
        return a
      })
      const indices = []
      let grid
      if (kind === 'heatmap') {
        if (
          !Number.isInteger(width) ||
          !Number.isInteger(height) ||
          width < 1 ||
          height < 1 ||
          width * height !== count
        )
          throw Error('Invalid heatmap shape.')
        const [columns, rows] = shape(width, height, share)
        grid = { columns, rows, width, height }
        for (let i = 0; i < rows; i++) {
          const base = at(i, rows, height) * width
          for (let j = 0; j < columns; j++) indices.push(base + at(j, columns, width))
        }
      } else {
        const n = Math.min(share, count)
        for (let i = 0; i < n; i++) indices.push(at(i, n, count))
      }
      const values = sources.map(a => indices.map(i => (Number.isFinite(a[i]) ? a[i] : null)))
      return {
        title,
        kind,
        count,
        labels: channels.map(c => c.label),
        indices,
        values,
        ...(grid ? { grid } : {}),
      }
    }),
  }
}
