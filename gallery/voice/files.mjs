import { download } from '../paint.mjs'
import { dictionaryLimit, readDictionary, saveDictionary } from './dictionary.mjs'

export function dictionaryDialog(app, { books, beforeOpen, loaded }) {
  const { tr, vm } = app
  const $ = name => app.$('v-' + name)
  const dialog = $('book-dialog')
  let pending = null,
    mode = 1,
    token = 0
  const label = mode => (mode ? tr('Ручка', 'Pen tip') : tr('Губы', 'Lips'))
  function notify(message) {
    $('book-alert').textContent = message
    $('book-alert').hidden = !message
  }
  function forget() {
    token++
    pending?.discard()
    pending = null
    $('book-file').value = ''
    $('book-items').replaceChildren()
    $('book-warning').textContent = ''
    notify('')
  }
  function show() {
    const next = pending?.mode ?? mode
    const names = pending?.names ?? books[next]
    const n = names.filter(Boolean).length
    const list = $('book-items')
    list.replaceChildren()
    for (const entry of names) {
      if (!entry) continue
      const row = document.createElement('li')
      for (const field of entry) {
        const part = document.createElement('bdi')
        part.textContent = field
        row.append(part)
      }
      list.append(row)
    }
    list.hidden = !n
    const previous = books[next].filter(Boolean).length
    $('book-title').textContent = pending
      ? tr('Открыть словарь', 'Open a dictionary')
      : tr('Файл словаря', 'Dictionary file')
    $('book-summary').textContent =
      label(next) +
      tr(' · слов ' + n, ' · ' + n + (n === 1 ? ' word' : ' words')) +
      (pending
        ? tr(
            ' · образцов ' + pending.examples,
            ' · ' + pending.examples + (pending.examples === 1 ? ' example' : ' examples'),
          )
        : '')
    $('book-warning').textContent = pending
      ? previous
        ? tr(
            'Этот файл заменит текущий словарь в этой вкладке. Сейчас в нём слов ',
            'Replacing this dictionary removes its current entries from this tab. Entries to replace ',
          ) +
          previous +
          '.'
        : tr(
            'Заполнится только выбранный словарь. Другой останется без изменений.',
            'The other dictionary will stay unchanged.',
          )
      : n
        ? tr(
            'Сохранится только выбранный словарь. Без файла он исчезнет после перезагрузки.',
            'Only the selected dictionary is saved. Without a file it disappears on reload.',
          )
        : tr(
            'Сначала запишите пример или откройте файл словаря.',
            'Record an example or open a dictionary file.',
          )
    $('book-actions').hidden = !!pending
    $('book-approval').hidden = !pending
    $('save-book').disabled = n === 0
    $('accept-book').textContent = previous
      ? tr('Заменить словарь', 'Replace dictionary')
      : tr('Загрузить слова', 'Load words')
  }
  app.localize(() => {
    if (dialog.open) show()
  })
  $('library').onclick = () => {
    const active = beforeOpen()
    if (active == null) return
    forget()
    mode = active
    show()
    dialog.showModal()
  }
  $('book-close').onclick = () => dialog.close()
  dialog.addEventListener('close', () => {
    if (!dialog.open) forget()
  })
  $('save-book').onclick = () => {
    try {
      const data = saveDictionary(vm, mode, books[mode])
      download(data, mode ? 'silent-pen.json' : 'silent-lips.json', 'application/json')
      dialog.close()
    } catch {
      notify(
        tr(
          'Не удалось подготовить файл. Проверьте примеры.',
          'Could not save this dictionary. Check your examples.',
        ),
      )
    }
  }
  $('open-book').onclick = () => $('book-file').click()
  $('book-file').onchange = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const active = ++token
    notify('')
    try {
      if (file.size > dictionaryLimit) throw RangeError()
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (active !== token || !dialog.open) return
      pending = readDictionary(vm, bytes)
      show()
      $('cancel-book').focus()
    } catch {
      if (active === token && dialog.open)
        notify(
          tr(
            'Не удалось прочитать словарь. Нужен JSON этого инструмента до 160 КиБ. Ваши слова сохранены.',
            'Choose a dictionary JSON from this tool up to 160 KiB. Your current words are unchanged.',
          ),
        )
    }
  }
  $('cancel-book').onclick = () => {
    forget()
    show()
    $('open-book').focus()
  }
  $('accept-book').onclick = () => {
    if (!pending) return
    const { mode: next, names } = pending
    pending.apply()
    books[next] = names
    dialog.close()
    loaded(next)
  }
  return () => {
    if (dialog.open) dialog.close()
    forget()
  }
}
