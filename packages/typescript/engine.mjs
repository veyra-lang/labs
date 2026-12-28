import { instantiate } from '@veyra-lang/veyra'
const encoder = new TextEncoder(),
  decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const labels = ['number', 'string', 'boolean', 'void', 'null', 'undefined']
function typeName(mask) {
  if (mask === 193) return 'Float32Array'
  if (mask === 321) return 'Float64Array'
  if (mask === 449) return 'Uint8Array'
  if (mask === 577) return 'Int32Array'
  if (mask === 705) return 'Uint32Array'
  if (mask === 833) return 'Uint16Array'
  if (mask === 961) return 'Int16Array'
  if (mask === 1089) return 'Uint8ClampedArray'
  if (mask === 1217) return 'Int8Array'
  const base = labels.filter((_, i) => mask & (1 << i)).join(' | ')
  if (!(mask & 64)) return base
  return base.includes(' | ') ? '(' + base + ')[]' : base + '[]'
}
const messages = {
  2300: 'Duplicate type alias.',
  1002: 'Unterminated string literal.',
  1010: 'Unterminated block comment.',
  1108: 'Return outside a function.',
  1124: 'Expected exponent digits.',
  1125: 'Expected a hexadecimal digit in this escape.',
  1198: 'Unicode code points must be in the range U+0000 to U+10FFFF.',
  1345: 'A void expression cannot be tested for truthiness.',
  1487: 'Octal escapes are not valid in a module. Use a hexadecimal escape.',
  1488: 'Invalid decimal escape in a string.',
  2339: 'Unknown property.',
  2349: 'Value is not callable.',
  2362: 'Expected a numeric operand.',
  2365: 'Operator cannot be applied to these types.',
  2366: 'This function can finish without returning a value.',
  2367: 'These two literal types have no overlap.',
  2448: 'Block-scoped variable used before its declaration.',
  2451: 'Duplicate block-scoped name.',
  2538: 'Invalid array index type.',
  2554: 'Incorrect argument count.',
  2588: 'Cannot assign to a constant.',
  90001: 'This construct needs the project TypeScript compiler.',
}

export function createFrontend(bytes) {
  const vm = instantiate(bytes),
    a = vm.arrays,
    e = vm.exports
  function input(source, fn) {
    if (!source.isWellFormed())
      return {
        code: 90001,
        reason: 'A lone UTF-16 surrogate cannot be represented in UTF-8.',
        offset: 0,
      }
    const n = encoder.encodeInto(source, a.source)
    if (n.read < source.length)
      return { code: 90001, reason: 'Module exceeds the 256 KiB fast-path limit.', offset: 0 }
    e.$fuel.value = 12000000
    try {
      fn(n.written)
    } catch (err) {
      if (!(err instanceof WebAssembly.RuntimeError)) throw err
      return { code: 90001, reason: 'Frontend budget reached.', offset: 0 }
    }
    const code = e.error.value
    if (code) {
      const offset = decoder.decode(a.source.subarray(0, e.location.value)).length
      const reason =
        code === 2322
          ? `Type '${typeName(e.actual.value)}' is not assignable to '${typeName(e.wanted.value)}'.`
          : messages[code]
      return { code, reason, offset }
    }
    return { code: 0, length: n.written }
  }
  function check(source, file = 'input.ts', { readable = false } = {}) {
    const result = input(source, e.check)
    if (result.code) {
      const before = source.slice(0, result.offset)
      const lines = before.split(/\r\n?|\n|\u2028|\u2029/)
      const diagnostic = {
        file,
        ...result,
        line: lines.length,
        column: lines.at(-1).length + 1,
      }
      return { ok: false, engine: 'veyra', unsupported: result.code === 90001, diagnostic }
    }
    const positioned = decoder.decode(a.output.subarray(0, result.length))
    let code = positioned
    if (readable && e.erased.value) {
      e.$fuel.value = 12000000
      const length = e.readable(result.length)
      if (length < 0) throw Error('The TypeScript output is not available.')
      code = decoder.decode(a.output.subarray(0, length)).replace(/^(?:[ \t]*[\r\n])+/, '')
    }
    return {
      ok: true,
      engine: 'veyra',
      code,
      ...(readable ? { positioned } : {}),
      tokens: e.total.value,
      erased: e.erased.value,
    }
  }
  function scan(source) {
    const res = input(source, e.scan)
    if (res.code) return { ok: false, ...res }
    const tokens = []
    const n = e.total.value
    let j = 0,
      k = 0
    // Transfer only boundaries; preserve JS UTF-16 offsets even after Cyrillic comments.
    for (let i = 0; i < n; i++) {
      const left = a['token.start'][i],
        right = a['token.end'][i]
      k += decoder.decode(a.source.subarray(j, left)).length
      const text = decoder.decode(a.source.subarray(left, right))
      tokens.push({ text, start: k, end: k + text.length, kind: a['token.kind'][i] })
      k += text.length
      j = right
    }
    return { ok: true, tokens, marks: Array.from(a.marks.subarray(0, e.marked.value)) }
  }
  return { check, scan, memory: e.memory.buffer.byteLength }
}
