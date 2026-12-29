import { download } from '../paint.mjs'
import { dictionaryLimit, readDictionary, saveDictionary } from './dictionary.mjs'

export function dictionaryDialog(app, { books, beforeOpen, loaded }) {
  const { vm } = app
  const $ = name => app.$('v-' + name)
  const dialog = $('book-dialog')
  let pending = null,
    mode = 1,
    token = 0
  const label = mode => (mode ? 'Pen tip' : 'Lips')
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
    $('book-title').textContent = pending ? 'Open a dictionary' : 'Dictionary file'
    $('book-summary').textContent =
      label(next) +
      (' · ' + n + (n === 1 ? ' word' : ' words')) +
      (pending
        ? ' · ' + pending.examples + (pending.examples === 1 ? ' example' : ' examples')
        : '')
    $('book-warning').textContent = pending
      ? previous
        ? 'Replacing this dictionary removes its current entries from this tab. Entries to replace ' +
          previous +
          '.'
        : 'The other dictionary will stay unchanged.'
      : n
        ? 'Only the selected dictionary is saved. Without a file it disappears on reload.'
        : 'Record an example or open a dictionary file.'
    $('book-actions').hidden = !!pending
    $('book-approval').hidden = !pending
    $('save-book').disabled = n === 0
    $('accept-book').textContent = previous ? 'Replace dictionary' : 'Load words'
  }

  if (dialog.open) show()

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
      notify('Could not save this dictionary. Check your examples.')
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
          'Choose a dictionary JSON from this tool up to 160 KiB. Your current words are unchanged.',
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
