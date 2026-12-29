// Join source files exactly as the native driver does. Rebase diagnostic
// byte offsets and UTF-16 locations before returning them to the host.
export function joinUnits(input, file = '<source>') {
  const sources = typeof input === 'string' ? [{ source: input, name: file }] : input
  if (!Array.isArray(sources) || !sources.length || sources.length > 256)
    throw new TypeError('Expected source text or a list of 1 to 256 source units.')
  const units = []
  let bytes = 0,
    lines = 0
  for (const { name, source } of sources) {
    if (typeof name !== 'string' || typeof source !== 'string')
      throw new TypeError('A source unit requires a file name and source text.')
    units.push({ name, source, bytes, lines })
    if (units.length < sources.length) {
      bytes += new TextEncoder().encode(source).length + 3
      lines += (source.match(/\n|\r(?!\n)/g)?.length ?? 0) + 2 - Number(source.endsWith('\r'))
    }
  }
  return { units, source: units.map(u => u.source).join('\n;\n') }
}

export function emitUnits(compiler, input, options = {}, target = 'wasm') {
  const { units, source } = joinUnits(input, options.file)
  const locations =
    (target === 'inspect' && !options.native) ||
    (target === 'wasm' && (options.debug || options.record || options.metadata || options.tests))
  if (locations) options = { ...options, units: units.map(u => ({ name: u.name, start: u.bytes })) }
  try {
    if (target === 'library') return compiler.emitLibrary(source, options)
    if (target === 'program') return { code: compiler.emitC(source, options) }
    if (target === 'inspect') return compiler.inspect(source, options)
    if (target !== 'wasm') throw new TypeError('Unknown Veyra output.')
    if (options.metadata === false && !options.tests)
      return compiler.compileDetached(source, options)
    return compiler.compile(source, options)
  } catch (error) {
    if (error.name === 'CompilerDiagnostic') {
      // Two source snapshots can have the same display name. Position
      // identifies the unit even when transport failed before registration.
      const offset = error.unitStart ?? error.offset
      const file = units.findLast(u => u.bytes <= offset) ?? units[0]
      if (error.unitStart === undefined) {
        error.line = Math.max(1, error.line - file.lines)
        error.offset -= file.bytes
      }
      error.file = file.name
      const text = file.source.split(/\r\n?|\n/)[error.line - 1] ?? ''
      error.excerpt = text.slice(0, Math.max(320, error.column + Math.min(error.length, 50) - 1))
      if (/[\ud800-\udbff]$/.test(error.excerpt)) error.excerpt += text[error.excerpt.length] ?? ''
    }
    throw error
  }
}
