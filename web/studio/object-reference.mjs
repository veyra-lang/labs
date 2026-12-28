import { objectRef } from '../../packages/engine/play/references.mjs'

// A read-only field can be copied with the native keyboard or touch menu,
// even where no clipboard API is available (including offline downloads).
export function referenceField(id, tr) {
  const row = document.createElement('label')
  row.className = 'row'
  const caption = document.createElement('span')
  caption.textContent = tr('In code|В коде')
  const field = document.createElement('input')
  field.value = objectRef(id)
  field.id = 'objectRef'
  field.readOnly = true
  field.spellcheck = false
  field.title = tr(
    'Select to copy, or insert by name in Code.|Выдели и скопируй или вставь по имени на вкладке «Код».',
  )
  field.onfocus = field.onclick = () => field.select()
  row.append(caption, field)
  return row
}

// Refer to the object's ID even when two translated labels are identical.
// setRangeText respects the selection left behind when the menu took focus.
export function referencePicker(editor, tr, notify, array) {
  const select = document.createElement('select')
  select.id = 'insertObject'
  editor.closest('.editor').before(select)
  let current, language
  select.onchange = () => {
    const name = select.value
    select.selectedIndex = 0
    if (!name || editor.readOnly) return
    const start = editor.selectionStart
    const end = editor.selectionEnd
    if (editor.value.length + name.length - (end - start) > editor.maxLength) {
      notify(
        tr(
          'The reference does not fit. Shorten rules.vey.|Ссылка не помещается. Сократи rules.vey.',
        ),
        true,
      )
      return
    }
    editor.setRangeText(name, start, end, 'end')
    editor.focus({ preventScroll: true })
    editor.dispatchEvent(new Event('input', { bubbles: true }))
    notify(tr('Example – |Пример – ') + array + '[' + name + '].x')
  }
  return objects => {
    select.hidden = editor.readOnly || !objects?.length
    const label = tr('Insert object reference|Вставить ссылку на объект')
    if (select.hidden || (current === objects && language === label)) return
    current = objects
    language = label
    select.setAttribute('aria-label', label)
    const placeholder = new Option(label, '')
    placeholder.disabled = true
    placeholder.selected = true
    const list = document.createDocumentFragment()
    list.append(placeholder)
    for (const object of objects) {
      const ref = objectRef(object.id)
      list.append(new Option((object.name ?? tr(object.label)) + ' · ' + ref, ref))
    }
    select.replaceChildren(list)
  }
}

export function codeDiagnostic(error) {
  const localized = document.documentElement.lang === 'ru' && error?.ru
  if (error?.file === 'rules.vey' && /^G100[123]$/.test(error.code)) {
    // The editor already selects the exact span. A second copy and a row
    // of carets would wrap differently from the source on a narrow phone.
    return (
      error.file +
      ':' +
      error.line +
      ':' +
      error.column +
      '  ' +
      error.code +
      '\n' +
      (localized || error.message)
    )
  }
  if (localized) return String(error).replace(error.message, () => error.ru)
  return String(error)
}
