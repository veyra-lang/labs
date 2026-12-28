import { useMemo, useState } from 'react'
import { dependencyGraph } from '../../packages/tools/graph.mjs'
import {
  h,
  usePanelWidth,
  row,
  metric,
  select,
  btn,
  box,
  details,
  json,
  note,
  warning,
  ink,
  green,
  red,
} from './ui.mjs'

const names = ['Input', 'Codec', 'Clock', 'Terrain', 'Camera', 'Physics', 'World', 'Render', 'Game']
const links = [
  [0, 4],
  [0, 5],
  [1, 3],
  [2, 5],
  [3, 6],
  [4, 7],
  [5, 6],
  [6, 7],
  [7, 8],
]
const example = cycle => ({ names, edges: cycle ? [...links, [7, 6]] : links, cycle })
const lines = graph =>
  graph.edges.map(([a, b]) => graph.names[a] + ' -> ' + graph.names[b]).join('\n')

export function parseLinks(input) {
  const ids = new Map()
  const edges = []
  function id(name) {
    if (!name || name.length > 48) throw Error('Use module names from 1 to 48 characters.')
    if (!ids.has(name)) ids.set(name, ids.size)
    return ids.get(name)
  }
  for (const [i, raw] of input.split(/\r\n?|\n/).entries()) {
    if (!raw.trim()) continue
    const parts = raw.split(/->|→/).map(x => x.trim())
    if (parts.length !== 2)
      throw Error('Line ' + (i + 1) + ' needs one arrow, as in Input -> Camera.')
    const pair = parts.map(id)
    if (!edges.some(([a, b]) => a === pair[0] && b === pair[1])) edges.push(pair)
    if (ids.size > 24 || edges.length > 60)
      throw Error('Use up to 24 labels and 60 links in this diagram.')
  }
  if (!edges.length) throw Error('Enter at least one link.')
  return { names: [...ids.keys()], edges }
}

export function mapLayout(model, portrait = false) {
  const graph = dependencyGraph(model.names.length, model.edges)
  const levels = [...new Set(graph.nodes.map(n => n.level))].sort((a, b) => a - b)
  const counts = levels.map(level => graph.nodes.filter(n => n.level === level).length)
  const width = portrait ? Math.max(246, Math.max(...counts) * 102 + 18) : levels.length * 170 + 44
  const height = portrait ? levels.length * 92 + 8 : Math.max(2, ...counts) * 84 + 62
  const nodes = graph.nodes.map(n => {
    const col = levels.indexOf(n.level)
    return {
      ...n,
      name: model.names[n.index],
      x: portrait ? ((n.offset + 0.5) * width) / counts[col] : 107 + col * 170,
      y: portrait ? 48 + col * 92 : 36 + ((n.offset + 1) * (height - 36)) / (counts[col] + 1),
    }
  })
  const groups = new Map()
  for (const n of nodes)
    if (n.cycle) {
      if (!groups.has(n.component)) groups.set(n.component, [])
      groups.get(n.component).push(n.name)
    }
  return { graph, nodes, levels, width, height, portrait, cycles: [...groups.values()] }
}

// Route long imports through the nearest channel that clears intervening
// nodes. Swap the axes on a narrow screen, keeping graph levels unchanged.
export function routeEdges(layout, edges) {
  const { nodes, portrait, width, height } = layout
  const pos = n => (portrait ? [n.y, n.x] : [n.x, n.y])
  const point = (u, v) => (portrait ? v + ' ' + u : u + ' ' + v)
  const deep = portrait ? 24 : 62
  const across = portrait ? 45 : 23
  const used = []
  function port(edge, side) {
    const peers = edges.filter(
      e => e[side] === edge[side] && nodes[e[0]].level !== nodes[e[1]].level,
    )
    peers.sort((a, b) => pos(nodes[a[1 - side]])[1] - pos(nodes[b[1 - side]])[1])
    return (
      (peers.indexOf(edge) - (peers.length - 1) / 2) *
      Math.min(14, 26 / Math.max(1, peers.length - 1))
    )
  }
  return edges.map(edge => {
    const [a, b] = edge.map(i => nodes[i])
    const [u, v] = pos(a),
      [end, tip] = pos(b)
    if (a === b) return `M${a.x + 12} ${a.y - 22}c0 -21 -24 -21 -24 0`
    if (u === end) {
      const sign = v < tip ? 1 : -1
      const x = u + sign * 8
      const first = point(x, v + across * sign),
        last = point(x, tip - across * sign)
      if (Math.abs(a.offset - b.offset) === 1) return 'M' + first + ' L' + last
      const side = u + (deep + 22) * sign
      return 'M' + first + ' C' + point(side, v) + ' ' + point(side, tip) + ' ' + last
    }
    const start = u + deep,
      finish = end - deep
    const from = v + port(edge, 0),
      to = tip + port(edge, 1)
    const startPoint = point(start, from),
      endPoint = point(finish, to)
    const mid = (start + finish) / 2
    const blockers = nodes.map(pos).filter(([x]) => x > u && x < end)
    if (!blockers.length)
      return 'M' + startPoint + ' C' + point(mid, from) + ' ' + point(mid, to) + ' ' + endPoint
    const desired = (from + to) / 2
    let lane = desired,
      cost = Infinity
    for (let i = portrait ? 7 : 38; i < (portrait ? width : height) - 6; i += 2) {
      if (blockers.some(([, where]) => Math.abs(where - i) < across + 6)) continue
      const occupied = used.some(
        slot => slot.end > u && slot.u < end && Math.abs(slot.lane - i) < 9,
      )
      const penalty = Math.abs(i - desired) + (occupied ? 40 : 0)
      if (penalty < cost) {
        lane = i
        cost = penalty
      }
    }
    used.push({ u, end, lane })
    return (
      'M' +
      startPoint +
      ' C' +
      point(start + 22, from) +
      ' ' +
      point(start + 18, lane) +
      ' ' +
      point(start + 36, lane) +
      ' L' +
      point(finish - 36, lane) +
      ' C' +
      point(finish - 18, lane) +
      ' ' +
      point(finish - 22, to) +
      ' ' +
      endPoint
    )
  })
}

// Fit wide capitals and non-Latin names without letting a label
// reach another node. The full value stays in the picker and accessible name.
function shortName(name, portrait) {
  const max = portrait ? 73 : 107
  const text = []
  let width = 0
  for (const glyph of name) {
    const advance = /[iljtI .]/.test(glyph)
      ? 5
      : /[MW@]|[^\x00-\x7F]/.test(glyph)
        ? 15
        : /[A-Z]/.test(glyph)
          ? 11
          : 9
    if (width + advance > max) return text.slice(0, -1).join('') + '…'
    text.push(glyph)
    width += advance
  }
  return text.join('')
}

export function DependencyMap() {
  const [model, replace] = useState(() => example(true))
  const [root, pick] = useState(1)
  const [input, edit] = useState(() => lines(model))
  const [error, setError] = useState('')
  const [host, panelWidth] = usePanelWidth()
  const portrait = panelWidth < 650
  const layout = useMemo(() => mapLayout(model, portrait), [model, portrait])
  const { graph, nodes, levels, width, height, cycles } = layout
  const paths = useMemo(() => routeEdges(layout, model.edges), [layout, model])
  const half = portrait ? 43 : 60
  const affected = graph.affected(root)
  const names = model.names
  const active = i => root === i || affected.includes(i)
  const colors = [ink, green, red, '#8a9484']
  function load(next, id = 0) {
    replace(next)
    pick(id)
    edit(lines(next))
    setError('')
  }
  function apply() {
    try {
      load(parseLinks(input))
    } catch (e) {
      setError(e.message)
    }
  }
  const summary = cycles.length
    ? 'Cycles · ' + cycles.map(group => group.join(' ↔ ')).join(' / ') + '.'
    : 'There are no cycles.'
  return h(
    'div',
    null,
    row(
      select('Changed module', names, root, pick),
      model.cycle !== undefined &&
        btn(
          model.cycle ? 'Remove cycle' : 'Introduce cycle',
          () => load(example(!model.cycle), root),
          { className: 'btn' },
        ),
      metric('Cyclic modules', String(nodes.filter(n => n.cycle).length)),
      metric('Downstream', String(affected.length)),
    ),
    h(
      'div',
      {
        ref: host,
        className: 'graph-scroll',
        role: 'region',
        'aria-label': 'Module graph',
        tabIndex: 0,
      },
      h(
        'svg',
        {
          viewBox: '0 0 ' + width + ' ' + height,
          style: { minWidth: width * 0.76, maxWidth: width * 1.15, margin: '0 auto' },
          'aria-label': 'Select a changed module',
          role: 'group',
        },
        h(
          'defs',
          null,
          colors.map((color, i) =>
            h(
              'marker',
              {
                key: i,
                id: 'arrow-' + i,
                orient: 'auto',
                markerWidth: 7,
                markerHeight: 7,
                refX: 6,
                refY: 3.5,
              },
              h('path', { d: 'M0 0L6 3.5L0 7Z', fill: color }),
            ),
          ),
        ),
        !portrait &&
          levels.map((level, col) =>
            h(
              'text',
              {
                key: level,
                x: 107 + 170 * col,
                y: 23,
                textAnchor: 'middle',
                fill: '#5f615a',
                fontSize: 14,
              },
              level + ' upstream',
            ),
          ),
        model.edges.map(([a, b], i) => {
          const color = graph.path(b, a) ? 2 : active(a) ? 1 : 3
          return h('path', {
            key: i,
            d: paths[i],
            stroke: colors[color],
            strokeWidth: 1.9,
            fill: 'none',
            markerEnd: 'url(#arrow-' + color + ')',
          })
        }),
        nodes.map(n =>
          h(
            'g',
            {
              key: n.index,
              role: 'button',
              tabIndex: 0,
              'aria-label':
                n.name + (portrait ? ' ' + n.level + ' upstream' : '') + ', select module',
              'aria-pressed': root === n.index,
              'data-level': n.level,
              'data-order': n.offset,
              className: 'module-node',
              onClick: () => pick(n.index),
              onKeyDown: event => {
                if (['Enter', ' '].includes(event.key)) {
                  event.preventDefault()
                  pick(n.index)
                }
              },
            },
            h('title', null, n.name + ' · ' + n.level + ' upstream'),
            h('rect', {
              x: n.x - half,
              y: n.y - 21,
              width: half * 2,
              height: 42,
              rx: 5,
              fill: root === n.index ? ink : active(n.index) ? green : '#e5e9df',
              stroke: n.cycle ? red : 'transparent',
              strokeWidth: 3,
            }),
            h(
              'text',
              {
                x: n.x,
                y: n.y + (portrait ? -2 : 5),
                textAnchor: 'middle',
                fill: active(n.index) ? 'white' : ink,
                fontSize: 15,
              },
              shortName(n.name, portrait),
            ),
            portrait &&
              h(
                'text',
                {
                  x: n.x,
                  y: n.y + 13,
                  fill: active(n.index) ? 'white' : ink,
                  fontSize: 12,
                  textAnchor: 'middle',
                },
                ' ' + n.level + ' upstream',
              ),
          ),
        ),
      ),
    ),
    note(
      'After an edit to ' +
        names[root] +
        ', revisit ' +
        (affected.map(i => names[i]).join(', ') || 'no other modules') +
        '. ' +
        summary,
    ),
    details(
      'An arrow points from a requirement to its consumer. Upstream counts exclude modules in the same group. Red links can lead back to their starting point.',
    ),
    row(
      btn('Save graph JSON', () =>
        json('modules.json', {
          portrait,
          nodes,
          edges: model.edges,
          cycles,
          changed: root,
          affected,
        }),
      ),
    ),
    h(
      'details',
      null,
      h('summary', null, 'Map your own imports'),
      box('One link per line, requirement -> consumer', input, edit),
      row(
        btn('Apply links', apply, { className: 'btn' }),
        btn('Restore demo links', () => load(example(true), 1)),
      ),
      warning(error),
    ),
  )
}
