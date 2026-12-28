// A sweep is a series of independent calls. Bound work both per call and
// across the batch. The browser also terminates the worker after five seconds.
import { compile, instantiate } from '../../src/index.mjs'
import { parseArguments } from '../../src/arguments.mjs'
const MiB = 1024 * 1024
const formatter = new Intl.NumberFormat('en-US', {
  maximumSignificantDigits: 9,
  useGrouping: false,
})
function typed(value, type) {
  if (type === 'bool') return value ? 1 : 0
  return type === 'real' ? Math.fround(value) : value
}
function argumentsFor(fn, inputs) {
  if (inputs.length > fn.params.length) throw Error('Too many arguments for ' + fn.name + '.')
  const args = parseArguments({ functions: [fn] }, fn.name, inputs)
  return fn.params.map(({ name, type, default: initial }, i) => {
    const n = args[i] ?? initial
    if (n === undefined) throw Error('Set ' + name + ' in Arguments first.')
    if (typeof n !== 'boolean' && !Number.isFinite(n)) throw Error('Enter a finite ' + name + '.')
    return typed(n, type)
  })
}

export function sweep(source, entry, inputs, range = {}) {
  return series(source, entry, inputs, range, false)
}
function series(source, entry, inputs, range, previewOnly) {
  const limit = 16 * MiB,
    fuel = 28000000
  const program = compile(source, { file: 'main.vey', fuel, maxBytes: limit, simd: false })
  // A chart has its own output on Run. Check compiler metadata so a
  // comment or formatting change cannot switch off a lesson's preview.
  if (previewOnly && program.manifest.views?.length) return null
  const fn = program.manifest.functions.find(f => f.name === entry)
  if (!fn) throw Error('Choose an exported function such as main.')
  if (fn.params.length > 32) throw Error('Use up to 32 parameters when comparing calls.')
  const args = argumentsFor(fn, inputs)
  const vary = fn.params.length > 0 && fn.result !== 'void'
  const index = Number(range.index ?? 0)
  const param = vary ? fn.params[index] : null
  if (vary && (!Number.isInteger(index) || !param))
    throw Error('Choose a parameter from this function.')
  const sample = vary ? args[index] : 0
  let xs = [sample]
  if (vary) {
    if (param.type === 'bool') xs = [0, 1]
    else {
      const [a, b] = parseArguments(
        { functions: [{ name: entry, params: [param, param] }] },
        entry,
        [String(range.from ?? Math.min(0, sample)), String(range.to ?? Math.max(10, sample))],
      )
      if (!(b > a)) throw Error('End the range above its starting value.')
      const slots = Math.min(32, param.type === 'int' ? b - a : 24)
      xs = Array.from({ length: slots + 1 }, (_, i) => {
        const v = i === 0 ? a : i === slots ? b : a * (1 - i / slots) + b * (i / slots)
        return param.type === 'int' ? Math.round(v) : typed(v, param.type)
      })
      if (sample >= a && sample <= b) xs.push(sample)
      xs = [...new Set(xs)].sort((a, b) => a - b)
      if (xs.length < 2 || xs.some(n => !Number.isFinite(n)))
        throw Error('Choose wider, finite bounds for ' + param.name + '.')
    }
  }
  const module = new WebAssembly.Module(program.bytes)
  let remaining = fuel * 2
  let bytes = 0,
    diagnostic
  const points = []
  for (const x of xs) {
    if (bytes + program.manifest.footprint.pages * 65536 > 64 * MiB)
      throw Error(
        'These calls exceeded the 64 MiB total memory allowance. Use a smaller range or reduce the buffer size.',
      )
    const vm = instantiate(module)
    const meter = vm.exports.$fuel
    if (remaining <= 0) throw Error('These calls reached the execution limit. Try a smaller input.')
    const budget = Math.min(fuel, remaining)
    if (meter) meter.value = budget
    const values = [...args]
    if (vary) values[index] = x
    let y, failure
    try {
      const result = vm.call(entry, ...values)
      if (typeof result === 'number' && !Number.isFinite(result))
        failure = 'The result is ' + String(result) + '.'
      else y = result === undefined ? null : Number(result)
    } catch (error) {
      failure =
        meter && meter.value <= 0
          ? 'The call reached its execution limit.'
          : String(error.message || error).slice(0, 200)
      if (
        failure === 'unreachable' &&
        remaining >= 500000 &&
        bytes + program.manifest.footprint.pages * 65536 <= 64 * MiB
      ) {
        // A metered diagnostic replay can supply the location of a trap.
        diagnostic ??= new WebAssembly.Module(
          compile(source, {
            file: 'main.vey',
            fuel: 500000,
            debug: true,
            maxBytes: limit,
            simd: false,
          }).bytes,
        )
        const probe = instantiate(diagnostic)
        probe.inspector.watch({ trace: 3 })
        try {
          probe.call(entry, ...values)
        } catch (issue) {
          if (issue.line)
            failure = 'Line ' + issue.line + ' · ' + String(issue.message).slice(0, 164)
        }
        bytes += probe.exports.memory?.buffer.byteLength ?? 0
        remaining -= 500000
      }
    }
    if (meter) remaining -= Math.min(budget, Math.max(0, budget - meter.value))
    const memory = vm.exports.memory?.buffer.byteLength ?? 0
    bytes += memory
    if (bytes > 64 * MiB) throw Error('These calls exceeded the 64 MiB total memory allowance.')
    points.push(failure ? { x, failure, memory } : { x, y, memory })
  }
  const chosen = points.findIndex(p => p.x === sample)
  return {
    fn,
    args,
    index: vary ? index : -1,
    points,
    chosen: chosen < 0 ? 0 : chosen,
    bytes: program.bytes.byteLength,
  }
}

const trials = {
  hello: [0, 14],
  properties: [-40, 315],
  debug: [0, 12],
  dice: [35, 55],
  mill: [4, 12, 2],
  fibonacci: [0, 30],
  lift: [0, 3],
  factorial: [0, 1000],
  grow: [0, 24000],
}
export function preview(sample) {
  if (sample.language === 'ts') return null
  const [from, to, index] = trials[sample.id] ?? [sample.min, sample.max]
  return series(
    sample.source,
    sample.entry || 'main',
    (sample.args || '').trim().split(/\s+/).filter(Boolean),
    { from, to, index },
    true,
  )
}
export function describe(n) {
  if (n === null) return 'void'
  if (Object.is(n, -0)) return '-0'
  if (Math.abs(n) > 1e8 || (n !== 0 && Math.abs(n) < 0.00001)) return n.toExponential(5)
  return formatter.format(n)
}
