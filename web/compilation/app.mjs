const byId = id => document.getElementById(id)
const data = __TRIALS__
const labels = {
  veyrac: 'Veyra · direct',
  package: 'Veyra · npm',
  cached: 'Veyra · object cache',
  rustc: 'Rust',
  incremental: 'Rust · incremental',
}
const colors = {
  veyrac: 'direct',
  cached: 'cache',
  package: 'full',
  rustc: 'rust',
  incremental: 'incremental',
}
const target = () => document.querySelector('#target input:checked').value
const median = values => {
  const sorted = values.slice().sort((a, b) => a - b)
  const n = Math.floor(values.length / 2)
  return values.length % 2 ? sorted[n] : (sorted[n - 1] + sorted[n]) / 2
}
const number = value =>
  value.toLocaleString('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: value < 10 ? 2 : 1,
  })
function element(tag, text, cls) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (cls) node.className = cls
  return node
}

function chart(series, unit, scale) {
  const graph = byId('chart')
  graph.replaceChildren()
  const maximum = Math.max(...series.flatMap(x => x.values))
  const percent = n => ((n / maximum) * 100).toFixed(3) + '%'
  for (const { compiler, values, mid } of series) {
    const row = element('div', undefined, 'ct-series')
    const track = element('div', undefined, 'ct-track')
    track.setAttribute('aria-hidden', 'true')
    const fill = element('div', undefined, 'ct-fill ' + colors[compiler])
    fill.style.width = percent(mid)
    track.append(fill)
    for (const [j, value] of values.entries()) {
      const tick = element('i')
      tick.style.left = percent(value)
      tick.title = 'Round ' + (j + 1) + ' · ' + number(value * scale) + ' ' + unit
      track.append(tick)
    }
    row.append(
      element('span', labels[compiler]),
      track,
      element('strong', number(mid * scale) + ' ' + unit),
    )
    graph.append(row)
  }
}

function raw(series, unit, scale, name) {
  const table = byId('samples')
  table.replaceChildren()
  table.append(element('caption', name + ' · ' + unit + ' per build'))
  const header = table.createTHead().insertRow()
  for (const label of ['Round', ...series.map(s => labels[s.compiler])]) {
    const th = element('th', label)
    th.scope = 'col'
    header.append(th)
  }
  const body = table.createTBody()
  for (let j = 0; j <= series[0].values.length; ++j) {
    const last = j === series[0].values.length
    const row = body.insertRow()
    const label = element('th', last ? 'Median' : String(j + 1))
    label.scope = 'row'
    row.append(label)
    for (const s of series)
      row.insertCell().textContent = ((last ? s.mid : s.values[j]) * scale).toFixed(3)
  }
}

function refresh() {
  const mode = target()
  const browser = byId('browser').value
  const onDevice = mode === 'browser'
  byId('browser-label').hidden = !onDevice
  const workload = byId('workload').value
  const phase = byId('phase').value
  const project = data.cases.find(p => p.id === workload)
  const rows = data.rows.filter(
    row =>
      row.id === workload &&
      row.target === mode &&
      row.phase === phase &&
      (!onDevice || row.browser === browser),
  )
  const names = onDevice
    ? ['veyrac', 'package']
    : mode === 'native'
      ? ['veyrac', 'cached', 'package', 'rustc', 'incremental']
      : ['veyrac', 'package', 'rustc', 'incremental']
  const series = names.map(compiler => {
    const values = rows
      .filter(row => row.compiler === compiler)
      .sort((a, b) => a.round - b.round)
      .map(row => row.ms)
    return { compiler, values, mid: median(values) }
  })
  const focus = series[0]
  const peer = series.find(row => row.compiler === (onDevice ? 'package' : 'rustc'))
  const scale = focus.mid < 0.1 ? 1000 : 1
  const unit = scale === 1 ? 'ms' : 'µs'
  const ratio = peer.mid / focus.mid
  const other = onDevice ? 'The npm interface' : 'Rust'
  byId('time').textContent = number(focus.mid * scale)
  byId('unit').textContent = unit
  byId('comparison').textContent =
    ratio >= 1
      ? other + ' took ' + number(ratio) + '× as long for this build.'
      : 'Veyra took ' +
        number(1 / ratio) +
        '× as long as ' +
        (onDevice ? 'the npm interface' : 'Rust') +
        ' for this build.'
  const average = row => row.values.reduce((a, b) => a + b, 0) / row.values.length
  const label = value => number(value * scale) + ' ' + unit
  const fastest = Math.min(...focus.values)
  const longest = Math.max(...focus.values)
  const note =
    longest > focus.mid * 3
      ? ' The slowest sample was in round ' +
        (focus.values.indexOf(longest) + 1) +
        '. It is included.'
      : ''
  byId('spread').textContent =
    'Veyra ranged from ' +
    label(fastest) +
    ' to ' +
    label(longest) +
    '. The average was ' +
    label(average(focus)) +
    ' for Veyra and ' +
    label(average(peer)) +
    ' for ' +
    (onDevice ? 'the npm interface' : 'Rust') +
    '.' +
    note
  const batch = rows[0].batch ?? 1
  byId('sample-count').textContent =
    focus.values.length +
    ' rounds per route' +
    (batch > 1 ? ' · ' + batch.toLocaleString('en-US') + ' builds per round' : '')
  const notes = onDevice
    ? {
        cold: 'A new worker starts with compiler files already in memory.',
        warm: 'The same worker builds unchanged source repeatedly.',
        edit: 'Each build changes one file inside the same worker.',
      }
    : {
        cold: 'A new process starts with an empty build directory and compiler cache.',
        warm: 'A new process rebuilds unchanged source. Only marked rows use a compiler cache.',
        edit: 'A new process rebuilds after a single change. ' + project.edit,
      }
  byId('conditions').textContent =
    notes[phase] + (mode === 'native' ? ' Every result is linked.' : '')
  byId('edits').textContent = 'One-file edit · ' + project.edit
  byId('commands').textContent = onDevice
    ? browser +
      ' ' +
      data.browsers[browser] +
      '\n' +
      'Direct: createCompiler(wasm).compile(source)\nPackage: compile(files, { metadata: false })'
    : [
        data.local.rustc,
        data.local.cc,
        '',
        ...names.map(k => data.commands[mode + '/' + workload][k]),
      ].join('\n')
  chart(series, unit, scale)
  raw(series, unit, scale, project.name)
}
byId('workload').value = 'route'
for (const node of document.querySelectorAll('.ct-controls input, .ct-controls select'))
  node.addEventListener('change', refresh)
refresh()

function filterCorpus() {
  const folder = byId('corpus-folder').value
  const query = byId('corpus-filter').value.trim().toLowerCase()
  let count = 0
  for (const row of byId('corpus-table').tBodies[0].rows) {
    row.hidden =
      (folder !== 'all' && row.dataset.group !== folder) ||
      !row.cells[0].textContent.toLowerCase().includes(query)
    if (!row.hidden) count++
  }
  byId('corpus-count').textContent = count === 1 ? '1 program' : count + ' programs'
}
byId('corpus-folder').onchange = filterCorpus
byId('corpus-filter').oninput = filterCorpus
filterCorpus()

const examples = {
  squares: [
    10,
    `pub fn main(n: int) -> int {
    var total = 0
    for i in 1..=n {
        total += sqr(i)
    }
    return total
}`,
  ],
  sequence: [
    12,
    `pub fn main(n: int) -> int {
    var a = 0
    var b = 1
    repeat n {
        a, b = b, a + b
    }
    return a
}`,
  ],
  mask: [
    10,
    `mask cheap[64]
mask inStock[64]
mask chosen[64]

pub fn main(limit: int) -> int {
    for i in 0..64 {
        cheap[i] = i < limit
        inStock[i] = i % 3 != 0
    }
    chosen = cheap & inStock
    return count(chosen)
}`,
  ],
  packet: [
    75,
    `packet Level[42] { value: byte, ready: bool }

pub fn main(n: int) -> int {
    let size = Level.pack(n, true)
    guard Level.unpack(size) else { return -1 }
    return Level.value
}`,
  ],
  factorial: [
    1000,
    `big product[4096] = 1n

pub fn main(n: int) -> int {
    assert n >= 0
    for i in 2..=n {
        product *= i
    }
    return product.digits
}`,
  ],
  curve: [
    250,
    `curve Lift pingpong {
    0s: 0.0,
    500ms: 2.0 smooth,
    1s: 2.0 hold
}

pub fn main(ms: int) -> real =
    Lift.at(real(ms) / 1000.0)`,
  ],
  terrain: [
    3,
    `world Map[16, 16, 16] chunk 4 { air, stone }

pub fn main(radius: int) -> int {
    guard radius >= 0 && radius <= 7 else {
        return -1
    }
    Map.ball(8, 8, 8, radius, Map.stone)
    return Map.solid
}`,
  ],
  tensor: [
    6,
    `tensor query[1, 1]
tensor key[2, 1]
tensor value[2, 1]
tensor result[1, 1]

pub fn main(n: int) -> real {
    value[0, 0] = 2.0
    value[1, 0] = real(n)
    attention(query, key, value, result)
    return result[0, 0]
}`,
  ],
  dice: [
    42,
    `rng dice = 1

pub fn main(seed: int) -> int {
    dice.seed(seed)
    return dice.roll(6) + dice.roll(6)
}`,
  ],
}
import { annotate } from '../lab/annotate.mjs'
const editor = byId('source')
const paintEditor = annotate(editor)
const status = byId('result')
const button = byId('compile')
const download = byId('download')
const argument = byId('argument')
const engine = Uint8Array.from(atob(__ENGINE__), c => c.charCodeAt(0))
let current
function stop() {
  if (current) {
    current.worker.terminate()
    clearTimeout(current.timer)
    URL.revokeObjectURL(current.url)
    current = undefined
  }
  button.disabled = false
}
function changed() {
  stop()
  byId('edited').hidden = editor.value === examples[byId('example').value][1]
  if (download.href) URL.revokeObjectURL(download.href)
  download.removeAttribute('href')
  download.hidden = true
  status.classList.remove('invalid')
  status.textContent = 'Ready to compile.'
}
function restore() {
  const [n, source] = examples[byId('example').value]
  editor.value = source
  paintEditor()
  argument.value = String(n)
  changed()
}
function showResult(text, error = false) {
  status.classList.toggle('invalid', error)
  status.textContent = text
  // Keep the result next to the button on short screens. If the reader
  // scrolled away while the worker was running, leave their place alone.
  const box = button.getBoundingClientRect()
  if (
    box.bottom > 0 &&
    box.top < innerHeight &&
    status.getBoundingClientRect().bottom > innerHeight
  )
    status.scrollIntoView({ block: 'nearest' })
}
function run() {
  if (current) return
  changed()
  if (!argument.value || !argument.checkValidity()) {
    showResult('Enter an integer from −2,147,483,648 to 2,147,483,647.', true)
    argument.focus()
    return
  }
  if (editor.value.length > 20000) {
    showResult('This example editor accepts up to 20,000 characters.', true)
    return
  }
  const url = URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' }))
  let worker
  try {
    worker = new Worker(url)
  } catch {
    URL.revokeObjectURL(url)
    showResult('This browser could not start a compilation worker.', true)
    return
  }
  button.disabled = true
  status.textContent = 'Compiling locally…'
  const fail = reason => {
    if (worker !== current?.worker) return
    stop()
    showResult(reason, true)
  }
  current = {
    worker,
    url,
    timer: setTimeout(
      () => fail('Stopped after three seconds. Check loop bounds or recursion.'),
      3000,
    ),
  }
  worker.onerror = event => fail(event.message || 'The isolated worker stopped.')
  worker.onmessage = ({ data }) => {
    if (worker !== current?.worker) return
    if (data.error) return fail(data.error)
    stop()
    const time = data.ms > 0 ? number(data.ms * 1000) + ' µs per build' : 'Below timer resolution'
    download.href = URL.createObjectURL(new Blob([data.bytes], { type: 'application/wasm' }))
    download.hidden = false
    showResult(
      'main(' +
        argument.value +
        ') → ' +
        String(data.result ?? 'void') +
        '\n' +
        data.bytes.length +
        ' bytes · ' +
        time,
    )
  }
  worker.postMessage({
    compiler: engine,
    source: editor.value,
    argument: argument.valueAsNumber,
    metadata: byId('metadata').checked,
  })
}
byId('example').addEventListener('change', restore)
byId('restore').addEventListener('click', restore)
byId('metadata').addEventListener('change', changed)
editor.addEventListener('input', changed)
argument.addEventListener('input', changed)
button.addEventListener('click', run)
editor.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    run()
  }
})
restore()
