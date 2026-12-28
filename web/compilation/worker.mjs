import { explainDiagnostic } from './diagnostic.mjs'
import { createCompiler } from '../../compiler/browser.mjs'

self.onmessage = ({ data: { compiler, source, argument, metadata } }) => {
  try {
    const engine = createCompiler(compiler)
    const build = () => engine.compile(source, { file: 'main.vey', metadata, maxBytes: 1 << 20 })
    build()
    let bytes
    const begin = performance.now()
    for (let i = 0; i < 32; ++i) bytes = build().bytes
    const ms = (performance.now() - begin) / 32
    const module = new WebAssembly.Module(bytes)
    const { main } = new WebAssembly.Instance(module, { math: Math }).exports
    if (typeof main !== 'function' || main.length !== 1)
      throw Error('Declare a public main function with one numeric input.')
    const result = main(argument)
    self.postMessage({ result, bytes, ms }, [bytes.buffer])
  } catch (error) {
    self.postMessage({ error: explainDiagnostic(error, source) })
  }
}
