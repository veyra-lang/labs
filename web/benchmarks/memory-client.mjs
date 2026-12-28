const { wasm, fields, pages, tests, game } = __MEMORY_DATA__
const unit = 65536
const $ = id => document.getElementById(id)
const put = (id, value) => {
  $(id).textContent = value
}
const count = n => n.toLocaleString('en-US')
const bytes = n => count(n) + ' B'
const delta = n => (n > 0 ? '+' : '') + bytes(n)
const pagesView = []
for (let i = 0; i < pages; i++) {
  const block = document.createElement('span')
  $('pageList').append(block)
  pagesView.push(block)
}
let module, vm
const percent = n => Math.max(0, Math.min(100, (n * 100) / unit)) + '%'
function describe() {
  const size = vm.memory.buffer.byteLength
  const [values, text] = fields
  const used = 4 * vm[values.count].value + vm[text.count].value
  const reserved = 4 * vm[values.room].value + vm[text.room].value
  for (const [i, tile] of pagesView.entries()) {
    const start = i * unit
    tile.classList.toggle('on', size > start)
    const a = percent(used - start),
      b = percent(reserved - start)
    tile.style.background =
      start >= size
        ? 'transparent'
        : 'linear-gradient(to bottom,#20785a 0 ' +
          a +
          ',#e37e38 ' +
          a +
          ' ' +
          b +
          ',#c9cbba ' +
          b +
          ' 100%)'
  }
  put('pageCount', size / unit + (size === unit ? ' page' : ' pages') + ' of ' + pages)
  put('allocated', bytes(size))
  put('payload', bytes(used))
  put('spare', bytes(reserved - used))
  put('slack', bytes(size - reserved))
  put(
    'breakdown',
    count(vm[values.count].value) + ' integers × 4 B + ' + vm[text.count].value + ' B of text',
  )
}
function reset() {
  module ??= new WebAssembly.Module(Uint8Array.from(atob(wasm), v => v.charCodeAt(0)))
  vm = new WebAssembly.Instance(module, { math: Math }).exports
  $('readings').value = '0'
  put('quantity', '0')
  put('effect', 'The new instance starts with zero pages. Try adding one reading.')
  describe()
}
function run(n) {
  const before = vm.memory.buffer.byteLength
  $('readings').value = String(n)
  put('quantity', count(n))
  if (n > 0) vm.main(n)
  else vm.clear()
  const after = vm.memory.buffer.byteLength
  const used = vm[fields[0].count].value
  const difference = after - before
  put(
    'effect',
    n > used
      ? 'The first 100,000 readings fit. The last write returned false and left the values intact.'
      : n === 0
        ? after
          ? 'Both lengths are zero. The capacity stays available for the next run.'
          : 'Both lengths are zero. No pages allocated.'
        : difference
          ? 'The module added ' +
            count(difference / unit) +
            (difference === unit ? ' page.' : ' pages.') +
            ' Each page is 65,536 bytes.'
          : 'The existing pages were enough for all ' + count(n) + ' readings.',
  )
  describe()
}
try {
  reset()
  $('readings').oninput = e => run(Number(e.target.value))
  for (const b of document.querySelectorAll('[data-rows]'))
    b.onclick = () => run(Number(b.dataset.rows))
  $('empty').onclick = () => run(0)
  $('renew').onclick = reset
} catch {
  put(
    'effect',
    'This tab cannot start the WebAssembly example. The recorded measurements below are available without it.',
  )
  for (const item of document.querySelectorAll('.live input,.live button')) item.disabled = true
}
const labels = {
  rss: 'Resident memory includes code, stacks and heap pages across the Node process.',
  heapUsed: 'The used JavaScript heap excludes the backing storage of external arrays.',
  external:
    'External memory includes native objects that JavaScript references. It includes the ArrayBuffer counter.',
  arrayBuffers:
    'ArrayBuffer storage covers buffers tracked by Node. It is not a measurement of every byte held by the process.',
}
const pretty = v => {
  const n = Math.abs(v)
  const scale = n >= 1048576 ? 1048576 : n >= 1024 ? 1024 : 1
  return (
    (v < 0 ? '−' : '') +
    Number((n / scale).toFixed(2)) +
    (scale === 1 ? ' B' : scale === 1024 ? ' KiB' : ' MiB')
  )
}
const svg = $('trend')
function primitive(tag, attrs, label) {
  const item = document.createElementNS(svg.namespaceURI, tag)
  for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, String(v))
  if (label != null) item.textContent = label
  svg.append(item)
  return item
}
function draw() {
  const { before, measurements } = tests[Number($('workload').value)]
  const field = $('counter').value
  const samples = [0, ...measurements.map(s => s[field] - before[field])]
  svg.replaceChildren()
  const width = svg.clientWidth,
    height = svg.clientHeight
  const x = i => 84 + ((width - 102) * i) / (samples.length - 1)
  const min = Math.min(...samples),
    max = Math.max(...samples)
  const span = max - min || 2
  const y = n => (min === max ? height * 0.46 : 15 + ((height - 49) * (max - n)) / span)
  for (const v of new Set([min, 0, max])) {
    const position = y(v)
    primitive('line', {
      x1: 80,
      y1: position,
      x2: width - 8,
      y2: position,
      stroke: v === 0 ? '#697469' : '#d6d6c9',
      'stroke-dasharray': v === 0 ? '0' : '3 5',
    })
    if (
      v === 0 &&
      min !== max &&
      ((min < 0 && y(min) - position < 17) || (max > 0 && position - y(max) < 17))
    )
      continue
    primitive(
      'text',
      {
        x: 72,
        y: position + 4,
        fill: '#485248',
        'font-family': 'monospace',
        'font-size': 11,
        'text-anchor': 'end',
      },
      pretty(v),
    )
  }
  primitive('polyline', {
    points: samples.map((v, i) => x(i) + ',' + y(v)).join(' '),
    fill: 'none',
    stroke: '#166e54',
    'stroke-width': 2.2,
    'stroke-linejoin': 'round',
  })
  samples.forEach((v, i) => {
    const point = primitive('circle', { cx: x(i), cy: y(v), r: 3.7, fill: '#166e54' })
    const title = document.createElementNS(svg.namespaceURI, 'title')
    title.textContent = 'After ' + i + ' batches · ' + delta(v)
    point.append(title)
    if (
      i === 0 ||
      i === samples.length - 1 ||
      width > 540 ||
      (i % 3 === 0 && i !== samples.length - 2)
    )
      primitive(
        'text',
        {
          x: x(i),
          y: height - 9,
          fill: '#485248',
          'font-family': 'monospace',
          'font-size': 12,
          'text-anchor': 'middle',
        },
        i,
      )
  })
}
function show() {
  const sample = tests[Number($('workload').value)]
  const key = $('counter').value
  put('sampleName', sample.name)
  const start = sample.before[key],
    end = sample.after[key],
    change = end - start
  put('before', pretty(start))
  put('after', pretty(end))
  put('delta', (change > 0 ? '+' : '') + pretty(change))
  put(
    'caption',
    'Change from baseline after each batch · ' +
      count(sample.operations) +
      ' operations in ' +
      sample.measurements.length +
      ' measured batches.',
  )
  put(
    'meaning',
    labels[key] +
      ' ' +
      (change === 0
        ? 'The last reading matched the baseline.'
        : 'The final reading was ' +
          bytes(Math.abs(change)) +
          (change < 0 ? ' lower.' : ' higher.')),
  )
  const table = $('samples')
  table.replaceChildren()
  for (const [i, entry] of [sample.before, ...sample.measurements].entries()) {
    const row = document.createElement('tr')
    for (const text of [i || 'Start', count(entry[key]), delta(entry[key] - start)]) {
      const cell = document.createElement('td')
      cell.textContent = String(text)
      row.append(cell)
    }
    table.append(row)
  }
  draw()
}
$('workload').value = String(game)
$('workload').onchange = show
$('counter').onchange = show
new ResizeObserver(draw).observe(svg)
show()
