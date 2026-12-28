import { download } from './paint.mjs'

// A recording contains commands and observations only. Validate the shape
// before running a bounded replay, then compare against its fresh readings.
export function check(condition) {
  if (!condition) throw TypeError('Invalid recording.')
}
export function integer(value, min, max) {
  check(Number.isSafeInteger(value) && value >= min && value <= max)
  return value
}
export function scalar(value, min, max) {
  check(Number.isFinite(value) && value >= min && value <= max && Math.fround(value) === value)
  return value
}
export function entries(value, limit) {
  check(Array.isArray(value) && value.length <= limit)
  return value
}
export function object(input, keys) {
  check(
    input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      Object.keys(input).length === keys.length,
  )
  for (const key of keys) check(Object.hasOwn(input, key))
  return input
}
export function parse(text, format, keys, limit) {
  check(typeof text === 'string' && text.length <= limit)
  const data = object(JSON.parse(text), ['format', ...keys])
  check(data.format === format)
  return data
}
export function agrees(input, reference) {
  // Only recurse to the shape's trusted depth. A deeply nested JSON value
  // where a number was expected stops at the first mismatch.
  if (Array.isArray(reference)) {
    check(Array.isArray(input) && input.length === reference.length)
    for (let i = 0; i < reference.length; i++) agrees(input[i], reference[i])
  } else if (reference && typeof reference === 'object') {
    const keys = Object.keys(reference)
    object(input, keys)
    for (const key of keys) agrees(input[key], reference[key])
  } else check(input === reference)
}
export const real = value => (/[.eE]/.test(String(value)) ? String(value) : value + '.0')

// Chunk the generated input so a long drawing has the same shallow call
// depth as a single switch. The game supplies validated literals only.
export function regression(source, { name, title, commands, output, assertions }) {
  const blocks = [
    '// Run the embedded tests with veyra test this-file.vey --both --budget 500000000',
    source.trimEnd(),
  ]
  const main = ['pub fn ' + name + '() -> int {']
  for (let i = 0; i < commands.length; i += 160) {
    const part = name + 'Part' + i / 160
    const group = commands.slice(i, i + 160).map(command => '    ' + command)
    blocks.push(['fn ' + part + '() {', ...group, '}'].join('\n'))
    main.push('    ' + part + '()')
  }
  main.push('    return ' + output, '}')
  blocks.push(main.join('\n'))
  blocks.push(
    [
      'test "' + title + '" {',
      '    ' + name + '()',
      ...assertions.map(test => '    assert ' + test),
      '}',
    ].join('\n'),
  )
  return blocks.join('\n\n') + '\n'
}

// The modal owns the file picker. Invalidate pending reads on close or a
// new open. Reopening clears an earlier error and keeps the original game.
export function recording(
  app,
  { id, title, body, prefix, limit, capture, load, proof, onOpen, onClose },
) {
  const { tr } = app
  const dialog = document.createElement('dialog')
  dialog.className = 'recordingSheet'
  dialog.id = id
  dialog.setAttribute('aria-labelledby', id + 'Title')
  app.markup(
    dialog,
    tr => `
    <div class="recordHeading"><h2 id="${id}Title">${title(tr)}</h2><button data-close>${tr('Закрыть', 'Close')}</button></div>
    ${body(tr)}
    <p data-problem role="alert" hidden></p>
    <p data-match role="status" hidden></p>
    <div class="recordActions">
      <button data-save>${tr('Сохранить', 'Save')} JSON</button>
      <button data-open>${tr('Открыть', 'Open')} JSON</button>
      <button data-proof>${tr('Код с тестом', 'Source + test')} .vey</button>
    </div>
    <input type="file" accept=".json,application/json" hidden>`,
  )
  document.body.append(dialog)
  const find = s => dialog.querySelector(s)
  const input = find('input[type=file]'),
    read = find('[data-open]'),
    match = find('[data-match]'),
    notice = find('[data-problem]')
  let request = 0
  function problem(message) {
    notice.hidden = !message
    notice.textContent = message || ''
    if (message) notice.scrollIntoView({ block: 'nearest' })
  }
  function show() {
    if (dialog.open) return
    request++
    read.disabled = false
    match.hidden = true
    problem()
    app.keys.clear()
    onOpen()
    dialog.showModal()
    dialog.scrollTop = 0
  }
  dialog.addEventListener('keydown', event => event.stopPropagation())
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    request++
    app.keys.clear()
    onClose?.()
  })
  find('[data-close]').onclick = () => dialog.close()
  read.onclick = () => input.click()
  input.onchange = async () => {
    const file = input.files[0]
    input.value = ''
    if (!file || !dialog.open) return
    const token = ++request
    match.hidden = true
    problem()
    if (file.size > limit) {
      problem(
        tr('Слишком большой файл. Максимум ', 'This file is too large. Limit ') +
          limit / 1024 +
          tr(' КиБ.', ' KiB.'),
      )
      return
    }
    read.disabled = true
    try {
      const text = await file.text()
      if (token !== request || !dialog.open) return
      load(text)
      onOpen()
      match.textContent = tr(
        'Запись проверена. Можно вернуться в игру.',
        'Recording verified. Close this panel to return to the game.',
      )
      match.hidden = false
      match.scrollIntoView({ block: 'nearest' })
    } catch {
      if (token === request)
        problem(
          tr(
            'Запись не прошла проверку. Текущая игра сохранена.',
            'This recording failed validation. Your current game is unchanged.',
          ),
        )
    } finally {
      if (token === request) read.disabled = false
    }
  }
  function save(program) {
    try {
      problem()
      const current = capture()
      const text = program ? proof(current) : JSON.stringify(current) + '\n'
      if (!program) check(text.length <= limit)
      download(
        text,
        prefix + (program ? '.vey' : '.json'),
        program ? 'text/plain' : 'application/json',
      )
    } catch {
      problem(
        tr(
          'Запись слишком длинная для выгрузки. Начни новую попытку.',
          'This recording is too long to export. Start a new attempt.',
        ),
      )
    }
  }
  find('[data-save]').onclick = () => save(false)
  find('[data-proof]').onclick = () => save(true)
  return { dialog, show, find }
}
