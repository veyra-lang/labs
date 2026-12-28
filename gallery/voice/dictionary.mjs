// The file contains one personal bank. Raw frames, crop position, original
// scale, timestamps and the other three banks never enter the export.
import { instantiate } from '../../src/index.mjs'

const format = 'veyra.motion.1'
const kinds = ['lips', 'pen']
const channels = ['x', 'y', 'a', 'b']
const slots = 8,
  copies = 3,
  steps = 48
export const dictionaryLimit = 160 * 1024
export const cleanLabel = value =>
  value
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, '')
    .trim()
const check = ok => {
  if (!ok) throw new TypeError('Invalid motion dictionary.')
}
const bank = mode => (2 * mode + 1) * slots

function schema(value, keys) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every(name => Object.hasOwn(value, name)),
  )
}
function label(value) {
  check(
    typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 24 &&
      cleanLabel(value) === value,
  )
  return value
}
export function saveDictionary(vm, mode, names) {
  check((mode === 0 || mode === 1) && names.length === slots)
  const data = vm.arrays,
    words = []
  for (let slot = 0; slot < slots; slot++) {
    const index = bank(mode) + slot
    const n = data['words.size'][index]
    if (!n) continue
    const [word, language] = names[slot]
    const examples = []
    for (let copy = 0; copy < n; copy++) {
      const first = (index * copies + copy) * steps
      const trace = []
      for (let j = first; j < first + steps; j++) {
        trace.push(data['dictionary.x'][j], data['dictionary.y'][j])
        if (!mode) trace.push(data['dictionary.a'][j], data['dictionary.b'][j])
      }
      examples.push(trace)
    }
    words.push({ slot, word: label(word), language: label(language), examples })
  }
  check(words.length)
  return JSON.stringify({ format, kind: kinds[mode], words }) + '\n'
}

// Parse into a second WebAssembly instance. Each example must pass the
// ordinary Veyra enrolment checks. Derived values and acceptance thresholds
// come from the rebuilt model and are never trusted from the file.
export function readDictionary(vm, bytes) {
  check(bytes instanceof Uint8Array && bytes.byteLength > 0 && bytes.byteLength <= dictionaryLimit)
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  schema(data, ['format', 'kind', 'words'])
  const mode = kinds.indexOf(data.kind)
  check(
    data.format === format &&
      mode >= 0 &&
      Array.isArray(data.words) &&
      data.words.length > 0 &&
      data.words.length <= slots,
  )
  let staged = instantiate(vm.module)
  const names = Array(slots).fill(null),
    keys = new Set()
  let examples = 0
  function discard() {
    if (!staged) return
    for (const lane of Object.values(staged.arrays)) lane.fill(0)
    staged = null
  }
  try {
    const a = staged.arrays,
      e = staged.exports
    e.begin(mode, true)
    for (const record of data.words) {
      schema(record, ['slot', 'word', 'language', 'examples'])
      const { slot } = record
      check(Number.isInteger(slot) && slot >= 0 && slot < slots && !names[slot])
      const row = [label(record.word), label(record.language)]
      const key = JSON.stringify(row.map(x => x.toLowerCase()))
      check(!keys.has(key))
      keys.add(key)
      names[slot] = row
      check(
        Array.isArray(record.examples) &&
          record.examples.length >= 1 &&
          record.examples.length <= copies,
      )
      for (const [copy, trace] of record.examples.entries()) {
        const stride = mode ? 2 : 4
        check(Array.isArray(trace) && trace.length === steps * stride)
        for (let i = 0; i < trace.length; i++) {
          const v = trace[i]
          check(Number.isFinite(v) && Math.abs(v) <= 18)
          a['query.' + channels[i % stride]][Math.floor(i / stride)] = v
        }
        check(e.restoreTake(slot) === copy + 1)
        examples++
      }
    }
  } catch (error) {
    discard()
    throw error
  }
  const sizes = [
    ['words.size', 1],
    ['words.variation', 1],
    ['rhythm', copies],
    ...channels.map(name => ['dictionary.' + name, copies * steps]),
  ]
  function apply() {
    check(staged !== null)
    for (const [key, perWord] of sizes) {
      const offset = bank(mode) * perWord
      vm.arrays[key].set(staged.arrays[key].subarray(offset, offset + slots * perWord), offset)
    }
    discard()
  }
  return { mode, names, words: data.words.length, examples, apply, discard }
}
