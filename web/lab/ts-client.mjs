import { download } from '../../gallery/paint.mjs'
import { highlight } from './highlight.mjs'

const $ = id => document.getElementById(id)
const asText = n => n.toLocaleString('en-US')
function showPlans(result) {
  const box = $('ts-kernels')
  box.hidden = true
  box.replaceChildren()
  for (const { reason, line } of result.skipped ?? []) {
    const note = document.createElement('p')
    note.textContent = 'Kept JavaScript on line ' + line + '. ' + reason
    box.append(note)
  }
  for (const k of result.kernels ?? []) {
    const panel = document.createElement('details'),
      label = document.createElement('summary')
    label.textContent =
      k.name + ' · ' + asText(k.length) + ' elements · ' + asText(k.bytes) + ' bytes of WebAssembly'
    const explanation = document.createElement('p')
    explanation.textContent =
      'This kernel comes from tsv build. The Run button executes the JavaScript module in QuickJS.'
    const code = document.createElement('pre')
    code.textContent = k.src
    code.tabIndex = 0
    const save = document.createElement('button')
    save.textContent = 'Download kernel (.wasm)'
    save.className = 'text-link'
    save.onclick = () => download(k.module, k.name + '.wasm', 'application/wasm')
    panel.append(label, explanation, code, save)
    box.append(panel)
  }
  box.hidden = !box.childElementCount
}
export function typescriptLab({ workerSource, editor, state, jump, showPicture }) {
  let sample,
    product,
    cancelWorker,
    serial = 0
  const engine = $('ts-engine')
  const source = $('out')
  const summary = $('ts-info')
  const report = $('ts-result')
  function busy(active) {
    $('execute').disabled = $('ts-run').disabled = active
    $('cancel').hidden = !active
    $('ts-columns').disabled = active
  }
  function stop() {
    serial++
    cancelWorker?.()
    cancelWorker = null
    busy(false)
  }
  function reset() {
    stop()
    product = null
    summary.textContent = ''
    source.textContent = ''
    report.hidden = true
    report.textContent = ''
    $('ts-save').disabled = true
    $('ts-head').hidden = true
    showPlans({})
  }
  function select(next) {
    sample = next
    engine.value = 'auto'
    reset()
    $('inspector-link').textContent = next ? 'TypeScript guide' : 'Debug guide'
    $('inspector-link').href = next ? '../guide/typescript.html' : '../guide/debugging.html'
    document.querySelectorAll('[data-ts]').forEach(el => (el.hidden = !next))
    document.querySelector('.lab').classList.toggle('typescript', !!next)
    $('ts-expect').textContent = next ? 'Expected after Run · ' + next.expected : ''
  }
  function request(file, message) {
    return new Promise((resolve, reject) => {
      let worker, timer, location
      const finish = (reason, value) => {
        worker?.terminate()
        if (location) URL.revokeObjectURL(location)
        clearTimeout(timer)
        cancelWorker = null
        if (reason) reject(new Error(reason))
        else resolve(value)
      }
      try {
        if (file === 'fast')
          location = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
        worker = new Worker(location || file)
        worker.onmessage = e => finish(null, e.data)
        worker.onerror = e => {
          e.preventDefault()
          finish('The worker stopped. Check the program size and the connection to this site.')
        }
        timer = setTimeout(() => finish('The worker exceeded the five-second limit.'), 5000)
        cancelWorker = () => finish('Cancelled')
        worker.postMessage(message)
      } catch (error) {
        finish(error.message)
      }
    })
  }
  function showOutput() {
    if (matchMedia('(max-width:900px)').matches) $('inspector').scrollIntoView({ block: 'start' })
  }
  const columns = $('ts-columns')
  const javascript = p => (columns.checked && p.positioned != null ? p.positioned : p.code)
  columns.onchange = () => {
    if (product) present(product)
  }
  function present(p) {
    $('ts-positioned').hidden = p.positioned == null || p.code === p.positioned
    const displayed = javascript(p)
    const official = p.engine === 'typescript'
    const label = official ? 'TypeScript ' + p.version : 'Veyra'
    const reason = p.via ? ' · outside the Veyra subset' : ''
    summary.textContent =
      label +
      reason +
      ' · ' +
      p.elapsed.toFixed(2) +
      ' ms · ' +
      asText(new TextEncoder().encode(displayed).length) +
      ' bytes of JavaScript'
    $('ts-head').hidden = false
    $('ts-save').disabled = false
    source.replaceChildren()
    const code = document.createElement('code')
    if (displayed.length <= 30000) code.innerHTML = highlight(displayed)
    else code.textContent = displayed
    source.append(code)
    source.scrollTop = 0
    showPlans(p)
  }
  async function start(run) {
    stop()
    const token = ++serial
    const input = editor.value
    const choice = engine.value
    if (input.length > 65536) return state('Limit the source to 65,536 characters.', true)
    const reuse = run && product?.input === input && product?.choice === choice
    if (!reuse) {
      summary.textContent = ''
      source.textContent = ''
      product = null
      $('ts-save').disabled = true
      $('ts-head').hidden = true
      showPlans({})
    }
    report.hidden = true
    report.textContent = ''
    busy(true)
    try {
      if (!reuse) {
        state('Compiling TypeScript…')
        let compilation,
          via = false
        if (choice !== 'official') {
          compilation = await request('fast', { source: input, language: 'ts', job: 'compile' })
          if (serial !== token) return
          via = !!compilation.unsupported
        }
        if (choice === 'official' || (via && choice === 'auto')) {
          state('Checking with TypeScript…')
          compilation = await request('ts-check.js', { source: input })
          if (serial !== token) return
        }
        if (compilation.error) {
          state('Compilation failed', true)
          source.textContent = compilation.error
          if (via && choice === 'veyra')
            source.textContent += '\nChoose Auto or TypeScript to check this syntax.'
          jump(compilation.line, compilation.column)
          showOutput()
          return
        }
        product = { ...compilation, input, choice, via }
        present(product)
        state(
          'Compiled · ' +
            (product.engine === 'typescript'
              ? 'TypeScript ' + product.version
              : product.tokens + ' tokens') +
            ' · not run',
        )
      }
      if (!run) {
        showOutput()
        return
      }
      state('Running in QuickJS…')
      const result = await request('ts-run.js', { code: javascript(product), example: sample.tour })
      if (token !== serial) return
      if (result.error) {
        state('Execution stopped', true)
        report.hidden = false
        report.textContent = result.error
        showOutput()
        return
      }
      state('Run complete · ' + result.elapsed.toFixed(2) + ' ms')
      report.hidden = false
      report.textContent =
        result.output || 'No values to display. Export a value or use console.log().'
      if (result.picture) showPicture(result.picture)
      else showOutput()
    } catch (error) {
      if (token !== serial) return
      state(error.message, true)
      showOutput()
    } finally {
      if (token === serial) busy(false)
    }
  }
  $('ts-save').onclick = () => {
    if (product) download(javascript(product), 'module.mjs', 'text/javascript')
  }
  return { stop, select, start, reset }
}
