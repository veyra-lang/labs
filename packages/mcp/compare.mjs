import { load } from '@veyra-lang/veyra'
import { scalar } from './tools.mjs'
export { scalar }
function inspect(vm) {
  const values = new Map()
  for (const item of vm.manifest.globals) {
    if (item.name.startsWith('$')) continue
    values.set(item.name, { type: item.ty, read: () => vm.exports[item.name].value })
  }
  for (const name of Object.keys(vm.arrays)) {
    const array = vm.arrays[name]
    values.set(name, { type: array.constructor.name, array: true, read: () => vm.arrays[name] })
  }
  return values
}
function call(vm, entry, args) {
  const fn = vm.manifest.functions.find(f => f.name === entry)
  if (!fn) throw Error('Unknown public function ' + entry + '.')
  for (const [index, value] of args.entries()) {
    const item = fn.params[index]
    if (!item) throw TypeError('Too many arguments for ' + entry + '.')
    if (item.type === 'bool' ? typeof value !== 'boolean' : typeof value !== 'number')
      throw TypeError('Expected ' + item.type + ' for ' + item.name + '.')
    if (
      item.type === 'int' &&
      (!Number.isInteger(value) || value < -2147483648 || value > 2147483647)
    )
      throw RangeError('Use a signed 32-bit integer for ' + item.name + '.')
  }
  return vm.call(entry, ...args)
}

export function compare(input, limits) {
  const { entry, setup, inputs, fields } = input
  const build = (source, file) =>
    load(source, { file, debug: true, simd: false, maxBytes: limits.maxBytes, fuel: limits.budget })
  const original = build(input.original, 'original.vey'),
    proposed = build(input.proposed, 'proposed.vey')
  const a = inspect(original),
    b = inspect(proposed)
  const names = fields ?? Array.from(new Set([...a.keys(), ...b.keys()]))
  if (names.length > 512) throw RangeError('Select the fields relevant to this change.')
  const result = { ok: true, matched: true, checkedCalls: 0, observed: names.length, entry }
  let traffic = 0
  function difference(index, field, before, after, element) {
    return {
      ...result,
      matched: false,
      first: {
        index,
        phase: index === 0 ? 'initial' : 'call',
        args: index ? inputs[index - 1] : [],
        field,
        element,
        before: scalar(before),
        after: scalar(after),
      },
    }
  }
  for (const name of names) {
    if (!a.has(name) && !b.has(name)) throw TypeError('No such observed field: ' + name + '.')
    if (a.get(name)?.type !== b.get(name)?.type)
      return difference(0, name + '.type', a.get(name)?.type, b.get(name)?.type)
  }
  const f = vm => vm.manifest.functions.find(o => o.name === entry)
  if (!f(original) || !f(proposed))
    throw TypeError('The entry point must be public in both programs.')
  if (f(original).result !== f(proposed).result)
    return difference(0, 'return.type', f(original).result, f(proposed).result)
  for (let i = 0; i <= inputs.length; i++) {
    const name = i ? entry : setup
    if (name) {
      const params = i ? inputs[i - 1] : []
      const x = call(original, name, params),
        y = call(proposed, name, params)
      result.checkedCalls = i
      if (!Object.is(x, y)) return difference(i, 'return', x, y)
    }
    for (const key of names) {
      const left = a.get(key),
        right = b.get(key)
      const x = left.read(),
        y = right.read()
      if (!left.array) {
        if (!Object.is(x, y)) return difference(i, key, x, y)
      } else {
        if (x.length !== y.length) return difference(i, key + '.length', x.length, y.length)
        traffic += x.byteLength + y.byteLength
        if (traffic > 128 * 1024 * 1024)
          throw RangeError('Comparison scan exceeded 128 MiB. Choose fewer fields or steps.')
        for (let j = 0; j < x.length; j++)
          if (!Object.is(x[j], y[j])) return difference(i, key, x[j], y[j], j)
      }
    }
  }
  return result
}
