// Original compositional sentences. No line repeats within a preset, so
// the final suffix contains new combinations of familiar words.
const vocabulary = {
  tides: [
    ['moon', 'gull', 'wind', 'rain', 'fox', 'light', 'snow', 'tide'],
    ['moves', 'rests', 'turns', 'drifts', 'glows', 'falls', 'sleeps', 'waits'],
    [
      'by the lake',
      'in the mist',
      'on the hill',
      'over the sea',
      'in the pines',
      'at the gate',
      'under the moon',
      'by the shore',
    ],
  ],
  city: [
    ['tram', 'train', 'cab', 'van', 'bus', 'bike', 'car', 'scooter'],
    ['moves', 'waits', 'stops', 'slows', 'turns', 'rolls', 'passes', 'rests'],
    [
      'by the river',
      'under the lights',
      'at the crossing',
      'near the park',
      'on the bridge',
      'by the shops',
      'on the hill',
      'at the corner',
    ],
  ],
}
export const context = 16,
  dimensions = 24,
  heads = 2,
  hidden = 48,
  maxVocabulary = 128,
  parameterCount = 11136
export function preset(key) {
  const [subject, verb, place] = vocabulary[key]
  const lines = []
  for (let turn = 0; turn < 8; turn++)
    for (let i = 0; i < 8; i++) {
      const words = [subject[i], verb[(i + turn * 3) % 8], place[(3 * i + turn * 5) % 8]]
      lines.push('the ' + words.join(' ') + '.')
    }
  return lines.join('\n') + '\n'
}

export function prepare(input) {
  if (typeof input !== 'string' || input.length > 65536) throw Error('length')
  const text = input.replace(/\r\n?/g, '\n').normalize('NFC')
  const symbols = Array.from(text)
  const length = symbols.length
  if (length < 96 || length > 32768) throw Error('length')
  if (/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(text)) throw Error('encoding')
  const pivot = Math.floor(length * 0.8)
  let split = pivot
  for (let i = 0; i <= Math.min(96, Math.floor(length * 0.06)); i++) {
    const candidates = [pivot + i, pivot - i]
    const end = candidates.find(j => j <= length - 17 && symbols[j - 1] === '\n')
    if (end !== undefined) {
      split = end
      break
    }
  }
  // The alphabet is built from the training partition only. Index zero is
  // a fixed unknown token for genuinely unseen validation characters.
  const alphabet = [''],
    index = new Map()
  const tokens = new Uint8Array(length)
  let unknown = 0
  for (const [i, c] of symbols.entries()) {
    if (i < split && !index.has(c)) {
      if (alphabet.length >= maxVocabulary) throw Error('alphabet')
      index.set(c, alphabet.length)
      alphabet.push(c)
    }
    const token = index.get(c) ?? 0
    tokens[i] = token
    if (!token) unknown++
  }
  if (alphabet.length < 3) throw Error('alphabet')
  return { text, symbols, split, alphabet, index, tokens, unknown }
}

export async function identity(text) {
  if (!globalThis.crypto?.subtle) return null
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}

export function initialize(vm, data, seed) {
  vm.arrays.corpus.fill(0)
  vm.arrays.corpus.set(data.tokens)
  vm.exports.init(data.split, data.tokens.length, data.alphabet.length, seed)
}

export function setPrompt(vm, alphabet, input) {
  const symbols = Array.from(input.normalize('NFC')).slice(-context)
  if (!symbols.length) throw Error('prompt')
  const ids = symbols.map(c => alphabet.indexOf(c))
  if (ids.some(id => id < 1)) throw Error('prompt')
  vm.arrays.prompt.fill(0)
  vm.arrays.prompt.set(ids)
  return ids.length
}
export function generate(vm, alphabet, input, count, temperature, seed) {
  const n = setPrompt(vm, alphabet, input)
  vm.exports.generate(n, count, temperature, seed)
  return Array.from(vm.arrays.generated.subarray(0, count), i => alphabet[i]).join('')
}

export function assess(vm) {
  const e = vm.exports
  const train = e.evaluate(0),
    trainCount = e.measured.value
  const held = e.evaluate(1),
    heldCount = e.measured.value
  return {
    step: e.step.value,
    train,
    held,
    trainCount,
    heldCount,
    hits: e.hits.value,
    unknown: e.unknown.value,
  }
}

const modelArrays = ['weights', 'firstMoment', 'secondMoment']
function validateModel(input) {
  const invalid = () => {
    throw Error('model')
  }
  if (
    input?.schema !== 'veyra.verse.1' ||
    input?.shape?.join?.('/') !== [context, dimensions, heads, hidden, maxVocabulary].join('/')
  )
    invalid()
  const { alphabet, seed, step, shuffle, power1, power2, rate, id } = input
  if (
    !Array.isArray(alphabet) ||
    alphabet.length < 3 ||
    alphabet.length > maxVocabulary ||
    alphabet[0] !== '' ||
    alphabet
      .slice(1)
      .some(
        c =>
          typeof c !== 'string' ||
          Array.from(c).length !== 1 ||
          /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(c),
      ) ||
    new Set(alphabet).size !== alphabet.length
  )
    invalid()
  if (
    !Number.isInteger(seed) ||
    seed <= 0 ||
    seed > 2147483647 ||
    !Number.isInteger(step) ||
    step < 0 ||
    step > 1000000 ||
    !Number.isInteger(shuffle) ||
    !shuffle ||
    shuffle < -2147483648 ||
    shuffle > 2147483647 ||
    !Number.isFinite(rate) ||
    rate < 0.00001 ||
    rate > 0.05
  )
    invalid()
  if (
    !Number.isFinite(power1) ||
    !Number.isFinite(power2) ||
    power1 < 0 ||
    power2 < 0 ||
    power1 > 1 ||
    power2 > 1 ||
    Math.abs(power1 - 0.9 ** step) > 1e-10 ||
    Math.abs(power2 - 0.99 ** step) > 1e-10
  )
    invalid()
  if (id !== null && (typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id))) invalid()
  for (const name of modelArrays) {
    const array = input[name]
    if (
      !Array.isArray(array) ||
      array.length !== parameterCount ||
      array.some(
        x =>
          !Number.isFinite(x) ||
          Math.abs(x) > (name === 'weights' ? 1000 : 1.00001) ||
          (name === 'secondMoment' && x < 0),
      )
    )
      invalid()
  }
}

export function checkpoint(vm, { alphabet, seed, rate, id }) {
  const e = vm.exports
  const model = {
    schema: 'veyra.verse.1',
    shape: [context, dimensions, heads, hidden, maxVocabulary],
    alphabet: [...alphabet],
    seed,
    id,
    rate,
    step: e.step.value,
    shuffle: e.shuffle.value,
    power1: e.power1.value,
    power2: e.power2.value,
  }
  for (const name of modelArrays) model[name] = Array.from(vm.arrays[name])
  validateModel(model)
  return model
}

export function loadCheckpoint(vm, model, corpus, digest) {
  validateModel(model)
  const attached = !!(
    model.id &&
    digest &&
    model.id === digest &&
    corpus &&
    model.alphabet.length === corpus.alphabet.length &&
    model.alphabet.every((value, i) => value === corpus.alphabet[i])
  )
  if (attached) initialize(vm, corpus, model.seed)
  else vm.exports.detached(model.alphabet.length)
  for (const name of modelArrays) vm.arrays[name].set(model[name])
  for (const key of ['step', 'shuffle', 'power1', 'power2']) vm.exports[key].value = model[key]
  vm.exports.loss.value = 0
  vm.exports.norm.value = 0
  return {
    attached,
    alphabet: [...model.alphabet],
    seed: model.seed,
    rate: model.rate,
    id: model.id,
  }
}
