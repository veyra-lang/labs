import { referencePicker, codeDiagnostic } from '../object-reference.mjs'
import { ruleCheck } from '../rule-check.mjs'
import { liveNotice } from '../live-message.mjs'
import { format } from '@veyra-lang/veyra'
import { gameSources } from '@veyra-lang/engine/play'
import { veyraCode } from '../../lab/highlight.mjs'
import { $, node } from './widgets.mjs'

export const gameWorker = __COMPARE_WORKER__
export function scripts(api) {
  const { doc, tr, notify } = api
  const editor = $('editor'),
    files = $('file'),
    diagnostic = $('diagnostic')
  const references = referencePicker(editor, tr, notify, 'playObject')
  let draft = doc.project.source
  const review = ruleCheck({
    tr,
    read: () => ({ project: doc.project, draft, key: 'source' }),
    workerSource: () => gameWorker,
    pause: api.pause,
    commit,
    notify,
  })
  function report(message, ok = false) {
    diagnostic.textContent = message
    diagnostic.classList.toggle('good', ok)
  }
  function mark(error) {
    $('message').hidden = true
    report(codeDiagnostic(error))
    diagnostic.scrollTop = 0
    if (error.file === 'rules.vey' && error.line > 0) {
      const lines = draft.split('\n')
      const at =
        lines.slice(0, error.line - 1).reduce((n, s) => n + s.length + 1, 0) + error.column - 1
      editor.focus()
      editor.setSelectionRange(at, at + Math.max(error.length ?? 1, 1))
      editor.scrollTop =
        Math.max(0, error.line - 3) * parseFloat(getComputedStyle(editor).lineHeight)
    }
    diagnostic.scrollIntoView({ block: 'nearest' })
  }
  function sync() {
    $('syntax').scrollTop = editor.scrollTop
    $('syntax').scrollLeft = editor.scrollLeft
  }
  function render() {
    references(doc.project.objects)
    $('syntax').innerHTML = veyraCode(editor.value, { overlay: true }) + '\n'
    sync()
    review.sync()
    $('format').disabled = editor.readOnly
    $('discard').disabled = editor.readOnly || draft === doc.project.source
    $('fileNote').textContent = tr(
      editor.readOnly
        ? 'Generated or imported module. Edit the file in the source project.|Файл проекта или сгенерированный модуль. Правь его в исходниках.'
        : 'Apply edits while paused to keep compatible state. F1 explains a word.|На паузе совместимые правки сохраняют состояние. F1 объясняет слово.',
    )
  }
  function load() {
    const file = files.value
    editor.readOnly = file !== 'rules.vey'
    editor.value = editor.readOnly
      ? (gameSources(doc.project).find(m => m.name === file)?.source ?? '')
      : draft
    editor.setAttribute('aria-label', file)
    editor.scrollTop = editor.scrollLeft = 0
    render()
  }
  function rebuild(recovered) {
    review.reset()
    draft = typeof recovered === 'string' ? recovered : doc.project.source
    report('')
    files.replaceChildren()
    const names = ['rules.vey', 'bindings.vey', ...doc.project.modules.map(m => m.name)]
    for (const name of names) files.append(node('option', name))
    load()
  }
  function changed() {
    if (editor.readOnly) return
    $('message').hidden = true
    draft = editor.value
    report('')
    render()
    api.saveDraft()
  }
  files.onchange = load
  editor.oninput = changed
  editor.onscroll = sync
  editor.onkeydown = e => {
    if (editor.readOnly) return
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault()
      editor.setRangeText('    ', editor.selectionStart, editor.selectionEnd, 'end')
      changed()
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat && !e.isComposing) $('apply').click()
    }
  }
  $('format').onclick = () => {
    try {
      editor.value = format(editor.value, { file: 'rules.vey' })
      changed()
    } catch (error) {
      mark(error)
    }
  }
  $('discard').onclick = () => {
    rebuild()
    api.saveDraft()
  }
  function commit() {
    try {
      api.apply(draft)
      notify(
        api.playing ? liveNotice(doc.engine.loop, tr) : tr('Rules applied.|Правила применены.'),
      )
      return true
    } catch (error) {
      mark(error)
    }
  }
  return {
    rebuild,
    render,
    get draft() {
      return draft
    },
    get changed() {
      return draft !== doc.project.source
    },
  }
}
