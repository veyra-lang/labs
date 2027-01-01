// A bounded history for small game-state modules. Decorative particle buffers
// can live in another instance and need not be copied 120 times a second.
import { growthBytes } from './growth.mjs'
export class Timeline {
  #stored = 0
  constructor(vm, { steps = 960, maxBytes = 16 * 1024 * 1024 } = {}) {
    if (!vm.manifest) throw Error('Timeline needs the veyra metadata section')
    if (
      !Number.isSafeInteger(steps) ||
      steps < 1 ||
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < 1
    )
      throw RangeError('Bad history size')
    this.vm = vm
    this.maxBytes = maxBytes
    const n = vm.manifest.arrays.reduce((last, a) => Math.max(last, a.offset + a.bytes), 0)
    if (vm.manifest.growth) {
      this.frames = []
      this.capacity = steps
      this.globals = vm.manifest.globals
        .filter(g => g.name !== '$fuel')
        .map(g => vm.exports[g.name])
      if (this.width > maxBytes) throw RangeError('History cannot fit even one state')
      this.clear()
      return
    }
    this.memory = n ? new Uint8Array(vm.exports.memory.buffer, 0, n) : null
    this.globals = vm.manifest.globals.filter(g => g.name !== '$fuel').map(g => vm.exports[g.name])
    if (!this.width || this.width > maxBytes) throw RangeError('History cannot fit even one state')
    this.capacity = Math.min(steps, Math.floor(maxBytes / this.width))
    this.data = new Uint8Array(n * this.capacity)
    this.values = new Float64Array(this.globals.length * this.capacity)
    this.clear()
  }
  // A growable collection can reserve more storage between two saves.
  // Describe a frame at the current layout, including after a rewind.
  get width() {
    const storage = this.frames
      ? growthBytes(this.vm.manifest, this.vm.exports)
      : (this.memory?.byteLength ?? 0)
    return storage + this.globals.length * 8
  }
  get bytes() {
    return this.frames ? this.#stored : this.width * this.length
  }
  get effectiveCapacity() {
    return this.frames
      ? Math.min(this.capacity, Math.floor(this.maxBytes / this.width))
      : this.capacity
  }
  clear() {
    if (this.frames) {
      this.frames.length = 0
      this.#stored = 0
    }
    this.cursor = 0
    this.length = 0
  }
  save() {
    if (this.frames) {
      const size = growthBytes(this.vm.manifest, this.vm.exports)
      const width = size + 8 * this.globals.length
      if (width > this.maxBytes) throw RangeError('This state exceeds the history budget.')
      while (this.frames.length >= this.capacity || this.#stored + width > this.maxBytes)
        this.#stored -= this.frames.shift().width
      this.frames.push({
        width,
        data: new Uint8Array(this.vm.exports.memory.buffer, 0, size).slice(),
        globals: Float64Array.from(this.globals, g => g.value),
      })
      this.#stored += width
      this.length = this.frames.length
      return
    }
    const k = this.globals.length
    for (let i = 0; i < k; i++) this.values[this.cursor * k + i] = this.globals[i].value
    if (this.memory) this.data.set(this.memory, this.cursor * this.memory.length)
    this.cursor = (this.cursor + 1) % this.capacity
    this.length = Math.min(this.length + 1, this.capacity)
  }
  rewind(steps = 1) {
    if (!Number.isSafeInteger(steps) || steps < 1)
      throw RangeError('Expected positive integer step count')
    if (!this.length) return 0
    const n = Math.min(this.length, steps),
      k = this.globals.length
    if (this.frames) {
      const target = this.frames.length - n
      const { data, globals } = this.frames[target]
      new Uint8Array(this.vm.exports.memory.buffer, 0, data.byteLength).set(data)
      for (let i = 0; i < k; i++) this.globals[i].value = globals[i]
      while (this.frames.length > target) this.#stored -= this.frames.pop().width
      this.length = this.frames.length
      return n
    }
    this.cursor = (this.cursor + this.capacity - n) % this.capacity
    this.length -= n
    for (let i = 0; i < k; i++) this.globals[i].value = this.values[this.cursor * k + i]
    if (this.memory) {
      const offset = this.cursor * this.memory.length
      this.memory.set(this.data.subarray(offset, offset + this.memory.length))
    }
    return n
  }
}

// Canonicalization belongs at an explicit protocol boundary. Rewinding or
// copying live memory must preserve the payload of a stored NaN.
export function canonicalFloatBytes(values) {
  const kind = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(Float32Array.prototype),
    Symbol.toStringTag,
  ).get.call(values)
  if (kind !== 'Float32Array' && kind !== 'Float64Array')
    throw new TypeError('Expected Float32Array or Float64Array.')
  const words = new Uint32Array(values.buffer, values.byteOffset, values.byteLength / 4)
  const bytes = new Uint8Array(values.byteLength)
  const output = new DataView(bytes.buffer)
  if (kind === 'Float32Array') {
    for (let i = 0; i < words.length; i++) {
      const v = words[i]
      output.setUint32(i * 4, (v & 0x7fffffff) > 0x7f800000 ? 0x7fc00000 : v, true)
    }
  } else {
    const upper = new Uint8Array(Uint16Array.of(1).buffer)[0]
    for (let i = 0; i < words.length; i += 2) {
      const hi = words[i + upper],
        lo = words[i + 1 - upper]
      const magnitude = hi & 0x7fffffff
      const nan = magnitude > 0x7ff00000 || (magnitude === 0x7ff00000 && lo !== 0)
      output.setUint32(i * 4, nan ? 0 : lo, true)
      output.setUint32(i * 4 + 4, nan ? 0x7ff80000 : hi, true)
    }
  }
  return bytes
}
