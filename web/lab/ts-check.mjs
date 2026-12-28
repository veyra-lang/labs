// An in-memory project. No filesystem, package resolution or plugin loading.
import ts from 'typescript-compat'
const declarations = __DECLARATIONS__
const name = 'module.ts'
const options = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  strict: true,
  skipLibCheck: true,
  noEmitOnError: true,
  noLib: true,
  types: [],
  noResolve: true,
  allowJs: false,
  newLine: ts.NewLineKind.LineFeed,
  moduleDetection: ts.ModuleDetectionKind.Force,
}
const prefix =
  'declare const console: { log(...data: unknown[]): void; warn(...data: unknown[]): void; error(...data: unknown[]): void }'
onmessage = ({ data }) => {
  try {
    if (typeof data.source !== 'string' || data.source.length > 65536)
      throw RangeError('Keep the file below 65,537 characters.')
    const start = performance.now()
    const files = new Map(Object.entries(declarations))
    files.set('console.d.ts', prefix)
    files.set(name, data.source)
    let code
    const host = {
      getSourceFile(file, language) {
        const text = files.get(file)
        return typeof text === 'string' ? ts.createSourceFile(file, text, language) : undefined
      },
      getDefaultLibFileName: () => '',
      getCurrentDirectory: () => '',
      getDirectories: () => [],
      getCanonicalFileName: f => f,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => '\n',
      fileExists: f => files.has(f),
      readFile: f => files.get(f),
      writeFile(file, text) {
        if (file === 'module.js') code = text
      },
    }
    const program = ts.createProgram([...files.keys()], options, host)
    const diagnostics = ts.getPreEmitDiagnostics(program)
    const error = diagnostics.find(d => d.category === ts.DiagnosticCategory.Error)
    if (error) {
      const at = error.file?.getLineAndCharacterOfPosition(error.start || 0)
      const line = (at?.line ?? 0) + 1,
        column = (at?.character ?? 0) + 1
      return postMessage({
        error: `module.ts:${line}:${column}   TS${error.code}\n${ts.flattenDiagnosticMessageText(error.messageText, '\n').slice(0, 2500)}`,
        line,
        column,
        engine: 'typescript',
      })
    }
    program.emit()
    if (typeof code !== 'string' || code.length > 262144)
      throw Error('The compiler produced no module within the 256 KiB output limit.')
    postMessage({
      type: 'ts',
      code,
      engine: 'typescript',
      version: ts.version,
      elapsed: performance.now() - start,
    })
  } catch (e) {
    postMessage({ error: String(e).slice(0, 2400) })
  }
}
