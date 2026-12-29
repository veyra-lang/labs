// Keep the compiler out of applications that consume only a prebuilt preset.
import { compile, instantiate } from '@veyra-lang/veyra'
import { channels, checkChannel } from './presets.mjs'

const fuel = 4096
export function compileLighting(source) {
  if (typeof source !== 'string' || source.length > 16384)
    throw RangeError('A lighting program must fit in 16,384 characters.')
  const module = compile(source, { simd: false, fuel, maxBytes: 131072 })
  const { functions, globals, footprint } = module.manifest
  const fn = functions.find(f => f.name === 'frame')
  if (!fn || fn.params.length !== 1 || fn.params[0].type !== 'real' || fn.result !== 'void')
    throw TypeError('Add pub fn frame(seconds: real) { ... }.')
  if (footprint.pages > 2) throw RangeError('A lighting program can use at most two memory pages.')
  for (const id of [...channels, 'orbit']) {
    if (!globals.some(g => g.name === id && g.ty === 'real'))
      throw TypeError('Missing floating-point state ' + id + '.')
  }
  if (module.manifest.growth)
    throw TypeError('Dynamic memory growth is not available in a lighting program.')
  const vm = instantiate(module)
  const { exports } = vm
  const memory = exports.memory ? new Uint8Array(exports.memory.buffer) : null
  const initialMemory = memory?.slice()
  const initial = globals
    .filter(g => g.name !== '$fuel')
    .map(({ name }) => [exports[name], exports[name].value])
  const sample = seconds => {
    if (!Number.isFinite(seconds) || Math.abs(seconds) > 1000000)
      throw RangeError('Invalid lighting time.')
    // A frame must be independent from previous probes, including a shutter sample.
    for (const [g, value] of initial) g.value = value
    if (memory) memory.set(initialMemory)
    exports.$fuel.value = fuel
    try {
      vm.call('frame', seconds)
    } catch (error) {
      if (exports.$fuel.value <= 0)
        throw RangeError('The frame function exceeded its execution budget.')
      throw error
    }
    const values = {}
    for (const id of channels) values[id] = checkChannel(id, exports[id].value)
    const orbit = exports.orbit.value
    if (!Number.isFinite(orbit)) throw RangeError('Orbit must be finite.')
    return { values, orbit }
  }
  sample(0)
  return Object.freeze({ sample, bytes: module.bytes.length, memory: footprint.pages * 65536 })
}
