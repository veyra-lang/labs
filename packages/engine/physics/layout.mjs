export const physicsLimits = Object.freeze({ particles: 96, joints: 192, contacts: 256 })
const ranges = { particles: [2, 1024], joints: [1, 2048], contacts: [1, 4096] }

export function assemble(kernel, logic = '', options = {}) {
  if (typeof logic !== 'string') throw TypeError('Expected a Veyra source string.')
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw TypeError('Expected capacities.')
  for (const name of Object.keys(options)) {
    if (!Object.hasOwn(ranges, name)) throw RangeError('Unknown physics capacity ' + name + '.')
    const [min, max] = ranges[name]
    const n = options[name]
    if (!Number.isInteger(n) || n < min || n > max)
      throw RangeError(name + ' must be from ' + min + ' through ' + max + '.')
    const line = 'const P2_' + name.toUpperCase() + ' = '
    const expected = line + physicsLimits[name] + '\n'
    if (!kernel.includes(expected)) throw Error('Missing capacity declaration ' + line)
    kernel = kernel.replace(expected, line + n + '\n')
  }
  return logic.trim() ? kernel.trimEnd() + '\n\n' + logic : kernel
}
