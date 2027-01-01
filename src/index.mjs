import { prepareCall } from './arguments.mjs'
import { parse, Diagnostic } from './parser.mjs'
export { prepareCompute } from './compute.mjs'
export { prepareFlow } from './flow.mjs'
export { packetCodec } from './packets.mjs'
export { bigInteger } from './big.mjs'
export { collection } from './collections.mjs'
export { saveSafeTensors, loadSafeTensors } from './safetensors.mjs'
export { saveWeights, loadWeights } from './weights.mjs'
export { RuntimeFault } from './debug.mjs'
export { Diagnostic, parse }
export { densityVolume } from './volume.mjs'
export { voxelWorld, decodeFace } from './voxel.mjs'
export { format } from './format.mjs'
export { Timeline, canonicalFloatBytes } from './timeline.mjs'
export { LiveModule, LiveCallError } from './live.mjs'
export const version = '0.4.0'
import { debuggerFor, RuntimeFault, faultWord, accessFault } from './debug.mjs'
import { compilerInstance } from './compiler-instance.mjs'
import { emitUnits } from './units.mjs'

const typeView = {
  int: Int32Array,
  bool: Int32Array,
  real: Float32Array,
  double: Float64Array,
  u32: Uint32Array,
  i64: BigInt64Array,
  u64: BigUint64Array,
}
const simdTest = Uint8Array.of(
  0,
  97,
  115,
  109,
  1,
  0,
  0,
  0,
  1,
  4,
  1,
  96,
  0,
  0,
  3,
  2,
  1,
  0,
  10,
  9,
  1,
  7,
  0,
  65,
  0,
  253,
  15,
  26,
  11,
)
export function supportsSIMD() {
  return WebAssembly.validate(simdTest)
}

// Both native and WebAssembly builds go through compiler/engine/*.vey.
// The host transports source units and returns the emitted metadata.
function generate(input, opts, target) {
  const options = { metadata: true, ...opts }
  if (options.record) options.debug = true
  if (options.debug) {
    if (options.metadata === false)
      throw Error('Debug builds require source locations. Remove --strip.')
    options.simd = false
    options.optimize = false
  }
  try {
    return emitUnits(compilerInstance(), input, options, target)
  } catch (error) {
    if (error.name !== 'CompilerDiagnostic') throw error
    function asDiagnostic(error) {
      const location = {
        file: { name: error.file, lines: [] },
        line: error.line,
        col: error.column,
      }
      location.file.lines[error.line - 1] = error.excerpt
      const report = new Diagnostic(location, error.message, error.sourceCode, error.hint)
      report.length = error.length
      report.offset = error.offset
      return report
    }
    const report = asDiagnostic(error)
    if (error.related) report.related = error.related.map(asDiagnostic)
    throw report
  }
}

export function analyze(input, opts = {}) {
  const manifest = generate(input, opts, 'inspect')
  return { manifest }
}

export function compile(input, opts = {}) {
  const result = generate(input, opts, 'wasm')
  const manifest = result.manifest
    ? decodeDefaults(result.manifest)
    : readManifest(new WebAssembly.Module(result.bytes))
  return { ...result, manifest }
}

export function readManifest(module) {
  const part = WebAssembly.Module.customSections(module, 'veyra')[0]
  if (!part) return null
  return decodeDefaults(JSON.parse(new TextDecoder().decode(part)))
}

function decodeDefaults(manifest) {
  for (const fn of manifest?.functions ?? [])
    for (const param of fn.params ?? []) {
      if (
        (param.type === 'real' || param.type === 'double') &&
        ['-0', 'NaN', 'Infinity', '-Infinity'].includes(param.default)
      )
        param.default = Number(param.default)
    }
  return manifest
}
export function instantiate(artifact, imports = { math: Math }) {
  const module =
    artifact instanceof WebAssembly.Module
      ? artifact
      : new WebAssembly.Module(artifact.bytes ?? artifact)
  const manifest = artifact.manifest || readManifest(module)
  const inspector = manifest?.debug ? debuggerFor(manifest.debug) : null
  const instance = new WebAssembly.Instance(
    module,
    inspector ? { ...imports, debug: inspector.hooks } : imports,
  )
  const exports = instance.exports,
    arrays = Object.create(null)
  for (const a of manifest?.arrays ?? []) {
    const mask = a.kind === 'mask'
    const View = mask ? Uint32Array : a.storage === 'byte' ? Uint8Array : typeView[a.ty]
    const fixed = mask ? Math.ceil(a.size / 32) : a.size
    if (!manifest.growth) arrays[a.name] = new View(exports.memory.buffer, a.offset, fixed)
    else {
      let cache
      Object.defineProperty(arrays, a.name, {
        enumerable: true,
        get() {
          const buffer = exports.memory.buffer
          const base = a.offset + (a.flex ? exports[a.flex.start].value : 0)
          const n = a.flex ? exports[a.flex.room].value : fixed
          if (base < a.offset || n < 0 || n > fixed)
            throw RangeError('Invalid growable array state.')
          if (!cache || cache.buffer !== buffer || cache.byteOffset !== base || cache.length !== n)
            cache = new View(buffer, base, n)
          return cache
        },
      })
    }
  }
  const fault = exports.$collectionFault,
    invalid = exports.$randomFault,
    overflow = exports.$bigFault,
    integer = exports.$integerFault,
    runtime = exports.$runtimeFault
  function invoke(name, args) {
    inspector?.begin()
    if (!fault && !invalid && !overflow && !integer && !runtime) return exports[name](...args)
    if (integer) integer.value = 0
    if (runtime) runtime.value = 0
    if (overflow) overflow.value = 0
    if (fault) fault.value = 0
    if (invalid) invalid.value = 0
    try {
      return exports[name](...args)
    } catch (error) {
      const checked = manifest?.integerFaults?.[integer?.value - 1]
      const siteInfo = checked ?? manifest?.runtimeFaults?.[runtime?.value - 1]
      if (integer) integer.value = 0
      if (runtime) runtime.value = 0
      if (siteInfo && error instanceof WebAssembly.RuntimeError) {
        const { file, line, column, fn, operation, buffer, rangeLength } = siteInfo
        const code = checked ? 'V3009' : siteInfo.code
        const a = faultWord(exports.$faultLeft?.value, exports.$faultLeftHigh?.value, siteInfo.ty)
        const b = faultWord(exports.$faultRight?.value, exports.$faultRightHigh?.value, siteInfo.ty)
        const detail = { step: 0, locals: {} }
        let message
        if (checked) {
          detail.operation = operation
          if (operation !== 'int') detail.left = a
          if (['add', 'sub', 'mul'].includes(operation)) detail.right = b
          message = 'Integer result out of range (' + operation + ').'
        } else if (code === 'V3001' && rangeLength !== undefined) {
          Object.assign(detail, { buffer, start: a, end: b, length: rangeLength })
          message =
            'Invalid fill range ' +
            a +
            '..' +
            b +
            ' for ' +
            buffer +
            ' (length ' +
            rangeLength +
            ').'
        } else if (code === 'V3001') {
          message = accessFault(detail, siteInfo, a, b)
        } else if (code === 'V3002') {
          Object.assign(detail, { left: a, right: b })
          message =
            b === 0 || b === '0'
              ? 'Integer division or remainder by zero.'
              : 'Signed integer division overflow.'
        } else message = code === 'V3004' ? 'Execution budget exhausted.' : 'Assertion failed.'
        throw new RuntimeFault(
          { file, line, column, fn: fn ?? name, code, excerpt: '' },
          detail,
          message,
        )
      }
      const wide = manifest?.bigFaults?.[overflow?.value - 1]
      if (overflow) overflow.value = 0
      if (wide && error instanceof WebAssembly.RuntimeError) {
        const { file, line, column, operation, precision } = wide
        throw new RuntimeFault(
          { file, line, column, fn: wide.fn ?? name, code: 'V3007', excerpt: '' },
          { step: 0, locals: {}, big: wide.name, operation, precision },
          wide.name +
            '.' +
            operation +
            ' failed. Check the ' +
            precision +
            '-digit capacity and any divisor.',
        )
      }
      const range = manifest?.randomFaults?.[invalid?.value - 1]
      const site = manifest?.collectionFaults?.[fault?.value - 1]
      if (fault) fault.value = 0
      if (invalid) invalid.value = 0
      if (range && error instanceof WebAssembly.RuntimeError) {
        const { file, line, column, operation } = range
        throw new RuntimeFault(
          { file, line, column, fn: range.fn ?? name, code: 'V3006', excerpt: '' },
          { step: 0, locals: {}, stream: range.name, operation },
          operation === 'roll'
            ? 'A die needs at least one side.'
            : 'Expected a non-empty random range with lo < hi.',
        )
      }
      if (!site || !(error instanceof WebAssembly.RuntimeError)) throw error
      const { file, line, column, operation, capacity, issue } = site
      const label = site.name + '.' + operation
      const message =
        issue === 'index'
          ? 'Index outside the current length of ' + site.name + '.'
          : issue === 'empty'
            ? label + ' cannot read an empty collection.'
            : label + ' exceeds capacity ' + capacity + '.'
      throw new RuntimeFault(
        { file, line, column, fn: site.fn ?? name, code: 'V3005', excerpt: '' },
        { step: 0, locals: {}, collection: site.name, operation, capacity },
        message,
      )
    }
  }
  function call(name, ...args) {
    if (typeof exports[name] !== 'function') throw Error(`No exported function named ${name}.`)
    const fn = manifest?.functions.find(f => f.name === name)
    prepareCall(name, args, fn, exports[name].length)
    const value = invoke(name, args)
    if (fn?.result === 'record') {
      const slots = Array.isArray(value) ? value : [value]
      if (!Array.isArray(fn.results) || slots.length !== fn.results.length)
        throw TypeError('Mismatched result slots for ' + name + '.')
      return fn.results.map((field, i) => (field.type === 'bool' ? !!slots[i] : slots[i]))
    }
    return fn?.result === 'bool' ? !!value : value
  }
  return {
    module,
    instance,
    manifest,
    exports,
    arrays,
    call,
    ...(inspector ? { inspector } : null),
  }
}
export function load(source, opts = {}) {
  return instantiate(compile(source, { simd: supportsSIMD(), ...opts }))
}
