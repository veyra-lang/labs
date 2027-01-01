// One error format for the terminal, the browser and --json.
export function describe(error) {
  const out = { message: String(error?.message ?? error) }
  for (const key of ['file', 'line', 'column', 'excerpt', 'code', 'hint'])
    if (error?.[key] !== undefined && error[key] !== '') out[key] = error[key]
  return out
}
export function explain(error) {
  const { message, file, line, column, excerpt, hint } = describe(error)
  const where = [file, line, column].filter(v => v !== undefined).join(':')
  const lines = [(where ? where + '  ' : '') + message]
  if (excerpt) {
    lines.push('  ' + excerpt)
    if (column) lines.push('  ' + excerpt.slice(0, column - 1).replace(/[^\t]/g, ' ') + '^')
  }
  if (hint) lines.push(hint)
  return lines.join('\n')
}
export const size = bytes =>
  bytes < 1024
    ? bytes + ' B'
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + ' KiB'
      : (bytes / 1048576).toFixed(2) + ' MiB'
