const types = { byte: Uint8Array, int: Int32Array, real: Float32Array, double: Float64Array }
const unpack = text => Uint8Array.from(atob(text), ch => ch.charCodeAt(0))
export function runtime(program) {
  const module = new WebAssembly.Module(unpack(program.binary))
  const { exports } = new WebAssembly.Instance(module, { math: Math })
  const arrays = {}
  for (const [name, kind, offset, n] of program.buffers) {
    const View = types[kind]
    if (!View) throw Error('Unexpected storage type for ' + name)
    arrays[name] = new View(exports.memory.buffer, offset, n)
  }
  return { exports, arrays }
}
export function tokenize(text) {
  return (
    text
      .toLowerCase()
      .replaceAll("'", '')
      .match(/[a-z0-9]+/g) ?? []
  )
}
export function modelTokens(info, text) {
  const unknown = []
  const words = tokenize(text)
  const ids = []
  if (info.pieces) {
    for (const word of words) {
      const parts = Object.hasOwn(info.pieces, word) ? info.pieces[word] : null
      if (!parts) unknown.push(word)
      ids.push(...(parts ?? [1]))
    }
  } else {
    const offset = 3 + info.lengths.reduce((a, b) => a + b, 0)
    for (const word of words) {
      const i = info.words.indexOf(word)
      if (i < 0) unknown.push(word)
      ids.push(i < 0 ? 1 : offset + i)
    }
  }
  ids.push(2)
  return { ids, words, unknown: [...new Set(unknown)] }
}
export function loadWeights(network, bytes) {
  let offset = 0
  for (const key of ['weights', 'scale', 'gain']) {
    const dest = network.arrays[key]
    if (offset + dest.byteLength > bytes.length) throw Error('Incomplete model file.')
    const block = bytes.subarray(offset, offset + dest.byteLength)
    new Uint8Array(dest.buffer, dest.byteOffset, dest.byteLength).set(block)
    offset += block.length
  }
  if (offset !== bytes.length) throw Error('Unexpected model size.')
}
export function predict(network, info, text) {
  const start = performance.now()
  const { ids, unknown } = modelTokens(info, text)
  const { tokens, plan, likelihood, activation, runnerUp } = network.arrays
  if (ids.length === 1) throw Error('Enter a question about orders.')
  if (ids.length + 5 > tokens.length)
    throw RangeError(
      'Shorten the question. This model has room for ' + (tokens.length - 6) + ' input tokens.',
    )
  tokens.set(ids)
  network.exports.decode(ids.length)
  return {
    plan: Array.from(plan),
    likelihood: Array.from(likelihood),
    activations: Array.from(activation),
    runnerUp: Array.from(runnerUp),
    unknown,
    used: ids.length,
    ms: performance.now() - start,
  }
}
