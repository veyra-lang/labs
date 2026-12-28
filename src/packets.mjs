export function packetCodec(vm, name) {
  const spec = vm.manifest?.packets?.find(p => p.name === name)
  if (!spec) throw Error('Unknown Veyra packet ' + name)
  function pack(record, out) {
    const args = spec.fields.map(({ name, ty }) => {
      const v = record[name]
      if (
        ty === 'bool'
          ? typeof v !== 'boolean'
          : ty === 'real'
            ? typeof v !== 'number' || !Number.isFinite(Math.fround(v))
            : !Number.isInteger(v) ||
              (ty === 'byte' ? v < 0 || v > 255 : v < -2147483648 || v > 2147483647)
      )
        throw TypeError('Invalid ' + ty + ' for ' + name)
      return v
    })
    if (!vm.call(name + '_pack', ...args)) throw Error('Packet rejected')
    const buf = vm.arrays[name + '_bytes']
    if (!out) return buf.slice()
    if (!(out instanceof Uint8Array) || out.length !== spec.nbytes)
      throw RangeError('Wrong output buffer length')
    out.set(buf)
    return out
  }
  function unpack(bytes) {
    const buf = vm.arrays[name + '_bytes']
    if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes)
    if (!(bytes instanceof Uint8Array) || bytes.length !== spec.nbytes)
      throw RangeError('Wrong packet length')
    buf.set(bytes)
    if (!vm.call(name + '_unpack', buf.length)) throw Error('Invalid packet')
    const record = {}
    for (const f of spec.fields) {
      const v = vm.exports[name + '_' + f.name].value
      record[f.name] = f.ty === 'bool' ? !!v : v
    }
    return record
  }
  return { spec, pack, unpack }
}
