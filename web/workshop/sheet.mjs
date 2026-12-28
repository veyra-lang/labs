import { useMemo, useState } from 'react'
import { createSheet } from '../../packages/tools/sheet.mjs'
import { VirtualList, useCell } from '../../packages/react/index.mjs'
import { h, row, metric, btn, slider, fmt, details, csv } from './ui.mjs'

const width = 128
const stride = 512
const items = width * width
const base = i => Math.floor(i / width) * stride
const qty = i => base(i) + 1 + (i % width)
const subtotal = i => base(i) + 1 + width + (i % width)
const quote = i => base(i) + 1 + 2 * width + (i % width)
const initialPrice = i => 6 + (Math.floor(i / width) % 18)
const initialQuantity = i => 3 + (i % 8)

// Each batch uses one price, 128 quantities, 256 product formulas and the
// 127 internal nodes of a balanced tree summing all the final quotes.
export function workshopSheet() {
  const cells = []
  for (let start = 0; start < items; start += width) {
    cells.push(initialPrice(start))
    for (let i = start; i < start + width; i++) cells.push(initialQuantity(i))
    for (let i = start; i < start + width; i++) cells.push(['*', base(i), qty(i)])
    for (let i = start; i < start + width; i++) cells.push(['+', subtotal(i), base(i)])
    let first = quote(start)
    for (let n = width; n > 1; n /= 2) {
      const offset = cells.length
      for (let j = 0; j < n; j += 2) cells.push(['+', first + j, first + j + 1])
      first = offset
    }
  }
  return createSheet(cells)
}
export function batchRows(sheet, selected) {
  const first = selected - (selected % width)
  return Array.from({ length: width }, (_, k) => {
    const i = first + k
    return [
      i + 1,
      sheet.get(base(i)),
      sheet.get(qty(i)),
      sheet.get(subtotal(i)),
      sheet.get(quote(i)),
    ]
  })
}

function Quote({ sheet, i }) {
  const total = useCell(sheet, quote(i))
  return h(
    'span',
    { className: 'quote' },
    h('b', null, 'Item ' + (i + 1)),
    h('span', null, '$' + fmt(total)),
  )
}

export function Sheet() {
  const data = useMemo(workshopSheet, [])
  const [id, pick] = useState(0)
  const [history, remember] = useState([])
  const [last, record] = useState({ cells: 0, products: 0 })
  const b = base(id)
  const price = useCell(data, b)
  const quantity = useCell(data, qty(id))
  const total = useCell(data, quote(id))
  const groupTotal = useCell(data, b + stride - 1)
  const first = id - (id % width)
  function apply(edits, undo = false) {
    const changes = edits.filter(([cell, value]) => data.get(cell) !== value)
    const previous = changes.map(([cell]) => [cell, data.get(cell)])
    const cells = data.batch(changes)
    const shared = changes.some(([cell]) => cell === b)
    record({ cells, products: shared ? width : changes.length, shared, count: changes.length })
    if (undo) remember(stack => stack.slice(0, -1))
    else if (cells) remember(stack => [...stack.slice(-19), previous])
  }
  function reset() {
    apply([
      [b, initialPrice(id)],
      ...Array.from({ length: width }, (_, k) => [qty(first + k), initialQuantity(first + k)]),
    ])
  }
  function choose(i) {
    if (base(i) !== b) {
      remember([])
      record({ cells: 0, products: 0 })
    }
    pick(i)
  }
  return h(
    'div',
    null,
    h(
      'div',
      { className: 'sheet-demo' },
      h(
        'div',
        null,
        h('h2', null, 'Item ' + (id + 1)),
        h(
          'p',
          { className: 'tool-kicker' },
          'Batch ' + (1 + first / width) + ' · items ' + (first + 1) + '–' + (first + width),
        ),
        slider('Quantity', 1, 32, 1, quantity, v => apply([[qty(id), v]])),
        slider('Shared price', 1, 95, 1, price, v => apply([[b, v]])),
        h(
          'p',
          { className: 'quote-calc' },
          '$' + price + ' × ' + quantity + ' + $' + price + ' setup = $' + fmt(total),
        ),
        row(
          metric('Batch total', '$' + fmt(groupTotal)),
          metric('Products updated', fmt(last.products)),
        ),
        details(
          'One extra unit covers setup. Changing a quantity affects this item. A shared price changes all 128 quotes in the batch.',
        ),
      ),
      h(VirtualList, {
        label: 'Product quotes',
        count: items,
        estimate: 41,
        height: 328,
        onSelect: choose,
        className: 'quotes',
        renderItem: i => h(Quote, { sheet: data, i }),
      }),
    ),
    row(
      btn('Raise batch price by $1', () => apply([[b, price + 1]]), {
        disabled: price === 95,
        className: 'btn',
      }),
      btn('Undo', () => apply(history.at(-1), true), { disabled: !history.length }),
      btn('Reset batch', reset),
      btn('Save batch CSV', () =>
        csv('quotes.csv', [
          ['item', 'unit_price', 'quantity', 'subtotal', 'quote'],
          ...batchRows(data, id),
        ]),
      ),
    ),
    h(
      'p',
      { className: 'live-note', role: 'status' },
      'Last edit · ' +
        fmt(last.cells) +
        ' / ' +
        fmt(data.length) +
        ' cells. ' +
        (!last.cells
          ? 'Move a slider to see which cells change.'
          : last.count > 1
            ? 'Edits that share a total recalculate it once.'
            : last.shared
              ? 'One price updates 128 subtotals, 128 quotes and 127 intermediate totals.'
              : 'One quantity updates its subtotal, its quote and seven batch totals.'),
    ),
  )
}
