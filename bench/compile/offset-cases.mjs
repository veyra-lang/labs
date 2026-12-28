// Independent references for the two orientations, multiple offsets per
// group, scalar tails, a nonzero prefix and a nontrivial initial weight.
export function offsetCases(quick = false) {
  const cases = []
  for (const ty of ['real', 'double']) {
    const T = ty === 'real' ? Float32Array : Float64Array
    const literal = n =>
      String(n) + (Number.isInteger(n) ? '.0' : '') + (ty === 'real' ? '' : 'f64')
    const lanes = ty === 'real' ? 4 : 2
    for (const mode of ['lag', 'window', 'rows']) {
      const lengths = quick ? [lanes, 9] : [lanes, 3 + lanes, 8, 9, 13, 16, 19, 32]
      for (const rows of lengths)
        for (const swap of [true, false]) {
          const index = cases.length
          const base = (index + 1) % 5,
            stop = base + rows
          const samples = mode === 'lag' ? (rows > 9 ? stop + 64 : 193) : rows > 9 ? 32 : 51
          const stride = mode === 'rows' ? (index % 2 ? 7 : samples) : 1
          const first = mode === 'lag' ? 'lag' : '0'
          const shifted =
            mode === 'lag' ? 'i - lag' : mode === 'window' ? 'i + lag' : 'lag * ' + stride + ' + i'
          const same = swap && mode !== 'rows'
          const factorA = 'a[i]',
            factorB = (same ? 'a' : 'b') + '[' + shifted + ']'
          const seed = index % 3 ? 0.375 : 0
          const term = swap ? factorB + ' * ' + factorA : factorA + ' * ' + factorB
          const persistent = swap || rows % 2 === 0
          const source = `buffer a: ${ty}[${mode === 'window' && same ? stop - 1 + samples : samples}]
buffer b: ${ty}[${mode === 'lag' ? samples - base : (stop - 1) * stride + samples}]
buffer out: ${ty}[${stop + 1}]

pub fn run() -> ${ty} {
    var total = ${literal(0)}
    ${persistent ? 'var acc = ' + literal(0) : ''}
    for lag in ${base}..${stop} {
        ${persistent ? '' : 'var '}acc = ${literal(seed)}
        for i in ${first}..${samples} {
            acc += ${term}
        }
        out[lag] = acc
        total -= acc
    }
    return total${persistent ? ' + acc' : ''}
}`
          const round = ty === 'real' ? Math.fround : x => x
          function reference(
            { a, b, out },
            fold = (total, acc) => round(total - acc),
            store = true,
          ) {
            let total = 0,
              acc = 0
            for (let k = base; k < stop; k++) {
              acc = seed
              for (let i = mode === 'lag' ? k : 0; i < samples; i++) {
                const offset = mode === 'lag' ? i - k : k * stride + i
                const y = (same ? a : b)[offset]
                acc = round(acc + round(a[i] * y))
              }
              if (store) out[k] = acc
              total = fold(total, acc, round)
            }
            return persistent ? round(total + acc) : total
          }
          const kind =
            mode === 'rows' ? 'parallel-rows' : ty === 'real' ? 'f32x4-offsets' : 'f64x2-offsets'
          cases.push({ source, reference, kind, T, ty, mode })
        }
    }
  }
  return cases
}
// Further consumers of a completely rounded dot product. Half the variants
// expose the incoming buffer untouched, the others must store every row.
export function foldedCases(quick = false) {
  const cases = [
    ['total += acc', (t, x, r) => r(t + x)],
    ['total -= acc * acc', (t, x, r) => r(t - r(x * x))],
    ['total = max(total, acc)', (t, x) => Math.max(t, x)],
    ['total = min(acc, total)', (t, x) => Math.min(x, t)],
    ['total = sqr(acc) - total', (t, x, r) => r(r(x * x) - t)],
    ['total = total + acc * acc', (t, x, r) => r(t + r(x * x))],
  ]
  return offsetCases(quick).flatMap(input =>
    cases.map(([line, fold], i) => {
      const store = i % 2 !== 0
      const base = store ? input.source : input.source.replace('out[lag] = acc', '')
      return {
        ...input,
        source: base.replace('total -= acc', line),
        reference: sample => input.reference(sample, fold, store),
      }
    }),
  )
}

export function supply(a, round, salt) {
  let state = round * 167 + salt
  for (let i = 0; i < a.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) | 0
    const exponent = ((state >>> 22) % 65) - 32
    a[i] =
      round === 0
        ? 0
        : round === 1
          ? -0
          : round === 2
            ? ((i % 4) - 1) * 2 ** -65
            : round === 3
              ? (i % 3 ? -1 : 1) * 2 ** 30 + (i % 7)
              : state * 2 ** (exponent - 30)
  }
}
