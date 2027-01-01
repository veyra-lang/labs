export const physics3Limits = Object.freeze({ bodies: 512, pairs: 2048, joints: 64, events: 128 })
const ranges = {
  bodies: [2, 16384],
  pairs: [16, 131072],
  joints: [1, 8192],
  events: [1, 8192],
}

export function assemble(kernel, logic = '', options = {}) {
  if (typeof logic !== 'string') throw TypeError('Expected a Veyra source string.')
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw TypeError('Expected capacities.')
  for (const name of Object.keys(options))
    if (!Object.hasOwn(ranges, name)) throw RangeError('Unknown physics capacity ' + name + '.')
  const sizes = { ...physics3Limits, ...options }
  // A loose pile of mixed shapes needs about five pairs for each body.
  if (options.bodies !== undefined && options.pairs === undefined)
    sizes.pairs = Math.min(ranges.pairs[1], Math.max(64, options.bodies * 6))
  for (const [name, [min, max]] of Object.entries(ranges))
    if (!Number.isInteger(sizes[name]) || sizes[name] < min || sizes[name] > max)
      throw RangeError(name + ' must be an integer from ' + min + ' through ' + max + '.')
  sizes.table = 2 ** Math.max(6, Math.ceil(Math.log2(sizes.bodies * 2)))
  for (const [name, n] of Object.entries(sizes)) {
    const line = new RegExp('^const P3_' + name.toUpperCase() + ' = \\d+$', 'm')
    if (!line.test(kernel)) throw Error('Missing capacity ' + name + ' in the kernel.')
    kernel = kernel.replace(line, 'const P3_' + name.toUpperCase() + ' = ' + n)
  }
  return logic.trim() ? kernel.trimEnd() + '\n\n' + logic : kernel
}
