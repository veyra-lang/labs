import { useMemo, useState } from 'react'
import { diffLines } from '../../packages/tools/diff.mjs'
import {
  h,
  row,
  metric,
  btn,
  box,
  details,
  note,
  warning,
  json,
  download,
  useRevision,
  upload,
} from './ui.mjs'

const sample = [
  'state stamina = 10\npub fn sprint() {\n    stamina -= 2\n}\n',
  'state stamina = 10\npub fn sprint() {\n    guard stamina >= 3 else { return }\n    stamina -= 3\n}\n',
]
const mixed = ['first\r\nsecond\nthird\rlast', 'first\r\nsecond\r\nthird\rlast\n']
const endings = ['\n', '\r\n', '\r']
const names = ['LF', 'CRLF', 'CR']
const visible = raw => raw.replace(/\r\n?/g, '\n')

export function lineFormat(raw) {
  const marks = new Set(raw.match(/\r\n|\r|\n/g) ?? [])
  if (!marks.size) return 'No terminators'
  if (marks.size > 1) return 'Mixed'
  return names[endings.indexOf([...marks][0])]
}

// HTML textareas expose LF even if the input was CRLF. Map offsets back
// to the original string and replace only the changed span.
function originalOffset(raw, n) {
  let j = 0
  for (let i = 0; i < n && j < raw.length; i++) {
    if (raw[j] === '\r' && raw[j + 1] === '\n') j++
    j++
  }
  return j
}
function splice(raw, a, b, insert) {
  return raw.slice(0, originalOffset(raw, a)) + insert + raw.slice(originalOffset(raw, b))
}
export function editLines(raw, value, ending = '\n') {
  const before = visible(raw),
    after = visible(value)
  let a = 0,
    b = before.length,
    c = after.length
  while (a < b && a < c && before[a] === after[a]) a++
  while (b > a && c > a && before[b - 1] === after[c - 1]) {
    b--
    c--
  }
  return splice(raw, a, b, after.slice(a, c).replaceAll('\n', ending))
}

export function lineReport(before, after) {
  const count = text =>
    (text.match(/\r\n|\r|\n/g) ?? []).length + Number(Boolean(text) && !/[\r\n]$/.test(text))
  if (count(before) + count(after) > 2500) return null
  const operations = diffLines(before, after)
  const restore = omit =>
    operations
      .filter(edit => edit.op !== omit)
      .map(edit => edit.text)
      .join('')
  const original = restore('insert')
  const edited = restore('remove')
  if (original !== before || edited !== after) throw Error('Edit reconstruction failed')
  return {
    operations,
    original,
    edited,
    added: operations.filter(edit => edit.op === 'insert').length,
    removed: operations.filter(edit => edit.op === 'remove').length,
  }
}

function Source({ label, raw, file, set }) {
  const generation = useRevision()
  const [problem, fail] = useState('')
  const [chosen, choose] = useState(0)
  const kind = lineFormat(raw)
  const detected = names.indexOf(kind)
  const index = detected < 0 ? chosen : detected
  function commit(value, name = file) {
    generation()
    if (value.length > 32000) {
      fail('Use up to 32,000 characters per input.')
      return
    }
    fail('')
    set(value, name)
  }
  async function load(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const active = generation()
    try {
      if (file.size > 128 * 1024) throw Error('Choose a UTF-8 file up to 128 KiB.')
      const bytes = await file.arrayBuffer()
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      if (active()) commit(text, file.name)
    } catch (error) {
      if (active()) fail('Cannot read this text. ' + error.message)
    }
  }
  function paste(event) {
    const value = event.clipboardData?.getData('text/plain')
    if (!value) return
    const target = event.currentTarget
    const first = target.selectionStart
    const next = splice(raw, first, target.selectionEnd, value)
    event.preventDefault()
    commit(next)
    const caret = first + visible(value).length
    requestAnimationFrame(() => {
      if (target.isConnected) target.setSelectionRange(caret, caret)
    })
  }
  return h(
    'div',
    null,
    box(label, visible(raw), value => commit(editLines(raw, value, endings[index])), {
      onPaste: paste,
      rows: 5,
    }),
    row(
      h(
        'label',
        null,
        'Line endings',
        h(
          'select',
          {
            'aria-label': label + ' line endings',
            value: kind === 'Mixed' ? 3 : index,
            onChange: event => {
              const n = Number(event.target.value)
              choose(n)
              commit(visible(raw).replaceAll('\n', endings[n]))
            },
          },
          names.map((name, i) => h('option', { key: i, value: i }, name)),
          kind === 'Mixed' && h('option', { value: 3, disabled: true }, 'Mixed'),
        ),
      ),
      upload('Open ' + label.toLowerCase(), file, {
        onChange: load,
        accept: '.txt,.js,.ts,.json,.vey,.md,.csv,text/plain',
      }),
    ),
    warning(problem),
  )
}

export function LineDiff() {
  const [inputs, update] = useState(sample)
  const [files, rename] = useState([])
  const [key, reset] = useState(0)
  const [show, toggle] = useState(true)
  const result = useMemo(() => lineReport(...inputs), [inputs])
  function replace(next, names = []) {
    update(next)
    rename(names)
    reset(k => k + 1)
  }
  const get = (i, label) =>
    h(Source, {
      key: key + '-' + i,
      label,
      raw: inputs[i],
      file: files[i],
      set: (value, name) => {
        update(old => old.map((text, k) => (i === k ? value : text)))
        rename(old => (i === 0 ? [name, old[1]] : [old[0], name]))
      },
    })
  let before = 0,
    after = 0
  return h(
    'div',
    null,
    h('div', { className: 'duet' }, get(0, 'Original'), get(1, 'Edited')),
    row(
      btn('Swap sides', () => replace(inputs.slice().reverse(), files.slice().reverse())),
      btn('Try mixed endings', () => replace(mixed), { className: 'btn' }),
      btn('Restore example', () => replace(sample)),
    ),
    !result
      ? warning('Keep this interactive comparison within 2,500 lines across the two inputs.')
      : h(
          'div',
          null,
          row(
            metric('Added', result.added),
            metric('Removed', result.removed),
            btn(show ? 'Hide line endings' : 'Show line endings', () => toggle(!show)),
          ),
          result.added === 0 &&
            result.removed === 0 &&
            note('The two texts are identical, including every line ending.'),
          h(
            'pre',
            { className: 'changes', tabIndex: 0, 'aria-label': 'Changes with source line numbers' },
            result.operations.map(({ op, text }, i) => {
              const left = op === 'insert' ? '' : ++before
              const right = op === 'remove' ? '' : ++after
              const ending = text.match(/(?:\r\n|\r|\n)$/)?.[0]
              return h(
                'span',
                { key: i, className: op },
                h('b', null, String(left).padStart(4) + ' ' + String(right).padStart(4) + ' '),
                (op === 'insert' ? '+ ' : op === 'remove' ? '− ' : '  ') +
                  text.slice(0, text.length - (ending?.length ?? 0)),
                show && h('small', null, ending ? names[endings.indexOf(ending)] : 'No newline'),
              )
            }),
          ),
          details(
            'The left and right columns show original and edited line numbers. LF is one line feed. CRLF is carriage return plus line feed. Both downloads are rebuilt from the edit script.',
          ),
          row(
            btn('Download original', () =>
              download(result.original, 'before.vey', 'text/plain;charset=utf-8'),
            ),
            btn('Download edited', () =>
              download(result.edited, 'after.vey', 'text/plain;charset=utf-8'),
            ),
            btn('Save edit script', () => json('line-edits.json', result.operations)),
          ),
        ),
  )
}
