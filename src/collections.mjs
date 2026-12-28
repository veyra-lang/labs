const utf8 = new TextEncoder()

// A borrowed view reads the current logical order. copyTo writes into storage
// provided by the caller and never exposes the unused part of a collection.
export function collection(vm, name) {
  const spec = vm.manifest?.collections?.find(c => c.name === name)
  if (!spec) throw RangeError('Unknown Veyra collection ' + name)
  const { kind, type, storage, count, head, capacity } = spec
  const size = vm.exports[count],
    first = head ? vm.exports[head] : null
  function length() {
    if (
      size.value < 0 ||
      size.value > (spec.room ? vm.exports[spec.room].value : capacity) ||
      size.value > capacity ||
      (first && (first.value < 0 || first.value >= capacity))
    )
      throw RangeError('Invalid collection state')
    return size.value
  }
  return {
    kind,
    type,
    get capacity() {
      return spec.room ? vm.exports[spec.room].value : capacity
    },
    limit: capacity,
    reserve(n) {
      if (!Number.isSafeInteger(n) || n < 0 || n > capacity) return false
      return spec.reserve ? !!vm.exports[spec.reserve](n) : true
    },
    get length() {
      return length()
    },
    at(i) {
      const n = length()
      if (!Number.isInteger(i) || i >= n || i < -n) return undefined
      const v = vm.arrays[storage][((first?.value ?? 0) + (i < 0 ? n + i : i)) % capacity]
      return type === 'bool' ? !!v : v
    },
    copyTo(out) {
      const data = vm.arrays[storage]
      const n = length()
      if (!(out instanceof data.constructor) || out.length < n || out.buffer === data.buffer)
        throw RangeError('Provide a separate matching typed array with enough space')
      const begin = first?.value ?? 0,
        one = Math.min(n, capacity - begin)
      out.set(data.subarray(begin, begin + one))
      if (one < n) out.set(data.subarray(0, n - one), one)
      return n
    },
    string() {
      if (kind !== 'text') throw TypeError('Expected text')
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        vm.arrays[storage].subarray(0, length()),
      )
    },
    replace(value) {
      if (kind !== 'text' || typeof value !== 'string')
        throw TypeError('Expected a string and a text collection')
      const bytes = utf8.encode(value)
      if (bytes.length > capacity) throw RangeError('Text exceeds capacity')
      if (
        spec.room &&
        bytes.length > vm.exports[spec.room].value &&
        !vm.exports[spec.reserve](bytes.length)
      )
        throw RangeError('Unable to grow text')
      vm.arrays[storage].set(bytes)
      size.value = bytes.length
    },
  }
}
