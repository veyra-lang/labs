export const navLimits = Object.freeze({ cells: 4096, fields: 2, blockers: 64, points: 256 })
const ranges = {
  cells: [4, 262144],
  fields: [1, 64],
  blockers: [1, 4096],
  points: [2, 4096],
}

export function assemble(kernel, logic = '', options = {}) {
  if (typeof logic !== 'string') throw TypeError('Expected a Veyra source string.')
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw TypeError('Expected capacities.')
  for (const name of Object.keys(options))
    if (!Object.hasOwn(ranges, name)) throw RangeError('Unknown navigation capacity ' + name + '.')
  const sizes = { ...navLimits, ...options }
  for (const [name, [min, max]] of Object.entries(ranges)) {
    if (!Number.isInteger(sizes[name]) || sizes[name] < min || sizes[name] > max)
      throw RangeError(name + ' must be an integer from ' + min + ' through ' + max + '.')
    const line = new RegExp('^const NV_' + name.toUpperCase() + ' = \\d+$', 'm')
    if (!line.test(kernel)) throw Error('Missing capacity ' + name + ' in the kernel.')
    kernel = kernel.replace(line, 'const NV_' + name.toUpperCase() + ' = ' + sizes[name])
  }
  return logic.trim() ? kernel.trimEnd() + '\n\n' + logic : kernel
}
