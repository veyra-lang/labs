import { bigInteger } from '../../src/big.mjs'

// Capture the buffers written by this one call. Offsets and storage types
// come from the compiler, including the 16-byte alignment of packed masks.
export function frameReader(module, layout, big = []) {
  return n => {
    const { exports: e } = new WebAssembly.Instance(module, { math: Math })
    const answer = e.main(n)
    const a = Object.create(null)
    for (const { name, kind, ty, offset, storage, bytes, size } of layout) {
      const type =
        kind === 'mask'
          ? Uint32Array
          : storage === 'byte'
            ? Uint8Array
            : ty === 'real'
              ? Float32Array
              : ty === 'double'
                ? Float64Array
                : Int32Array
      a[name] = new type(e.memory.buffer, offset, kind === 'mask' ? bytes / 4 : size)
    }
    const digits = Object.create(null)
    if (big.length) {
      const vm = { manifest: { big }, arrays: a }
      for (const { name } of big) digits[name] = bigInteger(vm, name).string()
    }
    return { n, a, answer, e, digits }
  }
}

export const maskAt = (bits, i) => (bits[i >>> 5] >>> (i & 31)) & 1
export const compact = n =>
  n === 0 ? '0' : Math.abs(n) < 0.001 ? n.toExponential(2) : String(+n.toPrecision(6))
