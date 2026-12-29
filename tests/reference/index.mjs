// Pre-self-hosting implementation. Differential tests only. Never packaged.
import { prepareCall } from '../../src/arguments.mjs'
import { parse, Diagnostic } from '../../src/parser.mjs'
import { gpuKernels } from './wgsl.mjs'
export { prepareCompute } from '../../src/compute.mjs'
export { prepareFlow } from '../../src/flow.mjs'
import { lowerPackets } from './packets.mjs'
export { packetCodec } from '../../src/packets.mjs'
import { lowerCurves } from './curve.mjs'
import { lowerBig } from './big.mjs'
export { bigInteger } from '../../src/big.mjs'
import { lowerRandom } from './random.mjs'
import { planGrowth, linkGrowth } from './growth.mjs'
import { lowerCollections } from './collections.mjs'
export { collection } from '../../src/collections.mjs'
import { sourceScopes } from '../../src/scope.mjs'
import { lowerText } from './text.mjs'
import { lowerWorlds } from './world.mjs'
import { lower } from '../../src/tensors.mjs'
export { saveSafeTensors, loadSafeTensors } from '../../src/safetensors.mjs'
export { saveWeights, loadWeights } from '../../src/weights.mjs'
import { check } from '../../src/check.mjs'
import { checkViews } from './view-check.mjs'
import { optimize } from './optimize.mjs'
import { scalarLoops } from './scalar-loops.mjs'
import { emit } from './emit.mjs'
import { assemble } from './binary.mjs'
import { wireDebug, debuggerFor, RuntimeFault } from '../../src/debug.mjs'
export { RuntimeFault } from '../../src/debug.mjs'
export { Diagnostic, parse }
export { densityVolume } from '../../src/volume.mjs'
export { voxelWorld, decodeFace } from '../../src/voxel.mjs'
export { format } from '../../src/format.mjs'
export { Timeline } from '../../src/timeline.mjs'
export { LiveModule, LiveCallError } from '../../src/live.mjs'
export const version = '0.2.1'
const typeView = { int: Int32Array, bool: Int32Array, real: Float32Array, double: Float64Array }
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
export function analyze(input, opts = {}) {
  const options = { simd: true, metadata: true, fuel: false, maxBytes: 256 * 1024 * 1024, ...opts }
  if (
    options.optimize !== undefined &&
    typeof options.optimize !== 'boolean' &&
    options.optimize !== 'size'
  )
    throw TypeError('optimize must be true, false or "size".')
  if (
    !Number.isSafeInteger(options.maxBytes) ||
    options.maxBytes < 0 ||
    options.maxBytes > 0x7fff0000
  )
    throw RangeError('maxBytes must be an integer from 0 to 2,147,418,112.')
  if (
    options.fuel != null &&
    typeof options.fuel !== 'boolean' &&
    (!Number.isInteger(options.fuel) || options.fuel < 0 || options.fuel > 2147483647)
  )
    throw RangeError('Invalid execution budget.')
  if (options.record) options.debug = true
  if (options.debug) {
    if (options.metadata === false)
      throw Error('Debug builds require source locations. Remove --strip.')
    options.simd = false
    options.optimize = false
  }
  if (
    typeof input !== 'string' &&
    (!Array.isArray(input) ||
      input.some(f => !f || typeof f.name !== 'string' || typeof f.source !== 'string'))
  )
    throw TypeError('Expected source text or an array of named source files.')
  const allDefs = Array.isArray(input)
    ? input.flatMap(({ name, source }) => parse(source, name))
    : parse(input, options.file)
  const views = allDefs.filter(d => d.kind === 'view')
  const defs = views.length ? allDefs.filter(d => d.kind !== 'view') : allDefs
  sourceScopes(defs, { tests: options.tests })
  const animation = lowerCurves(defs, options)
  const decimal = lowerBig(animation.defs, options)
  const random = lowerRandom(decimal.defs, options)
  const sequences = lowerCollections(random.defs, options)
  const text = lowerText(sequences.defs, options)
  const wire = lowerPackets(text.defs)
  const expanded = lowerWorlds(wire.defs)
  const normalized = lower(expanded.defs)
  const mod = check(
    planGrowth(
      animation.functions.length ? normalized.defs.concat(animation.functions) : normalized.defs,
      sequences.collections,
    ),
    options,
  )
  linkGrowth(mod, sequences.collections)
  if (decimal.images.length) {
    const target = mod.arrays.find(a => a.name === '_wide_data')
    mod.images = decimal.images.map(({ offset, words }) => ({ target, offset, words }))
  }
  if (decimal.faults.length && options.metadata && !options.debug) {
    mod.bigFault = {
      kind: 'state',
      name: '$bigFault',
      index: mod.states.length,
      ty: 'int',
      value: 0,
    }
    mod.states.push(mod.bigFault)
  }
  if (sequences.faults?.length && options.metadata && !options.debug) {
    mod.collectionFault = {
      kind: 'state',
      name: '$collectionFault',
      index: mod.states.length,
      ty: 'int',
      value: 0,
    }
    mod.states.push(mod.collectionFault)
  }
  if (random.faults.length && options.metadata && !options.debug) {
    mod.randomFault = {
      kind: 'state',
      name: '$randomFault',
      index: mod.states.length,
      ty: 'int',
      value: 0,
    }
    mod.states.push(mod.randomFault)
  }
  if (options.fuel) {
    mod.fuel = {
      kind: 'state',
      name: '$fuel',
      index: mod.states.length,
      ty: 'int',
      value: typeof options.fuel === 'number' ? options.fuel : 100000,
    }
    mod.states.push(mod.fuel)
  }
  if (options.optimize !== false) {
    optimize(mod)
    scalarLoops(mod)
  } else for (const f of mod.funcs) f.canTrap = true
  const initialBytes = mod.staticBytes ?? mod.bytes
  const payload = mod.arrays
    .filter(a => !a.flex)
    .reduce((n, a) => n + (a.kind === 'mask' ? Math.ceil(a.size / 8) : a.bytes), 0)
  const footprint = {
    payload,
    alignment: initialBytes - payload,
    pages: Math.ceil(initialBytes / 65536),
    unused: Math.ceil(initialBytes / 65536) * 65536 - initialBytes,
    globals: mod.states.reduce((n, s) => n + (s.ty === 'double' ? 8 : 4), 0),
  }
  const manifest = {
    footprint,
    ...(views.length ? { views: checkViews(views, defs, mod) } : {}),
    ...(decimal.values.length ? { big: decimal.values } : {}),
    ...(mod.bigFault ? { bigFaults: decimal.faults } : {}),
    ...(random.streams.length ? { streams: random.streams } : {}),
    ...(animation.curves.length ? { curves: animation.curves } : {}),
    ...(mod.randomFault ? { randomFaults: random.faults } : {}),
    ...(sequences.collections.length ? { collections: sequences.collections } : {}),
    ...(mod.collectionFault ? { collectionFaults: sequences.faults } : {}),
    packets: wire.packets,
    tests: text.tests,
    version,
    worlds: expanded.worlds,
    ...(expanded.volumes.length ? { volumes: expanded.volumes } : {}),
    compute: gpuKernels(mod, normalized.kernels),
    networks: normalized.networks,
    kernels: normalized.kernels,
    memory: Math.ceil(initialBytes / 65536) * 65536,
    ...(mod.growth
      ? {
          growth: {
            start: initialBytes,
            maximum: mod.bytes,
            maximumPages: Math.ceil(mod.bytes / 65536),
          },
        }
      : {}),
    arrays: mod.arrays,
    globals: mod.states.map(({ name, ty }) => ({ name, ty })),
    functions: mod.funcs
      .filter(f => f.pub && !f.grow)
      .map(f => ({
        name: f.name,
        result: f.ty,
        params: f.params.map(p => ({
          name: p.id.text,
          type: p.ty,
          ...(p.defaultValue ? { default: p.defaultValue.value } : {}),
        })),
      })),
    imports: mod.imports.map(f => f.name),
    optimizations: mod.optimizations,
  }
  return { mod, manifest }
}
export function compile(input, opts = {}) {
  const { mod, manifest } = analyze(input, opts)
  const { options } = mod
  if (options.debug) wireDebug(mod, manifest)
  for (const f of mod.funcs) emit(mod, f)
  const bytes = assemble(mod, manifest)
  if (!WebAssembly.validate(bytes)) {
    if (options.simd && !supportsSIMD())
      throw Error('This engine lacks WebAssembly SIMD support. Use simd: false.')
    new WebAssembly.Module(bytes) // Ask the engine for the precise offset and reason.
    throw Error('WebAssembly validation failed.')
  }
  return { bytes, manifest }
}
export function readManifest(module) {
  const part = WebAssembly.Module.customSections(module, 'veyra')[0]
  if (!part) return null
  const manifest = JSON.parse(new TextDecoder().decode(part))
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
    overflow = exports.$bigFault
  function invoke(name, args) {
    inspector?.begin()
    if (!fault && !invalid && !overflow) return exports[name](...args)
    if (overflow) overflow.value = 0
    if (fault) fault.value = 0
    if (invalid) invalid.value = 0
    try {
      return exports[name](...args)
    } catch (error) {
      const wide = manifest?.bigFaults?.[overflow?.value - 1]
      if (overflow) overflow.value = 0
      if (wide && error instanceof WebAssembly.RuntimeError) {
        const { file, line, column, operation, precision } = wide
        throw new RuntimeFault(
          { file, line, column, fn: name, code: 'V3007', excerpt: '' },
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
          { file, line, column, fn: name, code: 'V3006', excerpt: '' },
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
        { file, line, column, fn: name, code: 'V3005', excerpt: '' },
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
