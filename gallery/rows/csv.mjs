import { csvCell } from '../paint.mjs'

// RFC-style double quotes, doubled escapes, CRLF and embedded line breaks.
export function readCSV(text, limit = 1048576, tr = (_, en) => en) {
  const input = text.replace(/^\uFEFF/, '')
  const rows = []
  let quote = false,
    after = false,
    s = '',
    row = [],
    delimiter = ','
  // Determine the delimiter from the first complete, possibly multiline header.
  const counts = new Map([
    [',', 0],
    [';', 0],
    ['\t', 0],
  ])
  let quoted = false
  for (const ch of input) {
    if (ch === '"') quoted = !quoted
    if (quoted) continue
    if (ch === '\n' || ch === '\r') break
    if (counts.has(ch)) counts.set(ch, counts.get(ch) + 1)
  }
  delimiter = [...counts].sort((a, b) => b[1] - a[1])[0][0]
  for (let i = 0; i <= input.length; i++) {
    const c = input[i]
    if (quote) {
      if (c === undefined)
        throw Error(tr('В CSV есть незакрытая кавычка.', 'Unclosed quote in CSV.'))
      if (c === '"') {
        if (input[i + 1] === '"') {
          s += '"'
          i++
        } else {
          quote = false
          after = true
        }
      } else s += c
    } else if (c === delimiter || c === '\n' || c === '\r' || c === undefined) {
      if (row.length >= 1024)
        throw Error(tr('В CSV может быть до 1 024 столбцов.', 'Use up to 1,024 columns.'))
      row.push(s)
      s = ''
      after = false
      if (c !== delimiter) {
        if (row.length > 1 || row[0].length) {
          if (rows.length && row.length !== rows[0].length)
            throw Error(
              tr(
                'Число полей отличается от заголовка в записи № ',
                'Wrong field count in record ',
              ) +
                (rows.length + 1),
            )
          rows.push(row)
        }
        if (rows.length > limit + 1)
          throw Error(tr('Слишком много строк. Поместится до ', 'Maximum row count: ') + limit)
        row = []
        if (c === '\r' && input[i + 1] === '\n') i++
      }
    } else if (c === '"' && !s && !after) quote = true
    else if (after || c === '"')
      throw Error(
        tr(
          'Проверь кавычки и разделители в CSV.',
          'Unexpected quote or value after closing quote.',
        ),
      )
    else s += c
  }
  if (!rows.length || rows[0].length < 2)
    throw Error(
      tr(
        'Нужны заголовки и хотя бы два столбца. Раздели их запятой, точкой с запятой или табуляцией.',
        'Use a header and at least two columns, separated by commas, semicolons or tabs.',
      ),
    )
  if (rows.length < 2)
    throw Error(
      tr(
        'В CSV есть только заголовки. Добавь хотя бы одну строку данных.',
        'This CSV only has a header. Add at least one row of data.',
      ),
    )
  return { header: rows.shift(), rows }
}
export const numeric = s =>
  s != null && s.trim() !== '' && Number.isFinite(Number(s)) ? Number(s) : NaN

// Keep valid signed numbers numeric. Treat formula-like text as text in spreadsheets.
export const safeField = v =>
  csvCell(/^\s*[=@+\-]/.test(v) && !Number.isFinite(numeric(v)) ? "'" + v : v)

export function csvSelection(data, a, n) {
  const parts = []
  let chunk = (data ? data.header : ['value', 'minutes']).map(safeField).join(',') + '\r\n'
  for (let row = 0; row < n; row++) {
    const i = a.selectedId[row]
    chunk += (data ? data.rows[i].map(safeField).join(',') : a.x[i] + ',' + a.y[i]) + '\r\n'
    if (chunk.length > 262144) {
      parts.push(chunk)
      chunk = ''
    }
  }
  parts.push(chunk)
  return new Blob(parts, { type: 'text/csv;charset=utf-8' })
}
