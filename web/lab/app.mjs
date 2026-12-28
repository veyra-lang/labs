import { plot } from './plot.mjs'
import { typescriptLab } from './ts-client.mjs'
import { runViewer } from '../runs/client.mjs'
import { mountViews, viewsHTML } from '../../src/views.mjs'
import { comparison } from './compare-ui.mjs'
import { pair } from './review.mjs'
import { mountTrace, traceHTML } from '../../src/trace-view.mjs'
import { download } from '../../gallery/paint.mjs'
import { highlight, veyraCode } from './highlight.mjs'
const $ = id => document.getElementById(id)
const samples = __SAMPLES__
const workerSource = __WORKER__
const editor = $('editor'),
  list = $('example'),
  status = $('status')
let task,
  url,
  timeout,
  current = 0,
  pos = 0,
  mode = 'vey',
  runId = 0,
  activeLine = 0
function hideCase() {
  $('replay-jump').hidden = true
  $('replay-case').hidden = true
  $('replay-source').replaceChildren()
  $('append-case').onclick = $('run-case').onclick = $('save-case').onclick = null
}
function showCase(replay) {
  const before = editor.value
  const combined = before.trimEnd() + '\n\n' + replay.source
  $('replay-jump').hidden = false
  $('replay-jump').onclick = () => {
    $('case-label').focus()
    $('case-label').scrollIntoView({ block: 'start' })
  }
  $('replay-case').hidden = false
  $('replay-summary').textContent = replay.summary
  const markup = veyraCode(replay.source)
  $('replay-source').innerHTML = markup
    .split('\n')
    .map((line, i) => '<span data-replay-line="' + (i + 1) + '">' + line + '</span>')
    .join('\n')
  $('replay-position').textContent = 'replay.vey'
  $('append-case').disabled = combined.length > 65536
  $('run-case').disabled = before.length + replay.source.length > 65536
  $('append-case').onclick = () => {
    if (before !== editor.value) return hideCase()
    const pos = combined.length - replay.source.length
    editor.setRangeText(combined, 0, editor.value.length, 'end')
    editor.dispatchEvent(new Event('input'))
    editor.focus()
    editor.setSelectionRange(pos, combined.length)
    editor.scrollTop = editor.scrollHeight
    scroll()
    state('Added the reproduction. Fix the cause and run Test.')
  }
  $('save-case').onclick = () => download(replay.source, 'replay.vey', 'text/plain')
  $('run-case').onclick = () => run('trace', undefined, { text: replay.source, test: replay.title })
}
const pretty = n => n.toLocaleString('en-US', { maximumFractionDigits: 6 })
function redraw() {
  markDraft()
  $('syntax').innerHTML =
    (mode === 'ts' ? highlight(editor.value) : veyraCode(editor.value, { overlay: true })) + '\n'
  $('lines').textContent = editor.value
    .split('\n')
    .map((_, i) => i + 1)
    .join('\n')
  scroll()
}
function scroll() {
  const styles = getComputedStyle(editor)
  const dy = parseFloat(styles.lineHeight)
  const y = parseFloat(styles.paddingTop) + (activeLine - 1) * dy - editor.scrollTop
  $('syntax').style.background = activeLine
    ? 'linear-gradient(to bottom,transparent ' +
      y +
      'px,#ffbb5322 ' +
      y +
      'px,#ffbb5322 ' +
      (y + dy) +
      'px,transparent ' +
      (y + dy) +
      'px)'
    : ''
  $('syntax').scrollTop = editor.scrollTop
  $('syntax').scrollLeft = editor.scrollLeft
  $('lines').scrollTop = editor.scrollTop
}
function jump(line, col) {
  if (!line) return
  activeLine = line
  const lines = editor.value.split('\n')
  const start = lines.slice(0, line - 1).reduce((a, v) => a + v.length + 1, 0)
  editor.setSelectionRange(start, start + (lines[line - 1]?.length || 0))
  const h = parseFloat(getComputedStyle(editor).lineHeight)
  editor.scrollTop = Math.max(0, (line - 1) * h - editor.clientHeight * 0.36)
  $('location').textContent = 'Ln ' + line + ', Col ' + (col || 1)
  scroll()
}
function end() {
  tsUI.stop()
  runId++
  clearTimeout(timeout)
  if (task) {
    task.terminate()
    task = null
  }
  if (url) {
    URL.revokeObjectURL(url)
    url = null
  }
  $('cancel').hidden = true
  $('execute').disabled = false
}
function resetSteps() {
  pos = 0
  activeLine = 0
  scroll()
  $('step').textContent = 'Step'
  $('back').disabled = true
  $('location').textContent = ''
}
function state(text, error = false) {
  chart.hide()
  status.textContent = text
  $('jump-to-result').hidden = ['Ready', 'Edited'].includes(text)
  $('compact-status').textContent = text
  $('jump-to-result').classList.toggle('alert', error)
  status.classList.toggle('error', error)
}
let unmount, caseRow
const dialog = $('recording')
dialog.onclose = () => {
  unmount?.()
  unmount = null
  if (caseRow?.isConnected && !$('replay-case').hidden) {
    caseRow.scrollIntoView({ block: 'center' })
    $('replay-source').closest('pre').focus({ preventScroll: true })
  }
  caseRow = null
}
function render(v) {
  end()
  const details = $('out'),
    metrics = $('metrics')
  details.textContent = ''
  metrics.replaceChildren()
  if (v.error) {
    state('Stopped', true)
    details.textContent = v.error
    if (!v.steps && !v.checks) {
      jump(v.line, v.column)
      return
    }
  }
  if (v.type === 'sweep') {
    state(v.table.points.length + ' calls recorded')
    chart.display(v.table)
    if (matchMedia('(max-width:900px)').matches) $('inspector').scrollIntoView({ block: 'start' })
    return
  }
  if (v.type === 'trace') {
    const { report } = v
    const n = report.frames.length
    state(
      report.ok ? n + ' snapshots · result ' + (report.result ?? 'void') : report.fault.message,
      !report.ok,
    )
    details.textContent =
      'Recorded ' +
      report.events.toLocaleString('en-US') +
      ' events. The highlighted source line follows your selection in the timeline.'
    unmount?.()
    unmount = mountTrace($('timeline'), report, {
      save: traceHTML,
      close: () => dialog.close(),
      onSelect: frame => {
        caseRow?.removeAttribute('aria-current')
        caseRow = null
        const at = frame.where
        if (at?.file === 'replay.vey') {
          caseRow = $('replay-source').querySelector('[data-replay-line="' + at.line + '"]')
          caseRow?.setAttribute('aria-current', 'location')
          $('replay-position').textContent = 'replay.vey · Ln ' + at.line + ', Col ' + at.column
          $('location').textContent = 'replay.vey · Ln ' + at.line
          activeLine = 0
          scroll()
        } else if (at?.file === 'main.vey') {
          $('replay-position').textContent = 'replay.vey'
          jump(at.line, at.column)
        }
      },
    })
    dialog.showModal()
    dialog.scrollTop = 0
    return
  }
  if (v.type === 'format') {
    const changed = v.source !== editor.value
    if (changed) {
      editor.setRangeText(v.source, 0, editor.value.length, 'start')
      editor.scrollTop = editor.scrollLeft = 0
      resetSteps()
      redraw()
    }
    state(changed ? 'Formatted' : 'Already formatted')
    return
  }
  if (v.type === 'save') {
    download(v.bytes, 'main.wasm', 'application/wasm')
    state('Module downloaded')
    return
  }
  if (v.views?.views?.length) showViews(v.views, v.type === 'step')
  else if (v.picture) showPicture(v.picture)
  if (v.type === 'step' && v.paused) {
    pos = v.steps
    $('step').textContent = 'Step ' + (pos + 1)
    $('back').disabled = pos <= 1
    state('Paused before statement ' + v.steps)
  } else if (!v.error) {
    if (v.type === 'test') state(v.checks.length + ' tests passed')
    else if (v.type === 'check') state('Types and module checked')
    else state($('entry').value + '() → ' + (v.result === undefined ? 'void' : String(v.result)))
  }
  if (v.line) jump(v.line, v.column)
  const rows = []
  if (v.locals)
    rows.push('Locals', ...Object.entries(v.locals).map(([k, val]) => '  ' + k + ' = ' + val), '')
  if (v.trace?.length)
    rows.push(
      'Trace',
      ...v.trace.map(r => `  ${r.step}  ${r.fn}:${r.line}  ${r.excerpt.trim()}`),
      '',
    )
  if (v.checks?.length) rows.push(...v.checks.map(v => (v.ok ? '✓ ' : '✗ ') + v.name), '')
  if (v.coverage?.total) {
    rows.push(
      `${v.coverage.covered} / ${v.coverage.total} statements reached`,
      ...v.coverage.missed.map(s => '  missed ' + s.fn + ' at ' + s.line + ':' + s.column),
      '',
    )
  }
  if (v.checks?.at(-1)?.replay) showCase(v.checks.at(-1).replay)
  if (v.checks?.length) rows.push('Snapshot from ' + v.checks.at(-1).name)
  if (v.globals && Object.keys(v.globals).length)
    rows.push(
      'State',
      ...Object.entries(v.globals).map(([k, val]) => '  ' + k + ' = ' + pretty(val)),
      '',
    )
  if (v.decimals?.length)
    rows.push(
      'Exact integers',
      ...v.decimals.map(item => item.name + ' · ' + item.digits + ' digits\n' + item.value + '\n'),
      '',
    )
  if (v.collections?.length)
    rows.push(
      'Collections',
      ...v.collections.map(
        c => `  ${c.kind} ${c.name}   ${c.length}/${c.capacity}   ${JSON.stringify(c.sample)}`,
      ),
      '',
    )
  if (v.arrays?.length)
    rows.push(
      'Buffers · first six values',
      ...v.arrays.map(v => `  ${v.name}[${v.size}]   ${v.values.map(pretty).join(' ')}`),
      '',
    )
  if (v.ops?.length)
    rows.push(
      'Compiler decisions',
      ...v.ops.map(v => `  ${v.fn}   ${v.kind}${v.size ? ' × ' + v.size : ''}`),
      '',
    )
  if (v.functions) rows.push('Exports', v.functions.join(', '))
  if (v.footprint) {
    const summary = [
      ['Compile', v.compile.toFixed(2) + ' ms'],
      ['Execution', v.elapsed.toFixed(3) + ' ms'],
      ['Wasm module', pretty(v.bytes) + ' B'],
      [v.growth ? 'Static array data' : 'Array payload', pretty(v.footprint.payload) + ' B'],
      [v.growth ? 'At startup' : 'Linear memory', pretty(v.footprint.pages * 64) + ' KiB'],
      ...(v.growth
        ? [
            ['After this run', pretty(v.memoryNow / 1024) + ' KiB'],
            ['Page ceiling', pretty(v.growth.maximumPages * 64) + ' KiB'],
          ]
        : []),
    ]
    for (const [k, val] of summary) {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd')
      dt.textContent = k
      dd.textContent = val
      metrics.append(dt, dd)
    }
  }
  details.textContent += '\n' + rows.join('\n')
}
function run(job = 'run', step, replay) {
  end()
  if (!replay) hideCase()
  if (job !== 'step') resetSteps()
  clearViews()
  if (mode === 'ts') return tsUI.start(job === 'ts-run')
  if (editor.value.length > 65536) return state('Limit the source to 65,536 characters.', true)
  const values = $('args').value.trim().split(/[ ,]+/).filter(Boolean)
  const id = ++runId
  state('Compiling…')
  $('execute').disabled = true
  $('cancel').hidden = false
  try {
    url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
    task = new Worker(url)
    task.onmessage = event => {
      if (id === runId) render(event.data)
    }
    task.onerror = () => {
      if (id !== runId) return
      end()
      state('The compiler worker failed. Try a smaller program.', true)
    }
    timeout = setTimeout(() => {
      if (id !== runId) return
      end()
      state('The worker exceeded the five-second limit.', true)
    }, 5000)
    task.postMessage({
      job,
      range: job === 'sweep' ? chart.range() : undefined,
      step,
      language: mode,
      sample: samples[current].id,
      source: editor.value,
      replayText: replay?.text,
      test: replay?.test,
      entry: $('entry').value.trim() || 'main',
      values,
    })
  } catch (e) {
    end()
    state(String(e), true)
  }
}
const chart = plot({ editor, run })
const pictureBox = $('program-picture')
const pictures = runViewer(pictureBox, { onClose: () => $('execute').focus() })
let dropViews, pinnedRun
const viewHost = $('declared-views')
const pinBar = $('run-reference')
function setPin(report) {
  pinnedRun = report ?? undefined
  $('pin-label').textContent = report
    ? 'Pinned ' +
      report.views.length +
      (report.views.length === 1 ? ' chart' : ' charts') +
      '. Run again to compare. Switching examples clears the pin.'
    : ''
  pinBar.hidden = !report || !viewHost.hidden
}
$('unpin').onclick = () => {
  setPin(null)
  $('execute').focus()
}
function clearViews() {
  pictures.clear()
  dropViews?.()
  dropViews = null
  viewHost.hidden = true
  pinBar.hidden = !pinnedRun
}
function showViews(report, stepping, focus) {
  clearViews()
  viewHost.hidden = false
  pinBar.hidden = true
  const baseline = pinnedRun === report ? undefined : pinnedRun
  dropViews = mountViews(viewHost, report, {
    baseline,
    pinned: !!pinnedRun,
    focus,
    onPin(next, selection) {
      setPin(next ? report : null)
      showViews(report, true, selection)
      viewHost.shadowRoot.querySelector('#pin')?.focus({ preventScroll: true })
    },
    onClose() {
      clearViews()
      $('execute').focus()
    },
    async save(snapshot, selection) {
      download(
        await viewsHTML(snapshot, { baseline, focus: selection }),
        baseline ? 'comparison.views.html' : 'program.views.html',
        'text/html',
      )
    },
  })
  if (!stepping) viewHost.scrollIntoView({ block: 'start' })
}
function showPicture(data) {
  pictures.show(data)
  if (pictureBox.hidden) return
  const rect = pictureBox.getBoundingClientRect()
  if (rect.top < 0 || rect.bottom > innerHeight - 8) pictureBox.scrollIntoView({ block: 'start' })
}
const tsUI = typescriptLab({ workerSource, editor, state, jump, showPicture })
const options = { vey: 0, ts: samples.findIndex(s => s.language === 'ts') }
// Keep one editor state per built-in example and one reversible Reset.
// Neither the history entry nor its URL receives source, arguments or output.
const drafts = new Map()
let original, undone, pendingCaret
function changed() {
  return (
    original &&
    (editor.value !== original.source ||
      (mode === 'vey' &&
        ($('entry').value !== original.entry || $('args').value !== original.args)))
  )
}
function markDraft() {
  const edited = changed()
  $('draft-note').hidden = !edited
  const item = list.selectedOptions[0]
  const label = samples[current].name + (edited ? ' · edited' : '')
  if (item && item.label !== label) item.label = label
  $('example-name').textContent = label
  if (edited && undone?.index === current) undone = undefined
  $('undo-reset').hidden = undone?.index !== current
}
function capture() {
  return {
    ...(changed() ? { source: editor.value, entry: $('entry').value, args: $('args').value } : {}),
    start: editor.selectionStart,
    end: editor.selectionEnd,
    direction: editor.selectionDirection,
    top: editor.scrollTop,
    left: editor.scrollLeft,
    engine: $('ts-engine').value,
  }
}
function navigate(index) {
  if (index === current) return
  history.pushState(null, '', '#' + samples[index].id)
  choose(index)
}
function picker() {
  const nodes = new Map()
  list.replaceChildren()
  for (const [i, s] of samples.entries()) {
    if ((s.language || 'vey') !== mode) continue
    const name =
      s.group ||
      (s.id.startsWith('seed-') ? 'Project ideas' : s.tour ? 'Side by side' : 'Language examples')
    if (!nodes.has(name)) {
      const opt = document.createElement('optgroup')
      opt.label = name
      nodes.set(name, opt)
      list.append(opt)
    }
    const item = new Option(s.name, String(i))
    if (drafts.get(i)?.source != null) item.label = s.name + ' · edited'
    nodes.get(name).append(item)
  }
  options[mode] = current
  const label = mode === 'ts' ? 'TypeScript' : 'Veyra'
  $('example-total').textContent = label + ' examples (' + list.options.length + ')'
  $('editor').setAttribute('aria-label', label + ' source code')
  list.value = String(current)
  $('show-vey').setAttribute('aria-pressed', String(mode === 'vey'))
  $('show-ts').setAttribute('aria-pressed', String(mode === 'ts'))
}
function switchTo(next) {
  const pair = samples[current].tour
  const target = pair
    ? samples.findIndex(v => (v.language || 'vey') === next && v.tour === pair)
    : -1
  const i = target >= 0 ? target : options[next]
  navigate(i)
}
$('show-vey').onclick = () => switchTo('vey')
$('show-ts').onclick = () => switchTo('ts')
$('jump-to-result').onclick = () => {
  $('inspector').focus({ preventScroll: true })
  $('inspector').scrollIntoView({ block: 'start' })
}
const comparisonUI = comparison(workerSource, editor)
const agent = pair({
  worker: workerSource,
  editor,
  replace: source => {
    editor.setRangeText(source, 0, editor.value.length, 'start')
    editor.scrollTop = editor.scrollLeft = 0
    resetSteps()
    redraw()
    run('check')
  },
})
function choose(idx, remember = true) {
  cancelAnimationFrame(pendingCaret)
  if (remember && original) drafts.set(current, capture())
  hideCase()
  comparisonUI.close()
  agent.reset()
  if (dialog.open) dialog.close()
  end()
  resetSteps()
  if (current !== Math.max(0, idx)) setPin(null)
  current = Math.max(0, idx)
  clearViews()
  const sample = samples[current]
  mode = sample.language || 'vey'
  picker()
  tsUI.select(mode === 'ts' ? sample : null)
  const draft = drafts.get(current)
  drafts.delete(current)
  original = { source: sample.source, entry: sample.entry || 'main', args: sample.args || '' }
  editor.value = draft?.source ?? original.source
  $('entry').value = draft?.entry ?? original.entry
  $('args').value = draft?.args ?? original.args
  if (mode === 'ts' && draft) {
    $('ts-engine').value = draft.engine
    if (editor.value !== sample.source) $('ts-expect').textContent = ''
  }
  $('summary').textContent = sample.description
  $('execute').textContent = mode === 'ts' ? 'Compile' : 'Run'
  $('outtitle').textContent = mode === 'ts' ? 'Output' : 'Inspector'
  document.querySelectorAll('[data-vey]').forEach(n => (n.hidden = mode !== 'vey'))
  $('metrics').replaceChildren()
  $('out').textContent = ''
  redraw()
  editor.setSelectionRange(draft?.start ?? 0, draft?.end ?? 0, draft?.direction ?? 'none')
  editor.scrollTop = draft?.top ?? 0
  editor.scrollLeft = draft?.left ?? 0
  // Chromium can discard a range set on a blurred textarea at the end of
  // the button click. Keep keyboard focus on the control that changed tabs.
  if (draft?.end)
    pendingCaret = requestAnimationFrame(() => {
      if (document.activeElement !== editor && !editor.selectionEnd)
        editor.setSelectionRange(draft.start, draft.end, draft.direction)
    })
  scroll()
  state(changed() ? 'Edited' : 'Ready')
  if (changed()) return
  if (sample.preview) chart.display(sample.preview, true)
  else if (mode === 'ts') state('Compile to see the JavaScript. Run to see the result.')
}
function fromURL() {
  const [id, ...args] = location.hash.slice(1).split('/')
  choose(samples.findIndex(v => v.id === id))
  // A link may request a trace or a deliberately failing example. Never
  // replace someone's edits or run their draft on a history navigation.
  if (changed()) {
    if (args.length) state('Kept your edits. Reset returns the original example.')
    return
  }
  if (
    id.startsWith('seed-') &&
    samples[current].id === id &&
    ['trace', 'input'].includes(args[0]) &&
    /^-?\d{1,5}$/.test(args[1] ?? '')
  ) {
    const sample = samples[current]
    if (+args[1] >= sample.min && +args[1] <= sample.max) $('args').value = args[1]
  }
  if (args[0] === 'build' && mode === 'vey' && samples[current].id === id) comparisonUI.open()
  if (id === 'properties' && args[0] === 'failure') {
    editor.value = editor.value.replace('clamp(n, 0, 255)', 'clamp(n, 0, 256)')
    original.source = editor.value
    $('summary').textContent =
      'The upper limit in clampByte is one too high. Press Test, follow the smaller input, then change 256 back to 255.'
    redraw()
    run('test')
  }
  // Only numeric inputs can arrive from the landing page. Code stays local.
  const numbers = args[0] === 'trace' ? args.slice(1) : args
  // A glider path carries only integers. Each of at most two flights
  // is six unsigned 30-bit words, one bit per press sample.
  if (id === 'pilot' && samples[current].id === id) {
    const duel = numbers[0] === 'duel'
    const words = duel ? numbers.slice(1) : numbers
    const prefix = duel ? 10 : 4
    if (
      [0, 6, 12].includes(words.length - prefix) &&
      words.every(n => /^(?:0|[1-9]\d{0,9})$/.test(n) && +n <= 1073741823) &&
      +words[0] >= 1 &&
      +words[0] <= 999 &&
      +words[1] >= 1 &&
      +words[1] <= 999 &&
      +words[2] <= 70 &&
      +words[3] === (words.length - prefix) / 6
    ) {
      $('args').value = words.join(' ')
      if (duel) {
        $('entry').value = original.entry = 'duel'
        $('summary').textContent =
          'Replay the race. duel returns your gate count. The first six button words describe your challenge. Any following words are separate practice flights. The network never trains on the race.'
      }
    }
  }
  if (
    id === 'mill' &&
    numbers.length === 3 &&
    numbers.every(a => /^\d{1,2}$/.test(a) && +a <= 24) &&
    +numbers[2] >= 4 &&
    +numbers[2] <= 12
  )
    $('args').value = numbers.join(' ')
  original.args = $('args').value
  if (samples[current].preview && args.length && !$('explore').hidden)
    chart.display(samples[current].preview, true, true)
  if (args[0] === 'trace' && mode === 'vey' && samples[current].id === id) run('trace')
}
list.onchange = () => navigate(+list.value)
$('args').oninput = $('entry').oninput = () => {
  markDraft()
  runId++
  end()
  resetSteps()
  hideCase()
  $('out').textContent = ''
  $('metrics').replaceChildren()
  clearViews()
  state('Inputs changed. Run again or compare inputs.')
}
editor.onscroll = scroll
editor.oninput = () => {
  hideCase()
  agent.reset()
  end()
  resetSteps()
  redraw()
  clearViews()
  if (mode === 'ts') {
    tsUI.reset()
    $('ts-expect').textContent =
      editor.value === samples[current].source
        ? 'Expected after Run · ' + samples[current].expected
        : ''
  }
  state('Edited')
  $('metrics').replaceChildren()
  $('out').textContent = ''
}
editor.onkeydown = e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault()
    run(mode === 'ts' && e.shiftKey ? 'ts-run' : 'run')
  }
}
$('ts-engine').onchange = () => {
  tsUI.reset()
  clearViews()
  resetSteps()
  state('Compiler changed. Compile again.')
}
$('ts-run').onclick = () => run('ts-run')
const ask = $('pair').onclick
$('pair').onclick = () => {
  end()
  ask()
}
$('execute').onclick = () => run()
$('check').onclick = () => run('check')
$('format').onclick = () => run('format')
$('trace').onclick = () => run('trace')
$('step').onclick = () => run('step', pos + 1)
$('back').onclick = () => run('step', Math.max(1, pos - 1))
$('test').onclick = () => run('test')
$('restore').onclick = () => {
  if (changed()) undone = { index: current, draft: capture() }
  history.replaceState(null, '', '#' + samples[current].id)
  choose(current, false)
}
$('undo-reset').onclick = () => {
  if (undone?.index !== current) return
  drafts.set(current, undone.draft)
  undone = undefined
  choose(current, false)
  editor.focus({ preventScroll: true })
}
$('binary').onclick = () => run('save')
$('compare-build').onclick = () => {
  end()
  comparisonUI.open()
}
$('source').onclick = () => download(editor.value, 'main.' + mode, 'text/plain')
$('cancel').onclick = () => {
  runId++
  end()
  state('Cancelled')
}
addEventListener('hashchange', fromURL)
addEventListener('pagehide', end)
fromURL()
