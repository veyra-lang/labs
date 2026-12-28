// Descriptive rule carried over from the previous keyed-list report.
// This does not assign a confidence level or a probability of future wins.
export function median(values) {
  const v = values.slice().sort((x, y) => x - y)
  return (v[v.length >> 1] + v[(v.length - 1) >> 1]) / 2
}
export function paired(x, y) {
  if (x.length !== y.length || !x.length) throw Error('Expected two nonempty paired series')
  const left = median(x),
    right = median(y)
  const wins = x.filter((v, i) => v < y[i]).length,
    losses = x.filter((v, i) => v > y[i]).length
  const limit = 0.75 * x.length
  const status =
    !left || !right
      ? 'short'
      : wins >= limit && left <= 0.95 * right
        ? 'lower'
        : losses >= limit && right <= 0.95 * left
          ? 'higher'
          : 'close'
  return { left, right, wins, losses, ties: x.length - wins - losses, status }
}
export function compareRows(rows, metric, a, b) {
  const pair = rows.map(({ name, versions }) => ({
    name,
    ...paired(versions[a][metric], versions[b][metric]),
  }))
  const count = key => pair.filter(t => t.status === key).length
  return {
    pair,
    lower: count('lower'),
    close: count('close'),
    higher: count('higher'),
    short: count('short'),
  }
}
