import { useMemo, useState } from 'react'
import { cpuProfile, compareProfiles } from '../../packages/tools/profile.mjs'
import {
  h,
  row,
  metric,
  select,
  btn,
  details,
  table,
  note,
  warning,
  json,
  useRevision,
  upload,
} from './ui.mjs'

function sample(after) {
  return {
    nodes: [
      {
        id: 1,
        children: [2, 3, 4],
        callFrame: { functionName: 'frame', url: 'scene.js', lineNumber: 5, columnNumber: 0 },
      },
      {
        id: 2,
        callFrame: { functionName: 'mesh', url: 'scene.js', lineNumber: 17, columnNumber: 4 },
      },
      {
        id: 3,
        callFrame: { functionName: 'shade', url: 'lighting.js', lineNumber: 60, columnNumber: 8 },
      },
      {
        id: 4,
        callFrame: { functionName: 'mesh', url: 'scene.js', lineNumber: 17, columnNumber: 39 },
      },
    ],
    samples: [1, 2, 2, 3, 4],
    timeDeltas: after ? [120, 900, 930, 200, 40] : [150, 440, 340, 1220, 120],
  }
}
const initial = () =>
  [false, true].map(after => ({
    name: 'Sample ' + (after ? 'B' : 'A'),
    data: cpuProfile(sample(after)),
    demo: true,
  }))
export function frameLocation(item) {
  const line = Number.isInteger(item.line) && item.line >= 0 ? item.line + 1 : '?'
  const column = Number.isInteger(item.column) && item.column >= 0 ? item.column + 1 : '?'
  if (line === '?' && column === '?') return item.url || 'Unknown source'
  return (item.url || 'Unknown source') + ':' + line + ':' + column
}
const fixed = n => (n === null ? '—' : n.toFixed(3))
const sign = n => (n === null ? '—' : (n > 0 ? '+' : '') + n.toFixed(3))
function share(n, total) {
  return total ? (n / total) * 100 : null
}
export function profileRows(a, b) {
  return compareProfiles(a, b).map(item => {
    const first = share(item.before, a.micros),
      last = share(item.after, b.micros)
    return {
      ...item,
      location: frameLocation(item),
      beforeShare: first,
      afterShare: last,
      shareChange: first === null || last === null ? null : last - first,
    }
  })
}

export function Profile() {
  const [inputs, update] = useState(initial)
  const [problems, setProblems] = useState(['', ''])
  const [pending, busy] = useState([false, false])
  const [sort, order] = useState(0)
  const [unit, change] = useState(0)
  const [query, filter] = useState('')
  const revision = [useRevision(), useRevision()]
  const [a, b] = inputs
  const rows = useMemo(() => profileRows(a.data, b.data), [a, b])
  const showShare = unit === 1
  const value = item => (showShare ? item.shareChange : item.delta / 1000)
  const score = item =>
    sort === 2 ? Math.abs(value(item) ?? 0) : sort === 1 ? -(value(item) ?? 0) : (value(item) ?? 0)
  const filtered = rows
    .filter(item =>
      (item.name + ' ' + item.location).toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => score(b) - score(a))
  const top = filtered[0]
  const unequal =
    Math.min(a.data.micros, b.data.micros) < 0.9 * Math.max(a.data.micros, b.data.micros)
  function replace(set, id, value) {
    set(items => items.map((old, j) => (j === id ? value : old)))
  }
  async function load(event, id) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const current = revision[id]()
    replace(busy, id, true)
    replace(setProblems, id, '')
    try {
      if (file.size > 12 * 1024 * 1024) throw Error('Use a profile under 12 MiB.')
      const text = await file.text()
      if (!current()) return
      const data = cpuProfile(JSON.parse(text))
      replace(update, id, { name: file.name, data, demo: false })
    } catch (error) {
      if (current())
        replace(
          setProblems,
          id,
          'Could not load ' +
            file.name +
            '. Choose a Chrome CPU profile (.cpuprofile). ' +
            error.message,
        )
    } finally {
      if (current()) replace(busy, id, false)
    }
  }
  function reset() {
    revision.forEach(cancel => cancel())
    update(initial())
    setProblems(['', ''])
    busy([false, false])
    filter('')
    order(0)
    change(0)
  }
  const suffix = showShare ? '%' : 'ms'
  return h(
    'div',
    null,
    h(
      'div',
      { className: 'duet' },
      inputs.map((input, i) =>
        h(
          'div',
          { key: i },
          upload(
            i ? 'Load comparison' : 'Load baseline',
            pending[i]
              ? 'Reading locally…'
              : input.name + ' · ' + fixed(input.data.micros / 1000) + ' ms',
            { accept: '.cpuprofile,.json', onChange: event => load(event, i) },
          ),
          warning(problems[i]),
        ),
      ),
    ),
    row(
      select('Show', ['Self time', 'Share of sampled time'], unit, change),
      select('Sort', ['Largest increase', 'Largest decrease', 'Largest change'], sort, order),
      h(
        'label',
        { className: 'words-query' },
        'Function or location',
        h('input', {
          type: 'search',
          maxLength: 200,
          value: query,
          onChange: e => filter(e.target.value),
        }),
      ),
    ),
    unequal &&
      details(
        'The sampled durations differ by more than 10%. Compare shares and check that both recordings cover the same work.',
      ),
    showShare &&
      (!a.data.micros || !b.data.micros) &&
      details('An empty recording has no time shares. Missing values are shown as dashes.'),
    top
      ? row(
          metric('First result', top.name),
          metric('Change', sign(value(top)) + ' ' + (showShare ? 'pp' : 'ms')),
          metric('Locations', filtered.length),
        )
      : note('No matching functions. Try a shorter name or clear the filter.'),
    filtered.length > 0 &&
      table(
        [
          'Function',
          'Before (' + suffix + ')',
          'After (' + suffix + ')',
          showShare ? 'Change (pp)' : 'Change (ms)',
        ],
        filtered.slice(0, 18).map(item => [
          h(
            'span',
            { title: item.location, className: 'profile-location' },
            h('b', null, item.name),
            h('small', null, item.location),
          ),
          fixed(showShare ? item.beforeShare : item.before / 1000),
          fixed(showShare ? item.afterShare : item.after / 1000),
          h(
            'strong',
            {
              className: value(item) > 0 ? 'more-time' : value(item) < 0 ? 'less-time' : undefined,
            },
            sign(value(item)),
          ),
        ]),
      ),
    details(
      'Self time counts a sample once, in the active function. Locations use one-based line and column numbers.' +
        (showShare ? ' Changes in shares are measured in percentage points (pp).' : '') +
        (inputs.some(input => input.demo) ? ' The built-in recordings are synthetic.' : ''),
    ),
    row(
      btn(
        'Save comparison',
        () =>
          json('profile-changes.json', {
            inputs: inputs.map(i => ({ file: i.name, micros: i.data.micros })),
            timeUnit: 'microseconds',
            lineBase: 0,
            columnBase: 0,
            locations: filtered,
          }),
        { disabled: pending.some(Boolean), className: 'btn' },
      ),
      btn('Reset profiles', reset),
    ),
    filtered.length > 18 &&
      details('Showing the first 18. The JSON file includes every matching location.'),
  )
}
