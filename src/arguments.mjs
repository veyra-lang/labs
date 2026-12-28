// Contract errors happen before guest code starts. A mistaken host call
// must not discard a valid live edit.
export class CallArgumentError extends TypeError {}
export function prepareCall(name, args, fn, arity) {
  for (let i = 0; i < args.length; i++) {
    const value = args[i]
    if (value !== undefined && typeof value !== 'number' && typeof value !== 'boolean')
      throw new CallArgumentError(
        'Expected a number or boolean for argument ' + (i + 1) + ' of ' + name + '.',
      )
  }
  if (!fn) {
    // Even when the custom section is stripped, Wasm still knows the
    // number of parameters. It cannot supply Veyra's missing defaults.
    if (args.length !== arity || args.includes(undefined)) {
      const provided =
        args.length === arity ? args.filter(x => x !== undefined).length : args.length
      throw new CallArgumentError(
        'Expected ' +
          arity +
          ' explicit argument' +
          (arity === 1 ? '' : 's') +
          ' for ' +
          name +
          ', received ' +
          provided +
          '. To retain defaults, use veyrac build --metadata or veyra build without --strip.',
      )
    }
    return
  }
  if (args.length > fn.params.length) throw new CallArgumentError('Too many arguments.')
  for (let i = 0; i < fn.params.length; i++) {
    const p = fn.params[i]
    if (args[i] !== undefined) continue
    if (p.default === undefined) throw new CallArgumentError('Missing argument ' + p.name + '.')
    args[i] = p.default
  }
}

// A textual host should reject invalid numbers before the WebAssembly JS API
// can silently truncate or wrap them. Stripped Wasm has no parameter metadata.
export function parseArguments(manifest, name, values) {
  const params = manifest?.functions.find(f => f.name === name)?.params
  return values.map((n, i) => {
    const type = params?.[i]?.type
    if (type === 'int' || type === 'bool') {
      if (n === 'true' || n === 'false') return +(n === 'true')
      if (!/^[+-]?\d+$/.test(n) || Number(n) < -2147483648 || Number(n) > 2147483647)
        throw Error('Expected a signed 32-bit integer, got ' + n)
    } else if (!type && (n === 'true' || n === 'false')) return +(n === 'true')
    const value = Number(n)
    if (
      !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(n) ||
      !Number.isFinite(value) ||
      (type === 'real' && !Number.isFinite(Math.fround(value)))
    )
      throw Error('Expected a finite decimal value, got ' + n)
    return value
  })
}
