// The full compiler supplies layout metadata, including generated globals
// and buffer columns. The browser only needs WebAssembly and Math at runtime.
let core
function transferScript(manifest) {
  const { arrays, memory, big, streams, packets, collections, networks, worlds, volumes } = manifest
  // Compiler controls belong to an invocation, never to persistent state.
  // A stripped module omits fault flags present in the inspection metadata.
  const globals = manifest.globals.filter(g => !g.name.startsWith('$'))
  const keys = globals.map(g => g.name)
  // A new initial seed can keep the live sequence, but a different stream
  // algorithm, decimal precision or data layout must start a fresh page.
  const shape = JSON.stringify([
    globals,
    arrays,
    memory,
    big,
    streams?.map(s => [s.name, s.algorithm]),
    packets,
    collections,
    networks,
    worlds,
    volumes,
  ])
  // Mutable decimal banks sit at the front of _wide_data. The rest holds
  // the new module's literals, which must survive a compatible edit.
  let copy = 'target.set(saved.bytes)'
  if (big?.length) {
    const data = arrays.find(a => a.name === '_wide_data')
    const last = big.at(-1)
    const end = data.offset + data.bytes
    const start = data.offset + (last.offset + 2 * last.span) * Int32Array.BYTES_PER_ELEMENT
    if (start < end)
      copy = `target.set(saved.bytes.subarray(0,${start}))
    target.set(saved.bytes.subarray(${end}),${end})`
  }
  return `
const api = import.meta.hot
const shape = ${JSON.stringify(shape)}
function restore(saved) {
  if (saved.shape !== shape) return api.invalidate('Veyra storage layout changed')
  if (saved.bytes) {
    const extra = saved.bytes.byteLength - program.memory.buffer.byteLength
    if (extra > 0) {
      try { program.memory.grow(extra / 65536) }
      catch { return api.invalidate('Could not restore growable Veyra storage') }
    }
    const target = new Uint8Array(program.memory.buffer)
    ${copy}
  }
  for (const [name,value] of saved.globals) program[name].value = value
}
if (api.data.state) {
  restore(api.data.state)
  delete api.data.state
}
api.dispose(data => {
  const memory = program.memory
  if (memory && memory.buffer.byteLength > 16 * 1024 * 1024) return api.invalidate('State exceeds the 16 MiB hot replacement limit')
  data.state = {
    shape,
    bytes: memory ? new Uint8Array(memory.buffer).slice() : null,
    globals: ${JSON.stringify(keys)}.map(name => [name, program[name].value]),
  }
})`
}

export async function veyraModule(source, file, hot = false) {
  const { compile } = await (core ??= import('@veyra-lang/veyra'))
  const { bytes, manifest } = compile(source, { file, metadata: false })
  const encoded = Buffer.from(bytes).toString('base64')
  const exports = manifest.functions
    .filter(f => !['create', 'default'].includes(f.name))
    .map(
      ({ name }, i) =>
        'const f' +
        i +
        ' = program[' +
        JSON.stringify(name) +
        ']; export { f' +
        i +
        ' as ' +
        name +
        ' }',
    )
    .join('\n')
  const transfer = hot ? transferScript(manifest) : ''
  return `const bytes = Uint8Array.from(atob('${encoded}'), c=>c.charCodeAt(0))
const module = new WebAssembly.Module(bytes)
export function create() { return new WebAssembly.Instance(module, { math: Math }).exports }
const program = create()
${transfer}
export default program
${exports}
`
}

export function veyraDiagnostic(error, file) {
  return {
    text: error.message,
    location: {
      file,
      line: error.line ?? 1,
      column: Math.max(0, (error.column ?? 1) - 1),
      lineText: error.excerpt ?? '',
      length: error.length ?? 1,
    },
  }
}
