import { readFileSync } from 'node:fs'

export const units = readFileSync(new URL('./engine/order', import.meta.url), 'utf8')
  .trim()
  .split(/\s+/)

export const standardUnits = ['world', 'volume', 'decimal']

// The standard library is embedded as inert UTF-8 data. Both Veyra
// compiler stages receive the same files as the full compiler. Nothing
// beside the executable or Wasm module is needed at run time.
function library(name) {
  const text = readFileSync(
    new URL(
      name === 'pool' || name === 'traps'
        ? './runtime/' + name + '.h'
        : '../src/standard/' + name + '.vey',
      import.meta.url,
    ),
    'utf8',
  ).replaceAll('\r\n', '\n')
  const chunks = text.match(/[\s\S]{1,950}/gu) ?? []
  if (Buffer.byteLength(text) > 32768) throw RangeError('Embedded module too large: ' + name)
  const rows = chunks.map(
    chunk => '    n = writeText(libraryBytes, n, ' + JSON.stringify(chunk) + ')',
  )
  return ['fn read_' + name + '() -> int {', '    var n = 0', ...rows, '    return n', '}\n'].join(
    '\n',
  )
}

export function compilerSource() {
  return units
    .map(unit => readFileSync(new URL('./engine/' + unit + '.vey', import.meta.url), 'utf8'))
    .concat(standardUnits.map(library), library('pool'), library('traps'))
    .join('\n')
}
