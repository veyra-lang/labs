import bytes from '../../compiler/veyrac.wasm'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { focus, patchFunction } from '@veyra-lang/veyra/context'
const compiler = createCompiler(bytes)
function position(program) {
  const { bytes } = compiler.compile(program, { budget: 500000, maxBytes: 16777216 })
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), { math: Math }).exports
  e.anchor(0.5, 0.5, 0, 0)
  e.gust()
  return { x: e.x.value, y: e.y.value }
}
self.onmessage = async ({ data }) => {
  try {
    const { name, source, request, observe } = data
    const options = { compiler, ...request }
    const result = await (name === 'verify' ? patchFunction : focus)(source, options)
    if (result.ok && observe) {
      result.origin = position(source)
      result.position = position(result.source)
    }
    self.postMessage(result)
  } catch (error) {
    self.postMessage({ ok: false, diagnostic: { message: error.message.slice(0, 200) } })
  }
}
