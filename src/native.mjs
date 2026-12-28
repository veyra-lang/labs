// The same Veyra-compiled WebAssembly module serves browsers and Node
// consumers. Native executables and archives contain only compiled C11.
import { compilerInstance } from './compiler-instance.mjs'
import { emitUnits } from './units.mjs'

export function compileC(
  input,
  { library = false, budget = 0, prefix, entry, show, ...options } = {},
) {
  if (typeof library !== 'boolean') throw TypeError('Expected a boolean library option.')
  if (!Number.isInteger(budget) || budget < 0 || budget > 2147483647)
    throw RangeError('Invalid execution budget.')
  if (options.debug || options.record) throw TypeError('The source debugger requires WebAssembly.')
  if (prefix !== undefined) {
    if (!library) throw TypeError('Use a symbol prefix only for a native library.')
    if (
      typeof prefix !== 'string' ||
      prefix.length > 128 ||
      !/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/.test(prefix)
    )
      throw TypeError(
        'Start the native prefix with an ASCII letter. Use up to 128 letters, digits and single underscores between words.',
      )
  }
  if (library && (show !== undefined || entry !== undefined || options.tests))
    throw TypeError(
      'Native libraries have public functions. Use entry, show or tests with a program.',
    )
  const compiler = compilerInstance()
  const artifact = emitUnits(
    compiler,
    input,
    { ...options, budget, prefix, entry, show },
    library ? 'library' : 'program',
  )
  // This consumes the saved description before any subsequent build can
  // reuse the compiler workspace. The emitted strings are already owned.
  return { code: artifact.code, header: artifact.header ?? '', manifest: compiler.copyManifest() }
}
