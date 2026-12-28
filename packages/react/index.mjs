// Bindings for real React trees, with no patched React or JSX runtime.
import {
  createElement as h,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { rowLayout, pointLayout } from './layout.mjs'
export { rowLayout, pointLayout, planKeys } from './layout.mjs'
export { createElement, Fragment } from 'react'

export function createStore(vm) {
  const listeners = new Set()
  let version = 0,
    depth = 0,
    mutated = false
  function notify() {
    if (depth) {
      mutated = true
      return
    }
    mutated = false
    version++
    for (const fn of [...listeners]) fn()
  }
  function batch(fn) {
    depth++
    try {
      return fn(vm)
    } finally {
      if (--depth === 0 && mutated) notify()
    }
  }
  return {
    vm,
    get version() {
      return version
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    notify,
    batch,
    call(name, ...args) {
      try {
        return vm.call(name, ...args)
      } finally {
        notify()
      }
    },
  }
}

/** select must return a scalar or a cached immutable snapshot. */
export function useVeyra(store, select, getServerSnapshot) {
  const get = useCallback(() => select(store.vm, store.version), [store, select])
  return useSyncExternalStore(store.subscribe, get, getServerSnapshot ?? get)
}

export function useCell(sheet, index) {
  const subscribe = useCallback(
    fn =>
      sheet.subscribe(ids => {
        if (ids.includes(index)) fn()
      }),
    [sheet, index],
  )
  const read = useCallback(() => sheet.get(index), [sheet, index])
  return useSyncExternalStore(subscribe, read, read)
}

export function VirtualList({
  count,
  estimate = 32,
  height = 360,
  overscan = 3,
  label,
  renderItem,
  rowHeight,
  onSelect,
  initialIndex = 0,
  className,
}) {
  if (typeof label !== 'string' || !label.trim())
    throw Error('VirtualList needs an accessible label')
  const rows = useMemo(() => {
    if (count === 0) return null
    const layout = rowLayout(count, estimate)
    if (rowHeight) for (let i = 0; i < count; i++) layout.measure(i, rowHeight(i))
    return layout
  }, [count, estimate, rowHeight])
  if (!Number.isSafeInteger(initialIndex)) throw RangeError('Expected an integer initial row')
  const [offset, setOffset] = useState({ top: 0, pixel: 0 }),
    [choice, setChoice] = useState(initialIndex),
    [hasFocus, focus] = useState(false)
  const ref = useRef(null),
    id = useId()
  const active = Math.min(count - 1, Math.max(0, choice))
  // Very tall CSS boxes are clamped at different sizes across browsers.
  // Compress only the scrollbar. Visible rows keep their measured heights.
  const limit = Math.max(0, (rows?.total ?? 0) - height)
  const travel = Math.min(limit, 8000000)
  const ratio = travel ? limit / travel : 1
  const top = Math.min(offset.top, limit)
  const pixel = Math.min(offset.pixel, travel)
  const show = useCallback(
    (index, notify) => {
      if (!rows) return
      const row = Math.min(rows.length - 1, Math.max(0, index))
      const y = rows.offset(row),
        end = y + rows.height(row)
      const target = ref.current
      if (target) {
        const next = Math.min(
          limit,
          Math.max(0, y < top || end - y >= height ? y : Math.max(top, end - height)),
        )
        target.scrollTop = next / ratio
        const at = target.scrollTop
        // Preserve the exact logical pixel for a keyboard selection even
        // when the native scrollbar rounds its physical offset.
        setOffset(old => (old.top === next && old.pixel === at ? old : { top: next, pixel: at }))
      }
      setChoice(row)
      if (notify) onSelect?.(row)
    },
    [rows, height, onSelect, limit, ratio, top],
  )
  useEffect(() => {
    if (rows) show(active, false)
  }, [rows, height])
  if (!rows) return h('div', { role: 'status', className }, label + ' · 0')
  const range = rows.window(top, height, overscan)
  const shown = Array.from({ length: range.end - range.start }, (_, i) => range.start + i)
  if (active < range.start) shown.unshift(active)
  if (active >= range.end) shown.push(active)
  const keydown = event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return
    const y = rows.offset(active)
    const actions = {
      ArrowUp: active - 1,
      ArrowDown: active + 1,
      PageDown: Math.max(active + 1, rows.index(y + height)),
      PageUp: Math.min(active - 1, rows.index(y - height)),
      Home: 0,
      End: count - 1,
      Enter: active,
      ' ': active,
    }
    if (Object.hasOwn(actions, event.key)) {
      event.preventDefault()
      show(actions[event.key], true)
    }
  }
  function scrolled(event) {
    const at = Math.max(0, Math.min(travel, event.currentTarget.scrollTop))
    setOffset(old => (old.pixel === at ? old : { pixel: at, top: at * ratio }))
  }
  return h(
    'div',
    {
      ref,
      className,
      role: 'listbox',
      'aria-label': label,
      tabIndex: 0,
      'aria-activedescendant': id + '-' + active,
      onFocus: () => focus(true),
      onBlur: () => focus(false),
      onKeyDown: keydown,
      onScroll: scrolled,
      style: { height, overflow: 'auto', position: 'relative', overflowAnchor: 'none' },
    },
    h(
      'div',
      {
        role: 'presentation',
        style: { position: 'relative', height: travel + height, overflow: 'hidden' },
      },
      shown.map(i =>
        h(
          'div',
          {
            key: i,
            id: id + '-' + i,
            role: 'option',
            'aria-selected': active === i,
            'aria-posinset': i + 1,
            'aria-setsize': count,
            style: {
              position: 'absolute',
              top: pixel + (rows.offset(i) - top),
              height: rows.height(i),
              left: 0,
              right: 0,
              outline: hasFocus && active === i ? '2px solid currentColor' : undefined,
              outlineOffset: -2,
              cursor: 'pointer',
            },
            onClick: () => {
              ref.current.focus({ preventScroll: true })
              show(i, true)
            },
          },
          renderItem(i, active === i),
        ),
      ),
    ),
  )
}

// Canvas is a visual enhancement. Text, the selected datum and the paged
// table are normal HTML and are included in the server response.
export function PointCloud({
  label,
  description,
  x,
  y,
  domain,
  version,
  width = 960,
  height = 410,
  color = '#bd4219',
  pageSize = 12,
  initialPage = 0,
  pageHref,
  tableOpen = false,
  onSelect,
  format = String,
}) {
  if (
    typeof label !== 'string' ||
    !label.trim() ||
    typeof description !== 'string' ||
    !description.trim()
  )
    throw Error('Provide a chart label and a text description.')
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 256)
    throw RangeError('Invalid page size')
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1 ||
    width > 4096 ||
    height > 4096
  )
    throw RangeError('Invalid canvas dimensions')
  if (!Number.isSafeInteger(initialPage) || initialPage < 0)
    throw RangeError('Invalid initial page')
  if (pageHref != null && typeof pageHref !== 'function')
    throw TypeError('Expected a page URL function')
  const layout = useMemo(() => pointLayout(x, y), [x, y, version])
  const [x0, x1, y0, y1] = domain
  if (
    ![x0, x1, y0, y1, x1 - x0, y1 - y0, width / (x1 - x0), height / (y1 - y0)].every(
      Number.isFinite,
    ) ||
    x0 >= x1 ||
    y0 >= y1
  )
    throw RangeError('Invalid chart domain')
  const canvas = useRef(null),
    body = useRef(null),
    focusRow = useRef(null)
  const len = layout.length
  const last = Math.max(0, Math.ceil(len / pageSize) - 1)
  const [index, setIndex] = useState(() => Math.min(initialPage, last) * pageSize)
  const [page, setPage] = useState(initialPage)
  const active = Math.max(0, Math.min(index, len - 1)),
    at = Math.min(page, last)
  const start = at * pageSize,
    end = Math.min(len, start + pageSize)
  // Drawing depends on the data, domain and bitmap size, never on a table
  // selection. Move an independent marker instead of repainting every point.
  useEffect(() => {
    const c = canvas.current,
      dpr = Math.min(globalThis.devicePixelRatio || 1, 2)
    c.width = Math.floor(width * dpr)
    c.height = Math.floor(height * dpr)
    const ctx = c.getContext('2d')
    if (!ctx) return
    const v = layout.map([x0, x1, y0, y1], width, height)
    ctx.scale(dpr, dpr)
    ctx.fillStyle = color
    ctx.globalAlpha = 0.6
    for (let i = 0; i < v.length; i++) ctx.fillRect(v.x[i] - 1.5, v.y[i] - 1.5, 3, 3)
  }, [layout, x0, x1, y0, y1, color, width, height])
  useEffect(() => {
    if (focusRow.current === null) return
    const row = focusRow.current - start
    focusRow.current = null
    body.current?.rows[row]?.querySelector('button')?.focus()
  }, [active, start, end])
  function choose(i, focus = false) {
    if (focus) {
      if (i >= start && i < end) body.current?.rows[i - start]?.querySelector('button')?.focus()
      else focusRow.current = i
    }
    setIndex(i)
    setPage(Math.floor(i / pageSize))
    onSelect?.(i)
  }
  function pageTo(value) {
    focusRow.current = value * pageSize
    setPage(value)
  }
  function keydown(event, i) {
    if (event.altKey || event.metaKey || event.ctrlKey) return
    const actions = {
      ArrowUp: i - 1,
      ArrowDown: i + 1,
      Home: 0,
      End: len - 1,
      PageDown: i + pageSize,
      PageUp: i - pageSize,
    }
    if (!Object.hasOwn(actions, event.key)) return
    event.preventDefault()
    const next = Math.max(0, Math.min(len - 1, actions[event.key]))
    if (next !== i) choose(next, true)
  }
  function pagination(label, to, off, rel) {
    if (pageHref && !off) return h('a', { href: pageHref(to), rel }, label)
    return h('button', { type: 'button', onClick: () => pageTo(to), disabled: off }, label)
  }
  function pick(event) {
    const r = canvas.current.getBoundingClientRect()
    if (!r.width || !r.height) return
    const hit = layout.pick(
      ((event.clientX - r.left) * width) / r.width,
      ((event.clientY - r.top) * height) / r.height,
      14,
    )
    if (hit >= 0) choose(hit)
  }
  const [sx, sy] = len ? layout.at(active) : [0, 0]
  const visible = len > 0 && sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1
  return h(
    'figure',
    null,
    h('figcaption', null, h('strong', null, label), ' ', description),
    h(
      'div',
      { 'aria-hidden': 'true', style: { position: 'relative' } },
      h('canvas', {
        ref: canvas,
        'aria-hidden': 'true',
        onClick: pick,
        width,
        height,
        style: { display: 'block', width: '100%', height: 'auto' },
      }),
      visible
        ? h('span', {
            'aria-hidden': 'true',
            style: {
              position: 'absolute',
              pointerEvents: 'none',
              boxSizing: 'border-box',
              border: '2px solid ' + color,
              width: 13,
              height: 13,
              borderRadius: '50%',
              transform: 'translate(-50%, -50%)',
              left: 100 * ((sx - x0) / (x1 - x0)) + '%',
              top: 100 * ((y1 - sy) / (y1 - y0)) + '%',
            },
          })
        : null,
    ),
    h(
      'p',
      { role: 'status' },
      len ? active + 1 + ' / ' + len + '  ·  ' + format(sx) + ', ' + format(sy) : 'No data',
    ),
    h(
      'details',
      { open: tableOpen || undefined },
      h('summary', null, 'Data table'),
      h(
        'table',
        null,
        h('caption', null, label + ' · ' + (len ? start + 1 : 0) + '–' + end),
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            ['Point', 'X', 'Y'].map(k => h('th', { key: k, scope: 'col' }, k)),
          ),
        ),
        h(
          'tbody',
          { ref: body },
          Array.from({ length: end - start }, (_, i) => i + start).map(i => {
            const [px, py] = layout.at(i)
            return h(
              'tr',
              { key: i },
              h(
                'th',
                { scope: 'row' },
                h(
                  'button',
                  {
                    type: 'button',
                    'aria-pressed': i === active,
                    onClick: () => choose(i),
                    onKeyDown: event => keydown(event, i),
                  },
                  String(i + 1),
                ),
              ),
              h('td', null, format(px)),
              h('td', null, format(py)),
            )
          }),
        ),
      ),
      pagination('Previous', at - 1, at === 0, 'prev'),
      pagination('Next', at + 1, end === len, 'next'),
    ),
  )
}
