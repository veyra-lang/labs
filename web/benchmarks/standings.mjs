// The interval measures variation within a single run. Derive a separate
// interval for each pair, since Rust can be second, third or further back.
function inProcess(name, target) {
  return name !== 'Python' && (name !== 'Go' || target === 'web')
}
export function interval(left, right, paired) {
  const n = left.length
  if (n < 3 || n !== right.length || n % 2 === 0)
    throw Error('Use an equal, odd number of timing rounds.')
  let state = 421
  const next = () =>
    Math.floor(((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296) * n)
  const a = new Float64Array(n),
    b = new Float64Array(n)
  const sorted = new Float64Array(800)
  for (let k = 0; k < sorted.length; k++) {
    for (let i = 0; i < n; i++) {
      const index = next()
      a[i] = left[index]
      b[i] = right[paired ? index : next()]
    }
    sorted[k] = b.sort()[n >> 1] / a.sort()[n >> 1]
  }
  sorted.sort()
  return [sorted[20], sorted[779]]
}

export function evidence(record, target) {
  const names = Object.keys(record.results)
  const cross = {}
  for (const name of names) {
    if (name === 'Veyra') continue
    const against = record.results[name]
    const paired = inProcess(name, target)
    const bounds = interval(record.results.Veyra.raw, against.raw, paired)
    if (name === 'Rust' && record.ci && (bounds[0] !== record.ci[0] || bounds[1] !== record.ci[1]))
      throw Error('Rust pairing has changed')
    cross[name] = bounds
  }
  const order = names.slice().sort((i, j) => record.results[i].median - record.results[j].median)
  const first = order[0]
  const lead = {}
  for (const name of order.slice(1)) {
    if (first === 'Veyra') lead[name] = cross[name]
    else if (name === 'Veyra') lead[name] = [1 / cross[first][1], 1 / cross[first][0]]
    else
      lead[name] = interval(
        record.results[first].raw,
        record.results[name].raw,
        inProcess(first, target) && inProcess(name, target),
      )
  }
  return { cross, lead, order }
}

export function resultsTable(record, comparison) {
  const { order, cross, lead } = record.standings
  const winner = order[0]
  const next = order[1]
  const best = record.results[winner].median
  const runners = order.slice(1).filter(name => lead[name][0] <= 1)
  const tied = order.filter(name => record.results[name].median === best)
  const pair = cross[comparison]
  const rank = order.map((name, i) => {
    const timing = record.results[name]
    const ratio = timing.median / best
    return {
      name,
      timing,
      ratio,
      rate: 1 / ratio,
      rank: order.findIndex(n => record.results[n].median === timing.median) + 1,
      first: i === 0,
      close: i === 0 ? runners.length > 0 : lead[name][0] <= 1,
      interval: lead[name] ?? null,
    }
  })
  return { winner, next, best, runners, tied, pair, rank }
}

// Rounding an endpoint to 1.000 can contradict the verdict. Add
// digits only near the decision boundary or a tiny positive ratio.
export function ratioText(n) {
  if (n === 1 || n === 0) return n.toFixed(3)
  for (let places = 3; places <= 12; places++) {
    const text = n.toFixed(places)
    if (+text !== 0 && +text !== 1) return text
  }
  return String(n)
}

// Preserve direction for a difference that rounds to 1.00×.
export function multiplier(ratio) {
  if (ratio === 1) return '1×'
  if (ratio > 1 && ratio < 1.005)
    return '+' + ((ratio - 1) * 100).toLocaleString('en-US', { maximumSignificantDigits: 2 }) + '%'
  return ratio.toLocaleString('en-US', { maximumFractionDigits: 2 }) + '×'
}
export function pace(ratio) {
  if (ratio === 1) return 'the same time'
  if (ratio < 1.005) return multiplier(ratio).slice(1) + ' longer'
  return multiplier(ratio) + ' as long'
}
export function verdict(a, bounds, name) {
  const ratio = a[name].median / a.Veyra.median
  if (bounds[0] <= 1 && bounds[1] >= 1) return 'Veyra and ' + name + ' are too close to call.'
  const winner = ratio > 1 ? 'Veyra' : name,
    slower = ratio > 1 ? name : 'Veyra'
  const factor = Math.max(ratio, 1 / ratio)
  return slower + ' took ' + pace(factor) + (factor < 1.005 ? ' than ' : ' as ') + winner + '.'
}
