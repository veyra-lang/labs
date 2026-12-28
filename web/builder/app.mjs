import { annotate } from '../lab/annotate.mjs'
import { zipSync, strToU8 } from 'fflate'
import { Graph } from '../../packages/build/lib/graph.mjs'
import graphBytes from '../../packages/build/graph.wasm'
import { createFrontend } from '../../packages/typescript/engine.mjs'
import typescriptBytes from '../../packages/typescript/compiler.wasm'
import { renderTimings } from './timings.mjs'

const $ = id => document.getElementById(id)
// The starter includes a complete HTML document. Keep it opaque while the
// site injects its own scripts into the outer page.
const project = JSON.parse(
  new TextDecoder().decode(Uint8Array.from(atob(__PROJECT__), c => c.charCodeAt(0))),
)
const saved = { ...project }
const drafts = { ...project }
const paths = ['', 'index.html', 'main.ts', 'score.vey', 'settings.ts', 'style.css', 'mark.svg']
const planner = new Graph(graphBytes)
planner.replace(1, [2], true)
planner.replace(2, [3, 4, 5, 6])
for (const id of [3, 4, 5, 6]) planner.replace(id, [])
planner.accept(2, 3)
planner.accept(2)
planner.accept(5)
const compiler = Uint8Array.from(atob(__COMPILER__), c => c.charCodeAt(0))
const typescript = createFrontend(typescriptBytes)
const editor = $('editor')
const paintEditor = annotate(editor, () => file === 'score.vey')
const tabs = [...document.querySelectorAll('[data-file]')]
const status = $('message')
const view = $('preview').attachShadow({ mode: 'open' })
view.innerHTML = `<style></style><section class="sheet"><div class="preview-main">
  <p class="label"><img alt="" width="24" height="24"> Scorekeeper</p>
  <h2 id="title"></h2>
  <p class="points"><output aria-live="polite" id="score">0</output> points</p>
  <button type="button" id="add">Add points</button>
  <p class="taps"></p>
</div></section>`
const look = selector => view.querySelector(selector)
const add = look('#add')
look('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(project['mark.svg'])
let file = paths[3]
let state = { title: 'Practice round', units: 1, score: 0, saved: undefined, taps: 0 }
let lock = false
let model

function channel(source, module = false) {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  let worker
  try {
    worker = new Worker(url, { type: module ? 'module' : 'classic' })
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
  function stop() {
    worker.terminate()
    URL.revokeObjectURL(url)
  }
  function receive(message, send = true) {
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => {
        stop()
        fail(Error('The editor stopped this operation after 2 seconds. Check loops and recursion.'))
      }, 2000)
      worker.onmessage = ({ data }) => {
        clearTimeout(timer)
        if (data.error) fail(Error(data.error))
        else ok(data)
      }
      worker.onerror = event => {
        event.preventDefault()
        clearTimeout(timer)
        fail(Error(event.message || 'The program could not start.'))
      }
      if (send) worker.postMessage(message)
    })
  }
  return { receive, stop }
}

async function runProgram(input) {
  try {
    if (!model) {
      model = channel(__PROGRAM__)
      if (input.source !== undefined) return await model.receive({ ...input, compiler })
      await model.receive({ compiler, source: saved['score.vey'], saved: state.saved })
    }
    return await model.receive(input)
  } catch (error) {
    model?.stop()
    model = undefined
    throw error
  }
}

// Only the sample's two exported settings cross the worker boundary. No
// editor input is injected into document markup or evaluated in the page.
async function settings(source) {
  const result = typescript.check(source, 'settings.ts')
  if (!result.ok) {
    const d = result.diagnostic
    throw Error('settings.ts:' + d.line + ':' + d.column + '  ' + d.reason)
  }
  const task = channel(result.code + '\npostMessage({ title, units })', true)
  try {
    const { title, units } = await task.receive(null, false)
    if (
      typeof title !== 'string' ||
      title.length > 80 ||
      !Number.isInteger(units) ||
      Math.abs(units) > 1000
    )
      throw Error('Export a short title and an integer units value from -1000 to 1000.')
    return { title, units }
  } finally {
    task.stop()
  }
}

function style(text) {
  if (/url\s*\(|@import|:host/i.test(text))
    throw Error('Use ordinary local style rules in the preview.')
  const css = new CSSStyleSheet()
  css.replaceSync(text)
  if (!css.cssRules.length) throw Error('Add a complete CSS rule before applying.')
  const rules = []
  for (const item of css.cssRules) {
    if (!(item instanceof CSSStyleRule)) throw Error('The preview accepts simple style rules.')
    const selector = item.selectorText
      .replaceAll(':root', '.sheet')
      .replace(/\bbody\b/g, '.sheet')
      .replace(/\bh1\b/g, 'h2')
      .replace(/\bmain\b/g, '.preview-main')
    if (/:host|url\s*\(/i.test(selector + item.style.cssText))
      throw Error('External styles are unavailable in this preview.')
    rules.push(selector + '{' + item.style.cssText + '}')
  }
  look('style').textContent =
    rules.join('\n') +
    `
    .sheet {min-height:0;display:block;font-family:Manrope,system-ui,sans-serif}
    .preview-main {width:auto;padding:21px 30px}
    .label {margin:0 0 15px}
    h2 {font-size:clamp(28px,2.4vw,36px);line-height:1.15;overflow-wrap:anywhere;margin:0}
    .points {margin:10px 0 15px}
    output {font-size:clamp(44px,5.5vw,82px);overflow-wrap:anywhere}
    button:disabled {opacity:.65;pointer-events:none}
    .taps {display:inline-block;margin:8px 0 8px 16px;font-size:14px}
    @media (max-width:520px){.preview-main{padding:18px}.taps{margin-left:10px}}
  `
}

function lesson() {
  const pending = tabs.find(t => drafts[t.dataset.file] !== saved[t.dataset.file])
  if (pending)
    return (
      'The app still uses the saved files. Review and apply the edit in ' +
      pending.dataset.file +
      ' to try it here.'
    )
  const source = saved['score.vey']
  const first = project['score.vey']
  if (state.units === 1 && source === first) {
    if (state.taps === 0 && state.score === 0)
      return 'Select Add points twice, then change the multiplier in score.vey.'
    if (state.taps === 1 && state.score === 3) return 'Select Add points once more to reach 6.'
    if (state.taps === 2 && state.score === 6)
      return 'Replace 3 with 7 in score.vey. Choose Apply change. The score should stay at 6.'
  }
  if (state.units === 1 && source === first.replace('* 3', '* 7')) {
    if (state.taps === 2 && state.score === 6)
      return 'Your 6 points stayed. Select Add points once to reach 13.'
    if (state.taps === 3 && state.score === 13)
      return 'The new rule added 7 to your previous 6 points. Try changing units in settings.ts.'
  }
  return (
    'Each click calls add with ' +
    state.units +
    (state.units === 1 ? ' unit' : ' units') +
    '. Edit settings.ts to change the input or score.vey to change the rule.'
  )
}
function paint() {
  $('lesson').textContent = lesson()
  look('#title').textContent = state.title
  look('#score').textContent = String(state.score)
  look('.taps').textContent = state.taps + (state.taps === 1 ? ' click' : ' clicks')
}
function message(text, error = false) {
  status.textContent = text
  status.classList.toggle('bd-error', error)
}
function updateTabs() {
  $('lesson').textContent = lesson()
  for (const tab of tabs) {
    tab.setAttribute('aria-pressed', String(file === tab.dataset.file))
    tab.classList.toggle('bd-dirty', saved[tab.dataset.file] !== drafts[tab.dataset.file])
  }
}
function select(name) {
  file = name
  editor.value = drafts[file]
  editor.setAttribute('aria-label', 'Edit ' + file)
  editor.dataset.language = file.split('.').at(-1)
  editor.wrap = file === 'score.vey' ? 'off' : 'soft'
  editor.scrollTop = 0
  editor.scrollLeft = 0
  paintEditor()
  updateTabs()
}
function explain(plan) {
  for (const node of document.querySelectorAll('[data-id]')) {
    const id = Number(node.dataset.id)
    node.classList.toggle('bd-rebuilt', plan.reload || plan.affected.includes(id))
    node.classList.toggle(
      'bd-handled',
      !plan.reload && plan.boundaries.some(b => b.owner === id && b.owner !== b.child),
    )
  }
  if (plan.reload)
    $('plan').textContent =
      'The app restarted with fresh state. Your saved source files stayed in place.'
  else {
    const files = plan.order.map(id => paths[id]).join(' → ')
    const owner = plan.boundaries.find(b => b.owner !== b.child)
    $('plan').textContent = owner
      ? files + ' changed. ' + paths[owner.owner] + ' accepted the replacement.'
      : files + ' updated. The rest of the app stayed in place.'
  }
}

async function operation(work) {
  if (lock) return
  lock = true
  const controls = [...tabs, add, $('apply'), $('reset-file'), $('restart'), $('download')]
  for (const control of controls) control.disabled = true
  editor.readOnly = true
  try {
    await work()
  } catch (error) {
    message(error.message || String(error), true)
  } finally {
    editor.readOnly = false
    for (const control of controls) control.disabled = false
    lock = false
  }
}

async function apply(id) {
  const source = drafts[paths[id]]
  if (source.length > 20000) throw Error('Keep each preview file under 20,000 characters.')
  const plan = planner.plan([id])
  if (plan.reload) {
    const next = await runProgram({ source: saved['score.vey'] })
    state = { ...state, ...next, taps: 0 }
    message('Restarted the scorekeeper.')
  } else {
    for (const target of plan.order) {
      if (target === 3) state = { ...state, ...(await runProgram({ source, saved: state.saved })) }
      else if (target === 4) state = { ...state, ...(await settings(source)) }
      else if (target === 5) style(source)
      else if (target === 2) paint()
    }
    saved[paths[id]] = source
    message(paths[id] + ' saved. Your points and clicks are still here.')
  }
  updateTabs()
  explain(plan)
  paint()
}

for (const tab of tabs)
  tab.onclick = () => {
    if (file === tab.dataset.file) return
    select(tab.dataset.file)
    message(
      saved[file] === drafts[file]
        ? 'Showing the saved version of ' + file + '.'
        : 'Apply the edit to update the running app.',
    )
  }
editor.oninput = () => {
  drafts[file] = editor.value
  updateTabs()
  message(
    drafts[file] === saved[file]
      ? 'No unsaved changes in this file.'
      : 'Apply the edit to update the running app.',
  )
}
editor.onkeydown = event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault()
    operation(() => apply(paths.indexOf(file)))
  }
}
$('apply').onclick = () => operation(() => apply(paths.indexOf(file)))
$('restart').onclick = () => operation(() => apply(1))
$('reset-file').onclick = () =>
  operation(async () => {
    drafts[file] = project[file]
    select(file)
    await apply(paths.indexOf(file))
  })
add.onclick = () =>
  operation(async () => {
    const next = await runProgram({ units: state.units })
    state = { ...state, ...next, taps: state.taps + 1 }
    paint()
  })
$('download').onclick = () => {
  const files = Object.fromEntries(
    Object.entries(saved).map(([name, value]) => ['scorekeeper/' + name, strToU8(value)]),
  )
  const bytes = zipSync(files)
  const link = document.createElement('a')
  link.download = 'scorekeeper.zip'
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  message('Prepared the project with your last successful edits.')
}
select(file)
renderTimings(__BUILDS__)
operation(async () => {
  style(saved['style.css'])
  const [values, rules] = await Promise.all([
    runProgram({ source: saved['score.vey'] }),
    settings(saved['settings.ts']),
  ])
  state = { ...state, ...values, ...rules }
  paint()
  message('Ready. Edits stay in this tab until you download the project.')
})
