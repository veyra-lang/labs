import { useMemo, useState } from 'react'
import { auditJoin } from '../../packages/tools/join.mjs'
import { h, row, metric, select, btn, box, table, details, fmt, note, json } from './ui.mjs'

const sample = ['A12\nA12\nB07\nC38\nD05', 'A12\nA12\nA12\nB07\nC38\nZ77']
const limits = [8, 25, 100]
export function parseKeys(text) {
  if (text === '') return []
  const rows = text.split(/\r\n?|\n/)
  if (rows.at(-1) === '') rows.pop()
  return rows.map(key => key.trim() || null)
}
function serialize(keys) {
  const rows = keys.map(key => key ?? '')
  return rows.join('\n') + (rows.at(-1) === '' ? '\n' : '')
}

export function joinReport(left, right, limit) {
  const x = parseKeys(left)
  const y = parseKeys(right)
  const result = auditJoin(x, y, { limit })
  const counts = new Map()
  function count(key, side) {
    if (key === null) return
    if (!counts.has(key)) counts.set(key, { key, orders: 0, payments: 0 })
    counts.get(key)[side]++
  }
  x.forEach(key => count(key, 'orders'))
  y.forEach(key => count(key, 'payments'))
  const groups = [...counts.values()]
    .map(item => ({ ...item, rows: item.orders * item.payments }))
    .sort((a, b) => b.rows - a.rows)
  const pairs = Array.from(result.left, (i, j) => ({
    key: x[i],
    order: i + 1,
    payment: result.right[j] + 1,
  }))
  return {
    orders: x.length,
    payments: y.length,
    rows: result.rows,
    manyToMany: result.manyToMany,
    unmatchedLeft: result.unmatchedLeft,
    unmatchedRight: result.unmatchedRight,
    missingOrders: x.filter(k => k === null).length,
    missingPayments: y.filter(k => k === null).length,
    groups,
    pairs,
  }
}

function dedupe(text) {
  const seen = new Set()
  return serialize(
    parseKeys(text).filter(key => {
      if (key === null) return true
      if (seen.has(key)) return false
      seen.add(key)
      return true
    }),
  )
}

export function JoinAudit() {
  const [left, l] = useState(sample[0])
  const [right, r] = useState(sample[1])
  const [limit, cap] = useState(0)
  const [previous, save] = useState(null)
  const report = useMemo(() => joinReport(left, right, limits[limit]), [left, right, limit])
  const clean = dedupe(right)
  const item = report.groups[0]
  const describe =
    !report.orders && !report.payments
      ? 'Both inputs are empty. No missing keys are added.'
      : !report.rows
        ? 'There are no matching non-empty keys.'
        : item.key +
          ' contributes ' +
          item.orders +
          ' × ' +
          item.payments +
          ' = ' +
          fmt(item.rows) +
          ' rows.'
  return h(
    'div',
    null,
    h(
      'div',
      { className: 'duet' },
      box('Order IDs', left, v => {
        l(v)
        save(null)
      }),
      box('Payment order IDs', right, v => {
        r(v)
        save(null)
      }),
    ),
    row(
      metric('Joined rows', fmt(report.rows)),
      metric('Many-to-many keys', fmt(report.manyToMany)),
      metric('Orders left out', fmt(report.unmatchedLeft)),
      metric('Unlinked payments', fmt(report.unmatchedRight)),
    ),
    note(describe),
    row(
      btn(
        'Keep first payment per ID',
        () => {
          save(right)
          r(clean)
        },
        {
          disabled: clean === right || !report.groups.some(key => key.payments > 1),
          className: 'btn',
        },
      ),
      btn(
        'Undo',
        () => {
          r(previous)
          save(null)
        },
        { disabled: previous === null },
      ),
      btn('Restore example', () => {
        l(sample[0])
        r(sample[1])
        save(null)
        cap(0)
      }),
    ),
    details(
      'The first-payment action is a what-if check. A repeated payment ID can represent a valid split payment. A blank row counts as missing and never joins.',
    ),
    report.groups.length > 0 &&
      h(
        'details',
        null,
        h('summary', null, 'Contributions by key'),
        table(
          ['Key', 'Orders', 'Payments', 'Pairs'],
          report.groups
            .slice(0, 100)
            .map(group => [group.key, group.orders, group.payments, fmt(group.rows)]),
        ),
        report.groups.length > 100 &&
          details('Showing the 100 largest contributions. The JSON file includes every key.'),
      ),
    row(
      select(
        'Preview limit',
        limits.map(n => n + ' rows'),
        limit,
        cap,
      ),
      btn('Save join audit', () => json('join-audit.json', report)),
    ),
    report.rows > 0 &&
      table(
        ['Key', 'Order row', 'Payment row'],
        report.pairs.map(pair => [pair.key, pair.order, pair.payment]),
      ),
    details(
      'Showing ' +
        report.pairs.length +
        ' of ' +
        fmt(report.rows) +
        ' pairs in input order. The full count is computed before creating this preview.',
    ),
  )
}
