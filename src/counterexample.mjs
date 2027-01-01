// Shrink only an observed failure. A candidate must hit the same source
// instruction in a fresh, metered instance. The emitted test is run once
// more before anyone can copy it into their project.
import { compile, instantiate, format, parse } from './index.mjs'
import { lex } from './parser.mjs'

const edges = [0, 1, -1, 2147483647, -2147483648, 31, 32, 255]
export function sampleInput(at, seed, slot) {
  if (at < 8) return edges[(at + slot) & 7]
  let x = ((seed ^ Math.imul(slot, 69069)) + Math.imul(at, 1664525) + 1013904223) | 0
  x ^= x << 13
  x ^= x >>> 17
  return x ^ (x << 5)
}
const named = (inputs, values) => Object.fromEntries(inputs.map((k, i) => [k, values[i]]))
function findBody(files, number) {
  let index = 0
  for (const file of files) {
    const text = file.source.replace(/\r\n?/g, '\n')
    for (const test of parse(text, file.name)) {
      if (test.test === undefined || index++ !== number) continue
      const tokens = lex(text, file.name)
      let depth = 0,
        from
      for (const token of tokens) {
        if (token.pos < test.t.pos) continue
        if (token.text === '{') {
          if (depth++ === 0) from = token.pos + 1
        } else if (token.text === '}' && --depth === 0) return text.slice(from, token.pos).trim()
      }
    }
  }
  throw Error('Could not locate the original test.')
}
function shrink(values, preserve, available) {
  if (preserve(values.map(() => 0))) return values.map(() => 0)
  const current = [...values]
  const attempt = (i, n) => {
    const candidate = current.slice()
    candidate[i] = n
    if (!preserve(candidate)) return false
    current[i] = n
    return true
  }
  // Remove irrelevant coordinates before spending probes on a boundary.
  for (let i = 0; i < current.length && available(); i++) if (current[i]) attempt(i, 0)
  for (let pass = 0; pass < 2 && available(); pass++)
    for (let i = 0; i < current.length && available(); i++) {
      const n = current[i]
      if (n === 0) continue
      if (pass && attempt(i, 0)) continue
      const sign = Math.sign(n)
      if (Math.abs(n) === 1 || attempt(i, sign)) continue
      let lo = 1,
        hi = Math.abs(n)
      while (available() && lo + 1 < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (attempt(i, mid * sign)) hi = mid
        else lo = mid
      }
      // A non-monotone property can have other, smaller failing regions.
      if (available() && hi > 2) attempt(i, (hi - 1) * sign)
    }
  return current
}

function reproduce(files, test, fault, options) {
  const trial = fault.trial ?? fault.locals?.$sample
  const { count, seed, inputs } = test.samples
  if (!Number.isInteger(trial) || trial < 0 || trial >= count) return
  const original = inputs.map((_, i) => sampleInput(trial, seed, i))
  const settings = {
    file: options.file ?? test.file,
    tests: true,
    checked: options.checked ?? fault.code === 'V3009',
    debug: true,
    fuel: Math.min(options.fuel || options.budget || 10000000, 10000000),
    maxBytes: options.maxBytes ?? 64 * 1024 * 1024,
  }
  const generated = compile(files, { ...settings, isolatedTest: Number(test.name.slice(5)) })
  const bytes = generated.manifest.growth?.maximum ?? generated.manifest.memory
  const maximum = Math.min(
    options.probes ?? 128,
    Math.floor((64 * 1024 * 1024) / Math.max(65536, bytes)),
  )
  if (maximum < 1) return
  const isolated = new WebAssembly.Module(generated.bytes)
  const same = error =>
    ['code', 'operator', 'buffer', 'collection', 'operation'].every(k => fault[k] === error[k])
  const matches = error =>
    same(error) && ['file', 'line', 'column', 'fn'].every(k => fault[k] === error[k])
  let probes = 0,
    remaining = 250000
  const available = () => probes < maximum && remaining > 0
  function preserve(candidate) {
    if (!available()) return false
    probes++
    const vm = instantiate(isolated)
    vm.inspector.watch({ step: remaining + 1 })
    try {
      vm.call(test.name, ...candidate)
    } catch (e) {
      return matches(e)
    } finally {
      remaining -= vm.inspector.steps
    }
    return false
  }
  const short = preserve(original)
  const values = short && available() ? shrink(original, preserve, available) : original
  const body = findBody(files, Number(test.name.slice(5)))
  let title = 'Replay ' + test.title.slice(0, 80) + ' · trial ' + trial
  const titles = new Set(generated.manifest.tests.map(t => t.title))
  while (titles.has(title)) title += '_'
  const open = 'test ' + JSON.stringify(title)
  const definitions = inputs.map((key, i) => 'let ' + key + ': int = ' + values[i]).join('\n')
  // An isolated case still needs a loop if the original body can continue.
  const contents = definitions + '\n' + body + '\n'
  const wrap = lex(body).some(t => t.text === 'continue')
  const source = short
    ? open + ' {\n' + (wrap ? 'repeat 1 {\n' + contents + '}\n' : contents) + '}'
    : open +
      ' for ' +
      inputs.join(', ') +
      ' in samples(' +
      (trial + 1) +
      ', seed: ' +
      seed +
      ') {\n' +
      body +
      '\n}'
  const listing = format(source)
  const artifact = compile(files.concat({ name: 'replay.vey', source: listing }), settings)
  const vm = instantiate(artifact)
  try {
    vm.call(artifact.manifest.tests.at(-1).name)
  } catch (e) {
    if (!same(e)) return
    const reduced = values.some((value, i) => value !== original[i])
    return {
      trial,
      seed,
      probes,
      isolated: short,
      reduced,
      original: named(inputs, original),
      values: named(inputs, values),
      title,
      source: listing,
      result: {
        code: e.code,
        actual: e.actual,
        expected: e.expected,
        operator: e.operator,
        index: e.index,
        tag: e.tag,
        caseCount: e.caseCount,
        buffer: e.buffer,
      },
    }
  }
}
export function counterexample(input, test, fault, options = {}) {
  if (!test?.samples || !fault || !/^V300[1235679]$/.test(fault.code)) return
  const files = Array.isArray(input) ? input : [{ name: options.file ?? test.file, source: input }]
  try {
    const replay = reproduce(files, test, fault, options)
    if (replay) replay.summary = explainFailure(replay)
    return replay
  } catch {
    // An optional explanation must never mask the original diagnostic.
    return undefined
  }
}
export function explainFailure(item) {
  if (!item) return ''
  if (!item.isolated)
    return (
      'The isolated input did not reproduce this failure. Replaying the first ' +
      (item.trial + 1) +
      ' trials did.'
    )
  const show = values =>
    Object.entries(values)
      .map(([name, value]) => name + ' = ' + value)
      .join(', ')
  return item.reduced
    ? 'Trial ' +
        item.trial +
        ' failed with ' +
        show(item.original) +
        '. The same operation also fails with ' +
        show(item.values) +
        '.'
    : 'The failure on trial ' + item.trial + ' repeats with ' + show(item.values) + '.'
}
