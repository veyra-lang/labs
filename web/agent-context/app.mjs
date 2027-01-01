// UI only. Scope, revision, splicing, checks and replay run inside the worker.
import { showExam } from './exam.mjs'
const programs = __PROGRAMS__
const study = __REPORT__
const engine = URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' }))
const $ = id => document.getElementById(id)
const text = (id, value) => {
  $(id).textContent = value
}
const count = n => n.toLocaleString('en-US')
const bytes = s => new TextEncoder().encode(s).length
const fields = ['find', 'replacement', 'tests']
const replies = new Map()
let item,
  context,
  current,
  verified,
  work,
  retryAction,
  modalRetry,
  uploadID = 0,
  mode = 'sample'
function on(id, fn) {
  $(id).addEventListener('click', fn)
}
function typed() {
  return Object.fromEntries(fields.map(id => [id, $(id).value]))
}
function sourceOf(program, main = program.source) {
  return [...program.dependencies.map(dep => dep.source), main].join('\n;\n')
}
function common(program) {
  return {
    file: program.file,
    goal: program.goal,
    target: program.target,
    dependencies: program.dependencies,
    ...program.limits,
  }
}
function save(name, body, type = 'text/plain') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' }))
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
function stop() {
  const previous = work
  work = null
  if (previous) previous.finish(null)
}
function busy(value) {
  $('stop').hidden = !value || $('input').open
  for (const id of ['check', 'unchanged', 'copy', 'module', 'full'])
    $(id).disabled = value || !context
  for (const id of ['find-functions', 'use', 'allow']) $(id).disabled = value
}
function run(name, program, request, observe = false) {
  stop()
  busy(true)
  return new Promise(resolve => {
    let worker, timer
    const owner = (work = {
      finish: result => {
        if (work === owner) work = null
        clearTimeout(timer)
        worker?.terminate()
        busy(false)
        resolve(result)
      },
    })
    const fail = message => owner.finish({ ok: false, diagnostic: { message } })
    try {
      worker = new Worker(engine)
      timer = setTimeout(() => fail('The check took over eight seconds. Try fewer tests.'), 8000)
      worker.onerror = event => {
        event.preventDefault()
        fail('The local compiler stopped. Check file size and WebAssembly support.')
      }
      worker.onmessage = event => owner.finish(event.data)
      worker.postMessage({ name, source: program.source, request, observe })
    } catch {
      fail('This browser could not start a local worker.')
    }
  })
}
function note(result) {
  const d = result.diagnostic ?? {}
  const origin = [d.file, d.line, d.column].filter(Boolean).join(':')
  return [origin, d.code, d.message, d.hint].filter(Boolean).join(' · ')
}
function clear() {
  verified = null
  for (const id of ['save', 'show', 'retry']) $(id).hidden = true
  for (const id of ['verdict', 'outcome', 'observed']) text(id, '')
  $('result').hidden = true
}
function status(title, message, kind = 'waiting') {
  clear()
  text('verdict', title)
  text('outcome', message)
  $('result').hidden = false
  $('result').dataset.kind = kind
}
function nextLimit(answer, options) {
  const code = answer.diagnostic?.code
  if (code === 'V8013' && options.maxBytes !== 64 << 20)
    return ['Allow 64 MiB', { maxBytes: 64 << 20 }]
  if (code === 'V3004' && options.budget !== 10000000)
    return ['Allow 10 million steps', { budget: 10000000 }]
  return null
}
function retry(answer, program, continueWith, modal = false) {
  const choice = nextLimit(answer, program.limits ?? {})
  const action = $(modal ? 'allow' : 'retry')
  action.hidden = !choice
  if (!choice) return
  action.textContent = choice[0]
  const invoke = () => {
    program.limits = { ...program.limits, ...choice[1] }
    action.hidden = true
    continueWith()
  }
  if (modal) modalRetry = invoke
  else retryAction = invoke
}
function caption() {
  text('caption', $('find').value ? 'Replace with' : 'New function body')
  $('replacement').placeholder = $('find').value
    ? 'Leave empty to remove this span'
    : '{ … }  or  = expression'
}
function grow() {
  for (const id of fields) {
    const area = $(id)
    area.style.height = 'auto'
    if (area.scrollHeight > area.clientHeight)
      area.style.height = Math.min(250, area.scrollHeight + 3) + 'px'
  }
}
function fill(values) {
  for (const id of fields) {
    const node = $(id)
    node.value = values[id] ?? ''
    node.rows = Math.min(
      id === 'find' ? 3 : 7,
      Math.max(id === 'tests' ? 3 : 1, node.value.split('\n').length),
    )
  }
  caption()
  grow()
}
function counter(full, short, unit) {
  text('unit', unit)
  text('all', count(full))
  text('short', count(short))
  $('amount').style.width = (100 * short) / Math.max(full, short, 1) + '%'
}
function preview(large = false) {
  const lines = context.prompt.split('\n')
  $('full').setAttribute('aria-pressed', String(large))
  text('full', large ? 'Back to request' : 'Full source')
  const n = context.declarations
  text('task', large ? item.file + ' · ' + count(context.total) + ' declarations' : lines[0])
  text(
    'reason',
    large
      ? 'Original program'
      : count(n) +
          ' of ' +
          count(context.total) +
          ' declarations · ' +
          (context.kind === 'tested'
            ? 'test passed'
            : context.kind === 'compiled'
              ? 'compiled'
              : 'excerpt'),
  )
  const excerpt = $('excerpt')
  excerpt.replaceChildren()
  const instruction = document.createElement('span')
  instruction.className = 'instruction'
  if (!large) {
    instruction.textContent = lines.slice(1, 3).join('\n') + '\n\n'
    excerpt.append(instruction)
  }
  const detail = large ? sourceOf(item) : lines.slice(3).join('\n')
  const found = detail.indexOf(item.target + '(')
  if (found >= 0) {
    const mark = document.createElement('mark')
    mark.textContent = item.target
    excerpt.append(detail.slice(0, found), mark, detail.slice(found + item.target.length))
  } else excerpt.append(detail)
  excerpt.scrollTop = 0
  excerpt.classList.remove('expanded')
  text('expand', 'Expand request')
  $('expand').hidden = large || excerpt.scrollHeight <= excerpt.clientHeight
}
on('expand', () => {
  const full = $('excerpt').classList.toggle('expanded')
  text('expand', full ? 'Collapse request' : 'Expand request')
})
window.addEventListener('resize', () => {
  grow()
  const node = $('excerpt')
  if (!$('full').matches('[aria-pressed=true]') && !node.classList.contains('expanded'))
    $('expand').hidden = node.scrollHeight <= node.clientHeight
})
function showContext(answer) {
  context = answer
  preview()
  busy(false)
  if (item.counts) counter(item.counts.full, item.counts.focused, 'Measured prompt tokens')
  else
    counter(
      bytes('' + context.prompt.split('\n', 2).join('\n') + '\n' + sourceOf(item)),
      bytes(context.prompt),
      'Prompt bytes · UTF-8',
    )
  $('extra').hidden = !(item.id === 'prediction' && mode === 'side')
  $('restore').hidden = item.id === 'own'
  text(
    'explain',
    mode === 'side'
      ? 'This reply also moves x by 0.125. Check it, then protect the position.'
      : item.id === 'own'
        ? 'Find an exact span or leave Find empty to replace the entire body.'
        : 'This is a hand-written sample. Edit it or check it as printed.',
  )
  text('clip', '')
  clear()
  grow()
}
function remember() {
  if (item && context) replies.set(item.id, { ...typed(), mode })
}
async function load(id, side = false) {
  remember()
  stop()
  item = programs[id]
  $('program').value = id
  context = null
  if (item.counts) counter(item.counts.full, item.counts.focused, 'Measured prompt tokens')
  $('expand').hidden = true
  text('task', item.goal)
  text('reason', 'Preparing request…')
  text('excerpt', '')
  text('clip', '')
  clear()
  const draft = replies.get(id)
  mode = side ? 'side' : (draft?.mode ?? 'sample')
  const values = side
    ? { ...item, replacement: item.replacement.slice(0, -1) + '    x += .125\n}' }
    : (draft ?? item)
  fill(values)
  $('extra').hidden = true
  const go = async () => {
    const answer = await run('focus', item, common(item))
    if (!answer) return
    if (answer.ok) showContext(answer)
    else {
      text('reason', 'Could not prepare this request')
      status('Needs attention', note(answer), 'failed')
      retry(answer, item, go)
    }
  }
  await go()
}
function targetSource() {
  return item.source
    .split(/\r\n?|\n/)
    .slice(context.line - 1, context.endLine)
    .join('\n')
}
async function check(old = false) {
  if (!context || work) return
  const draft = typed()
  const span = draft.find || undefined
  const options = {
    ...common(item),
    revision: context.revision,
    find: span,
    replacement: old ? (span ?? targetSource()) : draft.replacement,
    tests: draft.tests.trim() ? draft.tests : undefined,
  }
  status(old ? 'Testing the old code…' : 'Checking both builds…', '')
  const observe = item.id === 'prediction'
  const answer = await run('verify', item, options, observe)
  if (!answer) return
  if (!answer.ok) {
    status(answer.test ? 'Failed · ' + answer.test : 'Check stopped', note(answer), 'failed')
    if (old && answer.phase === 'candidate tests')
      text('observed', 'The new test catches the old behaviour. Now check the change.')
    retry(answer, item, () => check(old))
  } else {
    const c = answer.checks
    const summary =
      count(c.original) +
      ' original · ' +
      count(c.added) +
      ' new · ' +
      count(c.distinguished) +
      ' failed on the old body'
    status(
      old
        ? 'The old code passes too'
        : !answer.changed
          ? 'No body change'
          : c.original + c.added
            ? 'Checks passed'
            : 'Compiled without tests',
      summary,
      'passed',
    )
    const tips = []
    if (!c.original) tips.push('This file has no original tests.')
    if (!c.added) tips.push('Add a test for the requested behaviour.')
    else if (!c.distinguished) tips.push('No new assertion distinguished these versions.')
    if (c.unresolved)
      tips.push(count(c.unresolved) + ' previous run(s) stopped before an assertion.')
    if (answer.position) {
      const changed = answer.origin.x !== answer.position.x || answer.origin.y !== answer.position.y
      tips.push(
        'Centre probe · x started at 0.5 and finished at ' +
          answer.position.x +
          '. ' +
          (changed ? 'Position changed. Test it explicitly.' : 'Position preserved.'),
      )
      if (changed) {
        text('verdict', 'Tests passed, position changed')
        $('result').dataset.kind = 'warn'
      }
    }
    text('observed', tips.join(' '))
    if (!old) {
      verified = answer.source
      current = draft
      $('save').hidden = false
      $('show').hidden = false
    }
  }
  $('result').focus({ preventScroll: true })
  if ($('result').getBoundingClientRect().bottom > innerHeight)
    $('result').scrollIntoView({ block: 'nearest' })
}

let importedText = null
let importLimits = {},
  ownName = 'local.vey',
  changing = false,
  pendingFile = false
function inactive() {
  stop()
  text('input-status', '')
  $('suggestions').replaceChildren()
  $('allow').hidden = true
}
function edit(fromCurrent) {
  if (work && !context) return
  stop()
  if ($('result').dataset.kind === 'waiting') clear()
  changing = fromCurrent
  const existing = fromCurrent ? item : programs.own
  ownName = existing?.file ?? 'local.vey'
  importLimits = { ...existing?.limits }
  importedText = existing ? sourceOf(existing) : ''
  $('source').value = importedText
  $('target').value = existing?.target ?? ''
  $('goal').value = existing?.goal ?? ''
  text('filename', ownName)
  inactive()
  $('input').showModal()
}
async function inspectInput(search) {
  if (pendingFile) return
  const source = importedText ?? $('source').value
  const goal = $('goal').value.trim()
  const target = $('target').value.trim()
  if (!source.trim()) return text('input-status', 'Open a Veyra file or enter source text first.')
  if (!search && !target) return inspectInput(true)
  if (!search && !goal)
    return text('input-status', 'Describe the change before preparing your request.')
  const program = {
    id: 'own',
    file: ownName,
    source,
    dependencies: [],
    limits: importLimits,
    goal,
    target,
  }
  text('input-status', search ? 'Finding functions…' : 'Checking the source…')
  $('suggestions').replaceChildren()
  $('allow').hidden = true
  const result = await run('focus', program, {
    ...common(program),
    target: search ? undefined : target,
    goal: goal || undefined,
  })
  if (!result) return
  if (result.functions) {
    for (const candidate of result.functions) {
      const b = document.createElement('button')
      b.textContent = candidate.line + '  ' + candidate.signature
      b.onclick = () => {
        $('target').value = candidate.target
        inactive()
        $('target').focus()
      }
      $('suggestions').append(b)
    }
    if (result.ok)
      return text(
        'input-status',
        result.functions.length ? 'Choose one function.' : 'No functions in this program.',
      )
  }
  if (!result.ok) {
    text('input-status', note(result))
    retry(
      result,
      program,
      () => {
        importLimits = program.limits
        inspectInput(search)
      },
      true,
    )
    return
  }
  const previous = item
  remember()
  const draft =
    changing && target === previous.target && source === sourceOf(previous) ? typed() : {}
  item = programs.own = program
  mode = 'own'
  fill(draft)
  replies.set('own', draft)
  if (!$('program').querySelector('[value="own"]'))
    $('program').add(new Option('My program', 'own'))
  $('program').value = 'own'
  $('input').close()
  showContext(result)
  $('work').scrollIntoView({ block: 'start' })
}
on('browse', () => $('upload').click())
$('upload').onchange = async () => {
  const file = $('upload').files[0]
  $('upload').value = ''
  if (!file) return
  inactive()
  const ticket = ++uploadID
  pendingFile = true
  try {
    if (!file.name.endsWith('.vey') || file.size > 1048576) throw Error()
    const src = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    )
    if (ticket !== uploadID) return
    importedText = src
    $('source').value = src
    ownName = file.name
    text('filename', ownName)
    $('goal').value = $('target').value = ''
    importLimits = {}
    text('input-status', 'File ready. Enter a goal, then suggest functions.')
  } catch {
    if (ticket === uploadID) text('input-status', 'Choose a valid UTF-8 .vey file up to 1 MiB.')
  } finally {
    if (ticket === uploadID) pendingFile = false
  }
}
for (const id of ['source', 'goal', 'target'])
  $(id).oninput = () => {
    if (id === 'source') importedText = null
    uploadID++
    pendingFile = false
    inactive()
  }
$('input').onclose = () => {
  uploadID++
  pendingFile = false
  stop()
}
on('open', () => edit(false))
on('adjust', () => edit(true))
on('find-functions', () => inspectInput(true))
on('use', () => inspectInput(false))
on('allow', () => modalRetry?.())
on('cancel', () => $('input').close())
on('close', () => $('changes').close())
on('full', () => preview($('full').getAttribute('aria-pressed') !== 'true'))
$('program').onchange = () => load($('program').value)
for (const name of fields)
  $(name).oninput = () => {
    if (!context) return
    stop()
    clear()
    caption()
    grow()
  }
on('side', () => load('prediction', true))
on('extra', () => {
  stop()
  if (!$('tests').value.includes(study.observation.guard))
    $('tests').value += '\n' + study.observation.guard
  $('tests').rows = 7
  check(false)
})
on('stop', () => {
  stop()
  if (context) status('Check cancelled', 'Your proposed changes are still in the editor.')
  else {
    text('reason', 'Request cancelled.')
    status('Request cancelled', 'Try the example again.')
    retryAction = () => load(item.id)
    text('retry', 'Try again')
    $('retry').hidden = false
  }
})
on('retry', () => retryAction?.())
on('restore', () => {
  if (!context) return
  stop()
  mode = 'sample'
  fill(item)
  showContext(context)
})
on('check', () => check(false))
on('unchanged', () => check(true))
on('save', () => {
  if (!verified) return
  const key =
    item.id === 'own' ? item.file.replace(/\.vey$/, '').replace(/[^a-zA-Z0-9_-]/g, '-') : item.id
  save(key + '-checked.vey', sourceOf(item, verified))
})
on('show', () => {
  if (!verified) return
  text('before', current.find || targetSource())
  text('after', current.replacement || '(deleted)')
  text('appended', current.tests || 'No new tests.')
  $('changes').showModal()
})
on('copy', async () => {
  if (!context) return
  const receipt = context
  let message = 'Request copied. Inspect the text before sharing.'
  try {
    await navigator.clipboard.writeText(receipt.prompt)
  } catch {
    const area = document.createElement('textarea')
    area.readOnly = true
    area.className = 'copy-target'
    area.value = receipt.prompt
    document.body.append(area)
    area.select()
    try {
      if (!document.execCommand('copy')) throw Error()
    } catch {
      message = 'Copy unavailable. Select the goal and excerpt manually.'
    }
    area.remove()
    $('copy').focus()
  }
  if (context === receipt) text('clip', message)
})
on('module', async () => {
  const answer = await run('focus', item, { ...common(item), module: true, maxChars: 65536 })
  if (!answer) return
  if (!answer.ok) return text('clip', note(answer))
  save(item.target + '-excerpt.vey', answer.module + '\n')
  text(
    'clip',
    answer.kind === 'tested'
      ? 'Standalone source saved with its passing test.'
      : 'Standalone source compiled. No original test calls it.',
  )
})
window.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return
  if ($('changes').open) return
  event.preventDefault()
  if ($('input').open && !work) inspectInput(false)
  else if (!$('input').open) check(false)
})
function metrics(tiny = false) {
  const group = tiny ? study.lessons : study.projects
  const { tokens: t, coverage: c, matchedMessages: m } = group
  const delta = t.near - t.focused
  text(
    'summary',
    'Across ' +
      group.count +
      (tiny ? ' short lessons' : ' changes to games, tools and services') +
      ', the focused prompts used ' +
      count(Math.abs(delta)) +
      ' ' +
      (delta < 0 ? 'more' : 'fewer') +
      ' tokens than nearby lines alone. ' +
      group.comparison.near.more +
      ' focused prompts were longer.',
  )
  $('bars').replaceChildren()
  for (const [key, name] of [
    ['full', 'Full source'],
    ['near', 'Nearby lines'],
    ['guided', 'Hand-picked additions'],
    ['focused', 'Compiler focus'],
  ]) {
    const row = document.createElement('div')
    const label = document.createElement('span'),
      value = document.createElement('strong'),
      track = document.createElement('i')
    label.textContent = name
    value.textContent = count(t[key])
    track.style.width = (t[key] / t.full) * 100 + '%'
    row.append(label, value, track)
    $('bars').append(row)
  }
  text(
    'coverage',
    'The focused prompts contained ' +
      c.focused +
      ' of ' +
      c.needed +
      ' hand-selected snippets. Nearby lines contained ' +
      c.near +
      '. Matching this checklist does not establish correctness.',
  )
  text(
    'matched',
    'Adding the same answer and last verdict to each prompt gives ' +
      count(m.full) +
      ' tokens for full, ' +
      count(m.near) +
      ' for nearby, ' +
      count(m.guided) +
      ' for guided and ' +
      count(m.focused) +
      ' for focus. This controlled comparison excludes retries.',
  )
  text(
    'protocol',
    'The actual local MCP calls used ' +
      count(t.exchange) +
      ' tokens across the requests and single-copy results, counting the user goal and ' +
      group.retries +
      ' failed attempts. The optional two-tool catalogue adds ' +
      count(study.catalogs.edit.definitions) +
      ' tokens once, or ' +
      count(study.catalogs.all.definitions) +
      ' for all nine. The wire format carries an extra compatibility copy.',
  )
  $('large').setAttribute('aria-pressed', String(!tiny))
  $('small').setAttribute('aria-pressed', String(tiny))
}
on('large', () => metrics(false))
on('small', () => metrics(true))
on('report', () =>
  save('veyra-prompt-study.json', JSON.stringify(study, null, 2) + '\n', 'application/json'),
)
for (const link of document.querySelectorAll('[data-site]')) {
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.title = 'Opens a new tab'
  if (location.protocol === 'file:') {
    link.href = new URL(link.getAttribute('href'), 'https://veyra-lang.github.io/veyra/context/')
    link.title = 'Opens the online site in a new tab'
  }
}
metrics()
document.fonts.ready.then(grow)
const start = location.hash.slice(1)
load(Object.hasOwn(programs, start) ? start : 'flight')

showExam(__EXAM__, __PAIRED__, save)
