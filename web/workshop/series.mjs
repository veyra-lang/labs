import { useMemo, useState } from 'react'
import { usePanelWidth } from './ui.mjs'
import { timeSeries } from '../../packages/tools/series.mjs'
import {
  h,
  row,
  metric,
  fig,
  btn,
  slider,
  box,
  fmt,
  green,
  red,
  details,
  warning,
  csv,
} from './ui.mjs'

export function frameTrace() {
  const values = new Float64Array(1048576)
  for (let i = 0; i < values.length; i++)
    values[i] =
      15 +
      Math.sin(0.002 * i) * 1.56 +
      Math.cos(0.186 * i) * 3 +
      Math.sin(i * 0.0121) * 1.7 +
      (i % 23547 === 5 ? 22 : 0)
  values[610791] = 173.8
  values.fill(NaN, 413600, 446801)
  return values
}

export function parseTrace(source) {
  if (!source.trim()) throw Error('Paste a sequence of frame times.')
  const tokens = source
    .replace(/\r\n?|\n/g, ',')
    .replace(/,$/, '')
    .split(',')
  return tokens.map((raw, i) => {
    const text = raw.trim()
    if (!text || text === '-' || text.toLowerCase() === 'nan') return NaN
    const n = Number(text)
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text) || !Number.isFinite(n) || n > 1e12)
      throw Error('Sample ' + (i + 1) + ' needs a nonnegative time in milliseconds or a dash.')
    return n
  })
}

export function chartWindow(data, power, center, width = 820) {
  const length = Math.max(1, Math.ceil(data.length / 2 ** power))
  const start = Math.max(
    0,
    Math.min(data.length - length, Math.floor(center) - Math.floor(length / 2)),
  )
  const end = start + length
  const bins = data.window(width, start, end)
  const info = data.range(start, end)
  const n = bins.hi.length,
    step = length / n
  const rows = Array.from(bins.hi, (hi, i) => {
    const lo = bins.lo[i]
    return [
      start + Math.floor(i * step),
      i === n - 1 ? end : start + Math.floor((i + 1) * step),
      lo < 0 ? '' : lo,
      lo < 0 ? '' : data.at(lo),
      hi < 0 ? '' : hi,
      hi < 0 ? '' : data.at(hi),
      bins.gaps[i],
    ]
  })
  return { length, start, end, rows, info }
}

function Plot({ view, jump, width }) {
  const span = width - 72
  const { rows, info, start, end, length } = view
  const line = [],
    gaps = [],
    peaks = []
  const ceiling = info.hi < 0 ? 1 : Math.max(1, info.max * 1.1)
  const px = i => 62 + ((i + 0.5) * span) / rows.length
  const py = n => 218 - (202 * n) / ceiling
  for (const [i, row] of rows.entries()) {
    const x = px(i)
    if (row[6]) gaps.push('M' + x + ' 16V218')
    if (row[4] === '') continue
    const high = py(row[5])
    const path =
      'M' +
      x +
      ' ' +
      Math.min(216, high) +
      'V' +
      Math.max(high, py(row[3]), Math.min(218, high + 2))
    ;(row[4] === info.hi ? peaks : line).push(path)
  }
  const peak = rows.findIndex(row => row[4] === info.hi)
  const label =
    info.hi < 0
      ? 'The entire window is missing.'
      : 'The peak in this window is frame ' + fmt(info.hi) + '.'
  return fig(
    label + ' Grey marks gaps. Select a column to zoom into its slowest frame.',
    h(
      'svg',
      {
        viewBox: '0 0 ' + width + ' 256',
        className: 'trace-plot',
        role: 'img',
        'aria-label': label,
        onClick: event => {
          const r = event.currentTarget.getBoundingClientRect()
          const portion = (((event.clientX - r.left) * width) / r.width - 62) / span
          if (portion < 0 || portion > 1) return
          const cell = rows[Math.min(rows.length - 1, Math.floor(portion * rows.length))]
          jump(cell[4] === '' ? Math.floor((cell[0] + cell[1]) / 2) : cell[4])
        },
      },
      [0, 0.5, 1].map(f =>
        h(
          'g',
          { key: f },
          h('line', {
            x1: 62,
            x2: width - 10,
            y1: py(f * ceiling),
            y2: py(f * ceiling),
            stroke: '#c8c8bd',
            strokeDasharray: '4 4',
          }),
          h(
            'text',
            { x: 54, y: py(f * ceiling) + 5, textAnchor: 'end' },
            f * ceiling >= 10000 ? (f * ceiling).toExponential(0) : fmt(Math.round(f * ceiling)),
          ),
        ),
      ),
      h('path', {
        d: gaps.join(''),
        stroke: '#d7d9d2',
        strokeWidth: Math.max(1, span / rows.length),
      }),
      h('path', {
        d: line.join(''),
        stroke: green,
        strokeWidth: Math.max(1.3, Math.min(8, (span * 0.9) / rows.length)),
      }),
      h('path', { d: peaks.join(''), stroke: red, strokeWidth: 4, 'data-peak': info.hi }),
      peak >= 0 &&
        h(
          'g',
          { pointerEvents: 'none' },
          h('line', {
            x1: px(peak),
            y1: py(info.max),
            x2: px(peak),
            y2: 218,
            stroke: red,
            strokeDasharray: '3 4',
            strokeOpacity: 0.65,
          }),
          h('circle', {
            cx: px(peak),
            cy: py(info.max),
            r: 5,
            stroke: '#fffef9',
            strokeWidth: 1.75,
            fill: red,
          }),
        ),
      h('text', { x: 62, y: 245 }, (width < 315 ? '' : 'Frame ') + fmt(start)),
      length > 1 && h('text', { x: width - 10, y: 245, textAnchor: 'end' }, fmt(end - 1)),
    ),
  )
}

export function Series() {
  const [values, setValues] = useState(null)
  const data = useMemo(() => timeSeries(values ?? frameTrace()), [values])
  const overall = useMemo(() => data.range(), [data])
  const [view, setView] = useState(null)
  const [input, edit] = useState('16, 17, 15, -, 16, 44, 18, 19, 16, 16')
  const [error, setError] = useState('')
  const maxPower = Math.min(14, Math.ceil(Math.log2(data.length)))
  const power = Math.min(view?.power ?? 0, maxPower)
  const center = view?.center ?? (overall.hi < 0 ? data.length / 2 : overall.hi)
  const [host, width] = usePanelWidth()
  const current = useMemo(
    () => chartWindow(data, power, center, Math.min(8192, width - 72)),
    [data, power, center, width],
  )
  const { length, start, end, rows, info } = current
  function move(delta) {
    const first = Math.max(0, Math.min(data.length - length, start + delta))
    setView({ power, center: first + length / 2 })
  }
  function load(sample) {
    try {
      setValues(sample ? null : parseTrace(input))
      setView(null)
      setError('')
    } catch (error) {
      setError(error.message)
    }
  }
  return h(
    'div',
    { ref: host },
    row(
      metric('Frames', fmt(length)),
      metric('Worst frame', info.hi < 0 ? 'No data' : fmt(info.max) + ' ms'),
      metric('Index', info.hi < 0 ? '—' : fmt(info.hi)),
      metric('Missing', fmt(info.missing)),
    ),
    h(Plot, {
      width,
      view: current,
      jump: i => setView({ center: i, power: Math.min(maxPower, power + 3) }),
    }),
    row(
      slider('Zoom', 0, Math.max(maxPower, 1), 1, power, v => setView({ power: v, center }), {
        disabled: !maxPower,
      }),
      btn('Go to peak', () => setView({ power: maxPower, center: overall.hi }), {
        disabled: overall.hi < 0,
        className: 'btn',
      }),
      btn('Entire trace', () => setView(null)),
    ),
    row(
      btn('Earlier', () => move(-Math.ceil(length / 2)), { disabled: !start }),
      btn('Later', () => move(Math.ceil(length / 2)), { disabled: end === data.length }),
      btn('Save visible bins', () =>
        csv('frame-bins.csv', [
          ['start', 'end_exclusive', 'min_index', 'min_ms', 'max_index', 'max_ms', 'missing'],
          ...rows,
        ]),
      ),
    ),
    details(
      'Indices start at zero. The chart keeps both extremes per column. A tie uses the first original frame.',
    ),
    h(
      'details',
      null,
      h('summary', null, 'Use your own frame times'),
      box('Milliseconds, separated by commas or new lines', input, edit, { rows: 4 }),
      details('A dash or blank sample marks a gap. Leave out thousands separators.'),
      row(
        btn('Load trace', () => load(false)),
        btn('Restore sample', () => load(true)),
      ),
      warning(error),
    ),
  )
}
