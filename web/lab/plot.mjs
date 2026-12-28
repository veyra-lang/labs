// Input comparison. Only built-in fixtures get a precomputed chart.
// A source edit invalidates all derived values before the next worker call.
import { describe } from './probes.mjs'
import { download } from '../../gallery/paint.mjs'
const $ = id => document.getElementById(id)
const show = (n, type) => (type === 'bool' ? String(!!n) : describe(n))
const literal = (n, type) => {
  if (type === 'bool') return String(!!n)
  if (type === 'int') return n === -2147483648 ? '(-2147483647 - 1)' : String(n)
  const value = Object.is(n, -0) ? '-0' : String(n)
  return value + (/[.e]/i.test(value) ? '' : '.0') + (type === 'double' ? 'f64' : '')
}
function pointAt(report, i) {
  const values = report.args.slice()
  if (report.index >= 0) values[report.index] = report.points[i].x
  return values
}
export function assertion(report, i) {
  const point = report.points[i],
    fn = report.fn
  if (point.failure || point.y == null) return null
  const args = pointAt(report, i).map((n, j) => literal(n, fn.params[j].type))
  const call = fn.name + '(' + args.join(', ') + ')'
  const expected = literal(point.y, fn.result)
  const label =
    fn.name +
    ' sample ' +
    (report.index < 0
      ? 'result'
      : fn.params[report.index].name + ' ' + literal(point.x, fn.params[report.index].type))
  return 'test "' + label + '" {\n    assert ' + call + ' == ' + expected + '\n}'
}

export function plot({ editor, run }) {
  let report, selected, original, parameter, planned, fromFixture
  const box = $('explore'),
    chart = $('distribution'),
    index = $('which-input'),
    slider = $('point')
  function refresh() {
    const sample = report.points[selected]
    const call = pointAt(report, selected)
    const { fn } = report
    $('actual-call').textContent =
      fn.name + '(' + call.map((n, j) => show(n, fn.params[j].type)).join(', ') + ')'
    $('actual-result').textContent = sample.failure ? 'Stopped' : show(sample.y, fn.result)
    $('actual-result').classList.toggle('failed', !!sample.failure)
    $('point-note').textContent =
      sample.failure ||
      (report.index < 0
        ? 'Use Trace to see what happened inside the function.'
        : 'Drag to choose a call. Each value starts with fresh state.')
    $('point-note').classList.toggle('failed', !!sample.failure)
    $('pin-value').hidden = !!sample.failure || sample.y == null
    slider.value = String(selected)
    const summary = $('actual-call').textContent + ' = ' + $('actual-result').textContent
    slider.setAttribute('aria-valuetext', summary)
    $('jump-to-result').hidden = false
    $('jump-to-result').classList.toggle('alert', !!sample.failure)
    $('compact-status').textContent = (fromFixture ? 'Example · ' : '') + summary
    const w = 336 / report.points.length
    const cap = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
    const finite = report.points.filter(p => !p.failure && p.y !== null).map(p => p.y)
    const maximum = Math.max(0, ...finite),
      minimum = Math.min(0, ...finite)
    const scale = Math.max(Math.abs(minimum), Math.abs(maximum)) || 1
    const y = n =>
      123 - 111 * ((n / scale - minimum / scale) / (maximum / scale - minimum / scale || 1))
    const zero = y(0)
    const nodes = []
    function mark(tag, attrs) {
      const shape = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [name, value] of Object.entries(attrs)) shape.setAttribute(name, String(value))
      nodes.push(shape)
    }
    for (const level of [12, 49, 86, 123])
      mark('line', {
        x1: 0,
        y1: level,
        x2: 336,
        y2: level,
        stroke: '#deddd2',
        'stroke-width': 0.85,
      })
    mark('line', { x1: 0, y1: zero, x2: 336, y2: zero, stroke: '#888980', 'stroke-width': 1 })
    for (const [i, p] of report.points.entries()) {
      const x = w * (i + 0.5),
        active = i === selected
      const color = active ? '#ce3d0c' : '#246957'
      if (active)
        mark('rect', { x: x - w * 0.48, y: 4, width: w * 0.96, height: 126, fill: '#eb6c3720' })
      if (p.failure) {
        mark('path', {
          d: 'M' + (x - 3) + ' ' + (zero - 4) + 'l6 7m0 -7l-6 7',
          stroke: '#9a230c',
          fill: 'none',
          'stroke-width': active ? 3 : 2,
        })
      } else {
        const h = Math.max(1.7, Math.abs(y(p.y) - zero))
        mark('rect', {
          x: x - w * 0.35,
          y: cap(Math.min(zero, y(p.y)), 11, 123),
          width: w * 0.7,
          height: h,
          fill: color,
          rx: Math.min(1.3, w * 0.09),
        })
        if (active)
          mark('circle', {
            cx: x,
            cy: y(p.y),
            r: 4.7,
            fill: color,
            stroke: '#f9f8f2',
            'stroke-width': 1.6,
          })
      }
    }
    chart.replaceChildren(...nodes)
    chart.setAttribute('aria-label', summary)
  }
  function selectAt(e) {
    if (!report || report.index < 0) return
    const rect = chart.getBoundingClientRect()
    selected = Math.max(
      0,
      Math.min(
        report.points.length - 1,
        Math.floor((report.points.length * (e.clientX - rect.left)) / rect.width),
      ),
    )
    refresh()
  }
  chart.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return
    chart.setPointerCapture(e.pointerId)
    selectAt(e)
  }
  chart.onpointermove = e => {
    if (chart.hasPointerCapture(e.pointerId)) selectAt(e)
  }
  slider.oninput = () => {
    selected = Number(slider.value)
    refresh()
  }
  const current = () => report && original === editor.value
  function apply() {
    if (!current()) return false
    $('entry').value = report.fn.name
    $('args').value = pointAt(report, selected)
      .map(n => (Object.is(n, -0) ? '-0' : String(n)))
      .join(' ')
    return true
  }
  $('trace-point').onclick = () => {
    if (apply()) run('trace')
  }
  $('run-point').onclick = () => {
    if (apply()) run()
  }
  $('save-grid').onclick = () => {
    if (!current()) return
    const data = {
      format: 'veyra.inputs.1',
      source: fromFixture ? 'lesson' : 'editor',
      fn: report.fn,
      parameter: parameter?.name ?? null,
      selected,
      points: report.points.map((p, i) => ({
        arguments: pointAt(report, i),
        result: p.failure ? undefined : p.y,
        error: p.failure,
        memoryBytes: p.memory,
      })),
    }
    download(JSON.stringify(data, null, 2) + '\n', 'inputs.json', 'application/json')
  }
  $('pin-value').onclick = () => {
    if (!current()) return
    const statement = assertion(report, selected)
    if (!statement) return
    const value = editor.value.trimEnd() + '\n\n' + statement + '\n'
    if (value.length > 65536) {
      $('point-note').textContent = 'The new test would exceed the editor size limit.'
      return
    }
    const title = statement.slice(0, statement.indexOf('{')).trim()
    if (editor.value.includes(title)) {
      $('point-note').textContent =
        'There is already a test for this input. Check it in the editor.'
      return
    }
    editor.setRangeText(value, 0, editor.value.length, 'end')
    editor.scrollTop = editor.scrollHeight
    editor.dispatchEvent(new Event('input'))
    run('test')
  }
  function chooseParam() {
    const p = report.fn.params[Number(index.value)]
    const n = report.args[Number(index.value)]
    $('range-from').value = String(p.type === 'bool' ? 0 : Math.min(0, n))
    $('range-to').value = String(p.type === 'bool' ? 1 : Math.max(10, n))
    $('range-from').disabled = $('range-to').disabled = p.type === 'bool'
  }
  index.onchange = chooseParam
  function display(data, fixture = false, matchInput = false) {
    report = data
    fromFixture = fixture
    original = editor.value
    selected = report.chosen
    if (matchInput && report.index >= 0) {
      const raw = $('args').value.trim().split(/[ ,]+/).filter(Boolean)[report.index]
      const at = report.points.findIndex(p => p.x === Number(raw))
      if (at >= 0) selected = at
    }
    parameter = report.index < 0 ? null : report.fn.params[report.index]
    $('origin').textContent = fixture ? 'Example output · precomputed' : 'Local run · WebAssembly'
    $('plot-title').textContent = parameter
      ? 'Vary ' + parameter.name
      : 'One call to ' + report.fn.name
    const count = report.points.filter(p => p.failure).length
    $('plot-summary').textContent = parameter
      ? report.points.length + ' calls' + (count ? ' · ' + count + ' stopped' : '')
      : ''
    $('plot-area').hidden = $('range-form').hidden = !parameter
    $('choose-param').hidden = report.fn.params.length < 2
    $('range-options').open = false
    if (parameter) {
      const a = report.points[0].x,
        b = report.points.at(-1).x
      $('smallest').textContent = show(a, parameter.type)
      $('largest').textContent = show(b, parameter.type)
      index.replaceChildren(
        ...report.fn.params.map((p, i) => new Option(p.name + ' · ' + p.type, String(i))),
      )
      index.value = String(report.index)
      chooseParam()
      $('range-from').value = String(a)
      $('range-to').value = String(b)
    }
    slider.max = String(report.points.length - 1)
    box.hidden = false
    $('out').hidden = true
    $('status').hidden = true
    refresh()
  }
  function hide() {
    box.hidden = true
    $('status').hidden = false
    $('out').hidden = false
    report = null
  }
  $('range-form').onsubmit = e => {
    e.preventDefault()
    if (!current()) return
    planned = {
      index: Number(index.value),
      from: $('range-from').value.trim(),
      to: $('range-to').value.trim(),
    }
    run('sweep')
  }
  $('explore-inputs').onclick = () => {
    planned = undefined
    run('sweep')
  }
  return { display, hide, range: () => planned }
}
