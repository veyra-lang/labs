// Public order format. The same compact codes are used on both targets.
// Units are whole credits, whole minutes, and individual items.
export const labels = ['City', 'Channel', 'Status', 'Amount', 'Minutes', 'Items']
export const columns = labels.map(name => name.toLowerCase())
export const dimensions = [
  ['Austin', 'Bristol', 'Kyoto', 'Porto'],
  ['web', 'app', 'store'],
  ['paid', 'cancelled', 'refunded'],
]
export const choices = [
  [
    'Unsupported',
    'Order count',
    'Total revenue',
    'Average order',
    'Largest order',
    'Smallest order',
    'Total delivery time',
    'Average delivery time',
    'Longest delivery',
    'Shortest delivery',
    'Items sold',
    'Average items',
    'Most items',
    'Fewest items',
  ],
  ['All orders', 'City', 'Channel', 'Status'],
  ['All cities', ...dimensions[0]],
  ['All channels', ...dimensions[1]],
  ['All statuses', ...dimensions[2]],
  [
    'Alphabetical',
    'Highest first',
    'Lowest first',
    'Top 1',
    'Top 2',
    'Top 3',
    'Bottom 1',
    'Bottom 2',
    'Bottom 3',
  ],
]
export const cap = 65536
export const maxBytes = 4 * 1024 * 1024
export const valueMax = 100000000
const plain = n => Number.isSafeInteger(n) && n >= 0
export function checkPlan(plan) {
  return (
    Array.isArray(plan) &&
    plan.length === 6 &&
    plan.every((n, i) => plain(n) && n < choices[i].length) &&
    (plan[1] !== 0 || plan[5] === 0) &&
    (plan[0] !== 0 || plan.slice(1).every(a => a === 0))
  )
}
export function normalize(cell, col) {
  const value = String(cell).trim()
  if (col < 3) {
    const found = dimensions[col].findIndex(x => x.toLowerCase() === value.toLowerCase())
    if (found < 0) throw RangeError(labels[col] + ' must be ' + dimensions[col].join(', ') + '.')
    return found + 1
  }
  if (!/^[0-9]+$/.test(value) || Number(value) > valueMax)
    throw RangeError(labels[col] + ' must be a whole number from 0 to 100,000,000.')
  return Number(value)
}
export function words(row) {
  return row.map((value, i) => (i < 3 ? dimensions[i][value - 1] : value))
}
export function validRow(row) {
  return (
    Array.isArray(row) &&
    row.length === 6 &&
    row.every((v, i) => plain(v) && (i < 3 ? v > 0 && v <= dimensions[i].length : v <= valueMax))
  )
}
export function csv(rows) {
  if (rows.length > cap || !rows.every(validRow))
    throw RangeError('Check the orders before exporting.')
  return [columns.join(','), ...rows.map(row => words(row).join(','))].join('\r\n') + '\r\n'
}
// A fixed schema with no embedded line breaks. Quoted cells may contain
// commas or doubled quotes. Values still have to pass the column validator.
function cells(line) {
  const values = []
  const cell = /(?:[ \t]*"((?:[^"]|"")*)"[ \t]*|([^",]*))(,|$)/y
  for (;;) {
    const match = cell.exec(line)
    if (!match || values.length >= 6) throw SyntaxError('Expected six comma-separated fields.')
    values.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim())
    if (!match[3]) break
  }
  if (values.length !== 6) throw SyntaxError('Expected six comma-separated fields.')
  return values
}
export function parse(text) {
  if (typeof text !== 'string' || text.length > maxBytes)
    throw RangeError('Choose a CSV under 4 MiB.')
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  const names = cells(lines[0]).map(v => v.toLowerCase())
  const order = columns.map(key => names.indexOf(key))
  if (order.includes(-1))
    throw SyntaxError('Use each column once. The sample has the expected headers.')
  const result = []
  for (let ix = 1; ix < lines.length; ix++) {
    const line = lines[ix]
    if (!line.trim()) continue
    if (result.length >= cap) throw RangeError('Use at most 65,536 orders.')
    try {
      const data = cells(line)
      result.push(order.map((key, c) => normalize(data[key], c)))
    } catch (error) {
      throw new Error('Row ' + (ix + 1) + '. ' + error.message)
    }
  }
  if (!result.length) throw Error('Include at least one order below the header.')
  return result
}
export function sample() {
  let state = 7429
  const dice = limit => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state * limit) / 4294967296)
  }
  return Array.from({ length: 384 }, () => {
    const city = [3, 3, 1, 1, 1, 2, 2, 4, 4, 4, 4][dice(11)],
      channel = 1 + dice(3)
    const status = [1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 3][dice(12)]
    const qty = 1 + dice(5)
    return [
      city,
      channel,
      status,
      qty * ([0, 31, 20, 47, 22][city] + dice(38)),
      [0, 16, 24, 12, 22][city] + dice(29),
      qty,
    ]
  })
}
export function unit(metric) {
  if (metric === 1) return 'orders'
  if (metric < 6) return 'credits'
  if (metric < 10) return 'minutes'
  return 'items'
}
export function writeOrders(memory, rows) {
  if (rows.length > cap || !rows.every(validRow))
    throw RangeError('Expected complete rows in the order schema.')
  for (let c = 0; c < 6; c++) {
    const values = memory.arrays[columns[c]]
    for (let i = 0; i < rows.length; i++) values[i] = rows[i][c]
  }
}
// Reading the four possible results is the only numeric output work in the host.
export function totals(memory, size, plan) {
  if (!checkPlan(plan) || !plan[0] || !plain(size) || size > cap)
    throw Error('Review the selected fields before running.')
  const { ranked, totals, counts } = memory.arrays
  const n = memory.exports.query(size, ...plan)
  if (n < 0 || n > 4) throw Error('The table or selection is outside the supported range.')
  return Array.from({ length: n }, (_, i) => {
    const key = ranked[i],
      count = counts[key]
    return {
      name: plan[1] ? dimensions[plan[1] - 1][key - 1] : 'Total',
      count,
      value: count || plan[0] === 1 ? totals[key] : null,
    }
  })
}
export function resultCsv(plan, results) {
  const header = ['group', 'orders', choices[0][plan[0]].toLowerCase() + ' (' + unit(plan[0]) + ')']
  return (
    [
      header.join(','),
      ...results.map(row => [row.name, row.count, row.value ?? ''].join(',')),
    ].join('\r\n') + '\r\n'
  )
}
