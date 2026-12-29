// The worker receives a question and weights. Order rows stay in a
// separate memory on the page. A prediction can only return six choices.
import { runtime, loadWeights, predict, tokenize } from './model.mjs'

const models = __LEDGER_MODELS__
let memory, model, activeKey
self.onmessage = async ({ data }) => {
  const { id, key, question, packed } = data
  try {
    if (packed) {
      const next = models[key]
      if (!next) throw Error('Unknown model.')
      const bytes =
        typeof packed === 'string'
          ? Uint8Array.from(atob(packed), c => c.charCodeAt(0))
          : new Uint8Array(await packed.arrayBuffer())
      if (bytes.byteLength !== next.info.fileBytes)
        throw Error('The model file has the wrong length.')
      if (crypto.subtle) {
        const bytesHash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
        const hex = Array.from(bytesHash, n => n.toString(16).padStart(2, '0')).join('')
        if (hex !== next.info.sha256)
          throw Error('The file does not match the selected checkpoint.')
      } else if (key !== 'small')
        throw Error('Open the app on localhost or HTTPS to verify an external model.')
      const program = WebAssembly.validate(
        Uint8Array.from(atob(next.vector.binary), c => c.charCodeAt(0)),
      )
        ? next.vector
        : next.scalar
      const ready = runtime(program)
      loadWeights(ready, bytes)
      memory = ready
      model = next.info
      activeKey = key
    }
    if (!memory || activeKey !== key) throw Error('The model has not loaded yet.')
    if (question == null) {
      postMessage({ id, key, loaded: true })
      return
    }
    const result = predict(memory, model, question)
    // Read the same Wasm buffers that produced the answer.
    const words = tokenize(question)
    result.words = words.map(word => [
      word,
      model.pieces && Object.hasOwn(model.pieces, word) ? model.pieces[word].length : 1,
    ])
    result.tokenIds = Array.from(memory.arrays.tokens.subarray(0, result.used))
    result.attention = Array.from(
      memory.arrays.focusMap.subarray(0, result.used + (result.plan[0] ? 5 : 0)),
    )
    postMessage({ id, key, result })
  } catch (error) {
    postMessage({
      id,
      error:
        error instanceof WebAssembly.RuntimeError
          ? 'The model stopped. Try a shorter question or load the small model.'
          : error.message,
    })
  }
}
