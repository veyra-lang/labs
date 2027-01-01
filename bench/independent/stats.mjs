import { ids } from './fixtures.mjs'

export const median = values => {
  const a = values.toSorted((x, y) => x - y)
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2
}

export function timing(tasks, indices) {
  return tasks.map(row =>
    Object.fromEntries(
      ids.map(id => {
        const times = row.samples[id]
        const value = median(indices ? indices.map(i => times[i]) : times)
        return [id, value / (row.calls[id] * 1000)]
      }),
    ),
  )
}
export const pairs = ['veyra', 'checked'].flatMap(base =>
  ['cpp', 'rust', 'js'].map(other => [base, other]),
)
function comparison(rows, base, other) {
  const ratios = rows.map(r => r[base] / r[other])
  const sum = id => rows.reduce((s, r) => s + r[id], 0)
  return {
    geometric: Math.exp(ratios.reduce((s, x) => s + Math.log(x), 0) / ratios.length),
    arithmetic: ratios.reduce((s, x) => s + x, 0) / ratios.length,
    whole: sum(base) / sum(other),
    faster: ratios.filter(v => v < 1).length,
    ratios,
  }
}
function interval(values) {
  const s = values.sort((a, b) => a - b)
  return [s[Math.floor(0.025 * s.length)], s[Math.ceil(0.975 * s.length) - 1]]
}
export function summarize(tasks, repeat = 2000) {
  const medians = timing(tasks)
  const measures = pairs.map(([a, b]) => comparison(medians, a, b))
  let state = 3911369
  // Resample paired rounds within each of the ten order positions.
  // Do not resample workloads. These bands describe timing variation only.
  const bootstrap = []
  for (let k = 0; k < repeat; k++) {
    const indices = Array.from({ length: 40 }, (_, i) => {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      return (i % 10) + (state >>> 30) * 10
    })
    const values = timing(tasks, indices)
    bootstrap.push(pairs.map(([a, b]) => comparison(values, a, b)))
  }
  const stats = measures.map((m, j) => {
    const [base, other] = pairs[j]
    const band = interval(bootstrap.map(r => r[j].geometric))
    const bands = m.ratios.map((_, i) => interval(bootstrap.map(r => r[j].ratios[i])))
    return {
      base,
      other,
      ...m,
      band,
      bands,
      lower: bands.filter(pair => pair[1] < 1).length,
      higher: bands.filter(pair => pair[0] > 1).length,
    }
  })
  return { medians, stats }
}
