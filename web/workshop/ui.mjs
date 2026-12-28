import { createElement as h, useEffect, useRef, useState } from 'react'
import { csvCell, download } from '../../gallery/paint.mjs'
export { h, download }
export const fmt = value => value.toLocaleString('en-US', { maximumFractionDigits: 2 })
export const ink = '#1d2821',
  red = '#b63314',
  green = '#24694b',
  sky = '#295e96'
export const row = (...children) => h('div', { className: 'row control' }, ...children)
export const btn = (label, onClick, props = {}) =>
  h('button', { type: 'button', onClick, className: 'btn secondary', ...props }, label)
export const metric = (title, val) =>
  h(
    'div',
    { className: 'measure', 'data-metric': title },
    h('small', null, title),
    h('strong', null, val),
  )
export const fig = (caption, ...content) =>
  h('figure', null, ...content, h('figcaption', null, caption))
export const details = text => h('p', { className: 'explain' }, text)
export const listOf = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
export const warning = text =>
  text ? h('p', { className: 'tool-error', role: 'alert' }, text) : null
export const note = text => h('p', { className: 'live-note', role: 'status' }, text)
export const select = (label, choices, value, change) =>
  h(
    'label',
    null,
    label,
    h(
      'select',
      { 'aria-label': label, value, onChange: event => change(Number(event.target.value)) },
      choices.map((name, i) => h('option', { key: i, value: i }, name)),
    ),
  )
export const slider = (label, min, max, step, value, change, props = {}) =>
  h(
    'label',
    { className: 'slider' },
    label,
    h('input', {
      type: 'range',
      'aria-label': label,
      min,
      max,
      step,
      value,
      style: { '--position': ((value - min) / (max - min)) * 100 + '%' },
      onChange: event => change(Number(event.target.value)),
      ...props,
    }),
    h('b', null, fmt(value)),
  )
// Reset the native value after reading a file so the same path can be
// picked again. Show the accepted file instead of the cleared input text.
export const upload = (label, caption, props) =>
  h(
    'label',
    { className: 'tool-upload' },
    h(
      'span',
      { className: 'btn secondary file-picker' },
      label,
      h('input', { type: 'file', 'aria-label': label, ...props }),
    ),
    caption && h('small', null, caption),
  )
export const box = (label, value, update, props = {}) =>
  h(
    'label',
    null,
    label,
    h('textarea', {
      rows: 7,
      spellCheck: false,
      'aria-label': label,
      value,
      onChange: event => update(event.target.value),
      maxLength: 32000,
      ...props,
    }),
  )
export const table = (heads, rows, name = heads.join(', ')) =>
  h(
    'div',
    { className: 'tablewrap', role: 'region', 'aria-label': name, tabIndex: 0 },
    h(
      'table',
      null,
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          heads.map((s, i) => h('th', { key: i, scope: 'col' }, s)),
        ),
      ),
      h(
        'tbody',
        null,
        rows.map((r, j) =>
          h(
            'tr',
            { key: j },
            r.map((v, k) => h('td', { key: k, 'data-head': heads[k] }, v)),
          ),
        ),
      ),
    ),
  )
export const json = (name, value) =>
  download(JSON.stringify(value, null, 2) + '\n', name, 'application/json')
export const csv = (name, rows) =>
  download(
    rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n',
    name,
    'text/csv;charset=utf-8',
  )

// A late read or decode cannot overwrite a newer selection or a reset.
export function useRevision() {
  const rev = useRef(0)
  useEffect(
    () => () => {
      rev.current++
    },
    [],
  )
  return () => {
    const id = ++rev.current
    return () => id === rev.current
  }
}

// Use a stable server layout on the first render. Recompute the number
// of bins or the diagram direction when the actual panel width is known.
export function usePanelWidth(initial = 880) {
  const [width, resize] = useState(initial)
  const host = useRef(null)
  useEffect(() => {
    const update = () => resize(Math.max(240, Math.round(host.current.clientWidth)))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  return [host, width]
}
