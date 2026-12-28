import { explainDiagnostic } from '../compilation/diagnostic.mjs'
import { createCompiler } from '../../compiler/browser.mjs'

let compiler, program
function points(vm) {
  const value = vm.current()
  if (!Number.isInteger(value) || !Number.isInteger(vm.points.value))
    throw Error('This preview needs an integer score.')
  return { score: value, saved: vm.points.value }
}

self.onmessage = ({ data }) => {
  try {
    if (data.compiler) compiler = createCompiler(data.compiler)
    if (data.source !== undefined) {
      const { bytes } = compiler.compile(data.source, { file: 'score.vey', maxBytes: 0 })
      const module = new WebAssembly.Module(bytes)
      const next = new WebAssembly.Instance(module, { math: Math }).exports
      if (
        !(next.points instanceof WebAssembly.Global) ||
        typeof next.add !== 'function' ||
        typeof next.current !== 'function' ||
        next.add.length !== 1 ||
        next.current.length !== 0 ||
        Object.keys(next).length !== 3
      )
        throw Error('Keep the points state, add(units) and current() exports in this example.')
      if (data.saved !== undefined) next.points.value = data.saved
      const result = points(next)
      program = next
      self.postMessage({ ...result, bytes: bytes.length })
      return
    }
    const before = program.points.value
    try {
      program.add(data.units)
      self.postMessage(points(program))
    } catch (error) {
      program.points.value = before
      throw error
    }
  } catch (error) {
    self.postMessage({ error: explainDiagnostic(error, data.source) })
  }
}
