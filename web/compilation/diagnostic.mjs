// CompilerDiagnostic columns count UTF-16 code units within one line.
// Add a repair suggestion in the two editors without changing compiler output.
export function explainDiagnostic(error, source) {
  if (error?.name !== 'CompilerDiagnostic') return String(error)
  const message = String(error)
  if (error.code === 'V8006') {
    const line = source.split(/\r\n?|\n/)[error.line - 1] ?? ''
    const word = line.slice(error.column - 1).match(/^[a-zA-Z_]\w*/)?.[0]
    return (
      message +
      ' Check the spelling' +
      (word && word.length <= 48 ? ' of "' + word + '"' : '') +
      ' or add a declaration.'
    )
  }
  if (error.code === 'V8004') return message + ' Check parentheses, braces and the preceding line.'
  if (error.code === 'V8007') return message + ' Compare the expression with its declared type.'
  if (error.code === 'V8001')
    return message + ' Run veyra check on the source file for the full diagnostic.'
  return message
}
