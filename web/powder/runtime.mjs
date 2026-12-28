// The generated module exports its data layout. No hand-coded offsets or
// duplicate game state live in the browser.
export function runtime(binary) {
  const compiled = binary instanceof WebAssembly.Module ? binary : new WebAssembly.Module(binary)
  const encoded = WebAssembly.Module.customSections(compiled, 'veyra')[0]
  if (!encoded) throw Error('Build Last Light with --metadata.')
  const info = JSON.parse(new TextDecoder().decode(encoded))
  const api = new WebAssembly.Instance(compiled, { math: Math }).exports
  const memory = api.memory.buffer
  const data = {}
  for (const lane of info.arrays) {
    const Kind = lane.ty === 'real' ? Float32Array : Int32Array
    data[lane.name] = new Kind(memory, lane.offset, lane.size)
  }
  const state = {}
  for (const { name, ty } of info.globals) {
    if (!api[name]) continue
    Object.defineProperty(state, name, {
      get: () => (ty === 'bool' ? !!api[name].value : api[name].value),
    })
  }
  return { api, state, data, compiled }
}
