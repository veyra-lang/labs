const kinds = { byte: Uint8Array, int: Int32Array, real: Float32Array, double: Float64Array }
const modules = new Map()
// Start a packaged Veyra module. Its memory has a fixed size, so the views
// stay valid. Two workspaces share the compiled code, never the memory.
export function workspace(bytes, layout) {
  let module = modules.get(bytes)
  if (!module) {
    module = new WebAssembly.Module(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)))
    modules.set(bytes, module)
  }
  const store = { api: new WebAssembly.Instance(module, { math: Math }).exports }
  for (const [name, [kind, start, count]] of Object.entries(layout))
    store[name] = new kinds[kind](store.api.memory.buffer, start, count)
  return store
}
