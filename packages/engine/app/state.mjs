// The complete state of a program: every global and every buffer. Work
// budgets and padding are not part of it.
const add = (h, w) => {
  let k = Math.imul(w, 0xcc9e2d51)
  k = Math.imul((k << 15) | (k >>> 17), 0x1b873593)
  h ^= k
  return (Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64) | 0
}
function finish(h) {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}
export function stateParts(vm) {
  if (!vm?.manifest) throw TypeError('Expected an instantiated Veyra program with metadata.')
  if (vm.manifest.growth) throw TypeError('Use fixed capacities in the rules of a replayable game.')
  const globals = vm.manifest.globals
    .filter(g => !g.name.startsWith('$'))
    .map(g => vm.exports[g.name])
  const { arrays } = vm.manifest
  const buffer = vm.exports.memory?.buffer
  const lanes = arrays.map(a => {
    const words = a.bytes >>> 2
    return {
      words: new Uint32Array(buffer, a.offset, words),
      tail: new Uint8Array(buffer, a.offset + words * 4, a.bytes - words * 4),
    }
  })
  const size = arrays.reduce((n, a) => Math.max(n, a.offset + a.bytes), 0)
  return { globals, lanes, memory: size ? new Uint8Array(buffer, 0, size) : null }
}

const cell = new DataView(new ArrayBuffer(8))
/** Eight hexadecimal digits. Equal states give equal digits on every machine. */
export function stateHash(vm, parts = stateParts(vm)) {
  let h = 0x2c1b3c6d
  for (const g of parts.globals) {
    cell.setFloat64(0, g.value)
    h = add(add(h, cell.getInt32(0)), cell.getInt32(4))
  }
  for (const { words, tail } of parts.lanes) {
    for (let i = 0; i < words.length; i++) h = add(h, words[i])
    for (let i = 0; i < tail.length; i++) h = add(h, tail[i])
  }
  return finish(h).toString(16).padStart(8, '0')
}
export function saveState({ globals, memory }) {
  return { values: globals.map(g => g.value), memory: memory?.slice() ?? null }
}
export function loadState(parts, saved) {
  const { values, memory } = saved ?? {}
  if (
    !Array.isArray(values) ||
    values.length !== parts.globals.length ||
    memory?.length !== parts.memory?.length
  )
    throw TypeError('This snapshot belongs to a different program.')
  parts.memory?.set(memory)
  parts.globals.forEach((g, i) => (g.value = values[i]))
}
