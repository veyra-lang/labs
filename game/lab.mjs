import { termHelp } from '../web/site/term-help.mjs'
import { veyraCode } from '../web/lab/highlight.mjs'
import { compile, supportsSIMD } from '../src/index.mjs'
import first from '../examples/hello.vey'
import stars from '../examples/stars.vey'
import bits from '../examples/masks.vey'
import fib from '../examples/fibonacci.vey'
import path from '../examples/route.vey'
import wave from '../examples/wave.vey'
import { pilotPanel } from './pilot-panel.mjs'
import { flightCase, flightPreset } from './flight-case.mjs'
import xor from '../examples/xor.vey'
import attention from '../examples/attention.vey'
import classifier from '../examples/classifier.vey'

const $ = q => document.querySelector(q)
export function highlight(s) {
  return veyraCode(s, { overlay: true }) + '\n'
}
export function saveFile(data, name, mime = 'application/wasm') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export function laboratory(sim, notify, deploy) {
  termHelp()
  const src = $('#source'),
    pre = $('#highlight'),
    sel = $('#snippet')
  const result = $('#result'),
    status = $('#benchStatus'),
    measure = $('#measure'),
    run = $('#run')
  const drafts = new Map()
  let tab = 'profile',
    active = '',
    worker = null,
    timeout = null,
    bench = null
  const blobUrl = URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' }))
  const ai = pilotPanel(sim, blobUrl, deploy)
  const codes = sim.sources
  const original = sim.live.bytes.slice()
  const presets = [
    ['current', 'Current model', () => sim.profile],
    ['comet', 'Comet · speed', () => flightPreset(codes.profile, 'comet')],
    ['mint', 'Mint · flight assist', () => flightPreset(codes.profile, 'mint')],
  ]
  const examples = [
    ['hello', 'Sum of squares', first],
    ['xor', 'Learn XOR', xor],
    ['attention', 'Causal attention', attention],
    ['classifier', 'Tensor classifier', classifier],
    ['fib', 'Fibonacci', fib],
    ['particles', 'Particle motion', stars],
    ['masks', 'A million objects', bits],
    ['route', 'Cheapest route', path],
    ['wave', 'Wave energy', wave],
    [
      'wing',
      'Wing relay · midpoint',
      '// Move from x = 24 to x = 40. Try 0.25 instead of 0.5.\n' +
        'pub fn main() -> real {\n    assert append(.0, 24.0, 33.0, .0)\n    assert append(1.0, 40.0, 51.0, .5)\n    assert locate(.5, 0)\n    return wx\n}\n\n' +
        codes.relay,
    ],
    [
      'track',
      'Full race simulation',
      codes.flight +
        '\n\n' +
        codes.profile +
        '\n\n' +
        codes.bridge +
        '\n\npub fn main() -> int {\n    reset()\n    while outcome == 0 { fly(0.0, 0.0, true, true) }\n    return points\n}\n',
    ],
    [
      'swarm',
      'Full swarm simulation',
      'const MOTES = 65_536\n' +
        codes.swarm +
        '\n\npub fn main() -> int {\n    create()\n    repeat 30 { drift(16ms, 1.0, 0.0, 33.0, 0.0, 1.0) }\n    selectLights(true)\n    return lit\n}\n',
    ],
  ]
  const selection = { profile: 'current', examples: 'hello' }
  src.wrap = 'off'
  function sync() {
    pre.scrollTop = src.scrollTop
    pre.scrollLeft = src.scrollLeft
  }
  function refresh() {
    pre.innerHTML = highlight(src.value)
    sync()
  }
  function message(text, kind = '', field = result) {
    field.textContent = text
    field.className = kind
  }
  function stop() {
    if (worker) worker.terminate()
    clearTimeout(timeout)
    worker = null
    measure.disabled = run.disabled = $('#download').disabled = false
  }
  function showSource(reset = false) {
    stop()
    const entry = (tab === 'profile' ? presets : examples).find(a => a[0] === sel.value)
    active = selection[tab] = entry[0]
    if (reset) drafts.delete(active)
    const base =
      reset && active === 'current'
        ? codes.profile
        : typeof entry[2] === 'string'
          ? entry[2]
          : entry[2]()
    src.value = drafts.get(active) ?? base
    if (reset) drafts.set(active, src.value)
    src.scrollTop = src.scrollLeft = 0
    refresh()
    $('#undo').hidden = tab !== 'profile'
    $('#undo').disabled = !sim.live.canUndo
    $('#run span').textContent = tab === 'profile' ? 'Apply' : 'Run'
    message(
      tab === 'profile'
        ? 'Rebuild the flight model without losing position or score.'
        : 'Edit the program and run main(). Shortcut: Ctrl + Enter.',
    )
  }
  function showStudy() {
    const copy = flightCase
    $('#flightStudy').scrollTop = 0
    $('#studyTitle').textContent = copy.trial[0]
    $('#studyTry').textContent = copy.experiment
    $('#studyDesign').textContent = copy.design
    $('#studyAlt').textContent = copy.alternative
    $('#studyLimit').textContent = copy.limit
    const before = $('#originalDistance'),
      after = $('#appliedDistance'),
      note = $('#trialNote')
    before.textContent = after.textContent = '…'
    const metres = n =>
      n.toLocaleString('en-US', {
        maximumFractionDigits: 2,
        minimumFractionDigits: 2,
      }) + '\u00a0m'
    note.textContent = 'Comparing distances…'
    const run = (worker = new Worker(blobUrl))
    const fail = () => {
      if (worker !== run) return
      stop()
      before.textContent = after.textContent = '—'
      note.textContent = 'A flight stopped. Check the applied model in Flight.'
    }
    run.onerror = fail
    run.onmessage = ({ data }) => {
      if (worker !== run) return
      if (data.error) return fail()
      stop()
      before.textContent = metres(data.before)
      after.textContent = metres(data.after)
      const delta = data.after - data.before
      note.textContent =
        Math.abs(delta) < 0.005
          ? 'The distances match to the nearest centimetre.'
          : delta > 0
            ? 'The applied model flew farther by ' + metres(delta)
            : 'The applied model trailed by ' + metres(-delta)
    }
    timeout = setTimeout(fail, 3500)
    run.postMessage({ job: 'trial', original, applied: sim.live.bytes })
  }
  function showTab(next) {
    stop()
    ai.stop()
    tab = next
    for (const btn of document.querySelectorAll('[data-tab]')) {
      const current = btn.dataset.tab === tab
      btn.classList.toggle('active', current)
      btn.setAttribute('aria-pressed', current)
    }
    $('#editorView').hidden = tab !== 'profile' && tab !== 'examples'
    $('#flightStudy').hidden = tab !== 'study'
    $('#aiView').hidden = tab !== 'ai'
    $('#benchView').hidden = tab !== 'bench'
    if (tab === 'study') return showStudy()
    if (tab === 'bench') {
      chart(bench)
      return
    }
    if (tab === 'ai') {
      ai.show()
      return
    }
    sel.replaceChildren()
    for (const [key, title] of tab === 'profile' ? presets : examples)
      sel.add(new Option(title, key))
    sel.value = selection[tab]
    showSource()
  }
  function chart(report) {
    const results = $('#benchResults')
    results.replaceChildren()
    const unit = 'µs'
    const tasks = [
      ['scan', 'Filter 1,048,576 objects'],
      ['move', 'Move 262,144 particles'],
      ['route', 'Route on a 512 × 512 grid'],
    ]
    for (const [id, title] of tasks) {
      const section = document.createElement('div')
      section.className = 'chart'
      const labels = {
        byte: 'bytes',
        packed: 'bits',
        manual: 'manual SIMD',
      }
      const names =
        id === 'scan'
          ? [
              ['Veyra', 'packed'],
              ['Rust', 'byte'],
              ['Rust', 'packed'],
              ['Rust', 'manual'],
              ['C++', 'byte'],
              ['C++', 'packed'],
            ]
          : [['Veyra'], ['Rust'], ['C++']]
      const rows = names.map(([key, layout]) => {
        const info = report?.rows.find(
          r => r.task === id && r.key === key && (!layout || r.layout === layout),
        )
        return { key, title: key + (layout ? ' · ' + labels[layout] : ''), us: info?.median }
      })
      const max = report ? Math.max(...rows.map(r => r.us)) : 1
      section.innerHTML =
        '<h4>' +
        title +
        '</h4>' +
        rows
          .map(r => {
            const width = report ? Math.max(0.5, (r.us / max) * 100) : 0
            return `<div class="chartRow ${r.key === 'Veyra' ? 'top' : ''} ${report ? '' : 'before'}"><span>${r.title}</span><div><b style="width:${width}%"></b></div><em>${report ? r.us.toFixed(2) + ' ' + unit : '—'}</em></div>`
          })
          .join('')
      results.append(section)
    }
    const note = report
      ? 'Median of 13 warmed batches. Input packing and rendering are excluded. All output bytes matched.'
      : 'Keep this tab active and pause other intensive tasks.'
    message(note, report ? 'ok' : '', status)
  }
  function start(job) {
    stop()
    const isBench = job === 'bench',
      field = isBench ? status : result
    const code = src.value
    if (!isBench && code.length > 65536) {
      message('Editor limit: 65,536 characters.', 'fail')
      return
    }
    if (tab === 'profile' && !isBench) {
      try {
        const t = performance.now()
        if (job === 'download') {
          const build = compile(sim.program(code), { simd: supportsSIMD(), maxBytes: 131072 })
          saveFile(build.bytes, 'flight.wasm')
          message('Saved the full flight module.', 'ok')
        } else {
          sim.replace(code)
          drafts.delete('current')
          const ms = (performance.now() - t).toFixed(1),
            size = sim.live.bytes.length
          message(`Applied in ${ms} ms · ${size} bytes. Close the editor to resume.`, 'ok')
          $('#undo').disabled = false
        }
      } catch (e) {
        message(
          e instanceof WebAssembly.RuntimeError
            ? 'Trap or execution budget exceeded. Flight model unchanged.'
            : String(e),
          'fail',
        )
      }
      return
    }
    measure.disabled = run.disabled = $('#download').disabled = true
    message(isBench ? 'Checking results…' : 'Compiling…', '', field)
    worker = new Worker(blobUrl)
    const fail = text => {
      stop()
      message(text, 'fail', field)
    }
    worker.onerror = e => fail(e.message || 'Worker error')
    worker.onmessage = ({ data }) => {
      if (data.progress) {
        message('Batch ' + data.progress + ' / ' + data.total, '', field)
        return
      }
      if (data.error) {
        fail(data.error)
        return
      }
      stop()
      if (isBench) {
        bench = data
        chart(data)
        return
      }
      if (job === 'download') {
        saveFile(data.bytes, active + '.wasm')
        message('Module downloaded.', 'ok')
        return
      }
      message(
        `main() → ${data.result} · ${data.size} bytes\nCompile ${data.compile.toFixed(2)} ms · Run ${data.run.toFixed(2)} ms`,
        'ok',
      )
    }
    timeout = setTimeout(() => fail('Stopped at the time limit.'), isBench ? 45000 : 3500)
    worker.postMessage({ job, source: code })
  }
  for (const btn of document.querySelectorAll('[data-tab]'))
    btn.onclick = () => showTab(btn.dataset.tab)
  sel.onchange = () => showSource()
  $('#restore').onclick = () => showSource(true)
  $('#undo').onclick = () => {
    if (!sim.undo()) return
    drafts.delete('current')
    sel.value = 'current'
    showSource()
    message('Previous version restored. Ship position retained.', 'ok')
  }
  src.oninput = () => {
    drafts.set(active, src.value)
    if (worker) stop()
    refresh()
    message('Edited.')
  }
  src.onscroll = sync
  src.onkeydown = e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      start('run')
    }
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault()
      src.setRangeText('    ', src.selectionStart, src.selectionEnd, 'end')
      src.oninput()
    }
  }
  run.onclick = () => start('run')
  $('#download').onclick = () => start('download')
  measure.onclick = () => start('bench')
  return {
    show: showTab,
    close() {
      stop()
      ai.stop()
    },
    failed() {
      drafts.delete('current')
      selection.profile = 'current'
      notify('The model failed. Restored the previous code and kept your progress.')
    },
  }
}
