export function bigInteger(vm, name) {
  const binding = vm.manifest?.big?.find(v => v.name === name)
  if (!binding) throw RangeError('Unknown Veyra big integer ' + name)
  const current = () => {
    const data = vm.arrays._wide_data
    const active = vm.arrays._wide_live[binding.index]
    if (active > 1) throw RangeError('Invalid big integer bank')
    const p = binding.offset + active * binding.span,
      n = data[p]
    if (Math.abs(n) >= binding.span) throw RangeError('Invalid big integer length')
    return { p, n, data }
  }
  function string() {
    const { p, n, data } = current()
    if (!n) return '0'
    let text = n < 0 ? '-' : ''
    for (let i = Math.abs(n); i > 0; i--) {
      const v = data[p + i]
      if (v < 0 || v >= 10000 || (!v && i === Math.abs(n)))
        throw RangeError('Invalid big integer digit group')
      text += String(v).padStart(i === Math.abs(n) ? 1 : 4, '0')
    }
    return text
  }
  return {
    capacity: binding.precision,
    string,
    value: () => BigInt(string()),
    replace(value) {
      if (!['bigint', 'string'].includes(typeof value) || !/^[-]?\d+$/.test(String(value)))
        throw TypeError('Expected an integer string or bigint.')
      const text = String(value),
        negative = text.startsWith('-')
      const digits = text.replace(/^-/, '').replace(/^0+(?=\d)/, '')
      if (digits.length > binding.precision) throw RangeError('Too many digits for ' + name)
      const { data } = current()
      const bank = 1 - vm.arrays._wide_live[binding.index],
        base = binding.offset + bank * binding.span
      let size = 0
      for (let i = digits.length; i > 0; i -= 4)
        data[base + ++size] = Number(digits.slice(Math.max(0, i - 4), i))
      data[base] = digits === '0' ? 0 : negative ? -size : size
      vm.arrays._wide_live[binding.index] = bank
    },
  }
}
