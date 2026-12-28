export function run(veyra, rust, inputs, { rounds = 20, ms = 5 } = {}) {
  const vy = new WebAssembly.Instance(new WebAssembly.Module(veyra)).exports
  const rs = new WebAssembly.Instance(new WebAssembly.Module(rust)).exports
  const a = new Int32Array(vy.memory.buffer, 0, 4096)
  const b = new Int32Array(rs.memory.buffer, rs.input(), 4096)
  const entries = [
    ['Veyra', vy.scan],
    ['Rust · same loop', rs.scan],
    ['Rust · count_ones', rs.idiom],
    ['Rust · SIMD', rs.packed],
    ['Rust · SIMD, unrolled', rs.unrolled],
  ]
  let expected
  for (const sample of inputs) {
    if (sample.words.length !== 4096) throw Error('Expected 4,096 words.')
    a.set(sample.words)
    b.set(sample.words)
    expected = sample.expected
    for (const [name, fn] of entries)
      if (fn() !== expected) throw Error(name + ' returned an incorrect bit count.')
  }
  const timed = (fn, n) => {
    let x = 0
    const t = performance.now()
    for (let i = 0; i < n; i++) x = fn()
    const delta = performance.now() - t
    if (x !== expected) throw Error('A timed result differed from the reference.')
    return delta
  }
  for (const [, fn] of entries) timed(fn, 400)
  const rows = entries.map(([name, fn]) => {
    let n = 1
    while (n < 65536 && timed(fn, n) < ms * 0.3) n *= 2
    const calls = Math.min(
      131072,
      Math.max(1, Math.round((ms * n) / Math.max(0.001, timed(fn, n)))),
    )
    timed(fn, calls)
    return { name, calls, samples: [] }
  })
  for (let round = 0; round < rounds; round++) {
    for (let j = 0; j < rows.length; j++) {
      const i = (round + j) % rows.length
      const { calls, samples } = rows[i]
      samples.push((timed(entries[i][1], calls) * 1e6) / calls)
    }
  }
  for (const row of rows) {
    const sample = row.samples.slice().sort((x, y) => x - y)
    row.median = (sample[Math.floor((sample.length - 1) / 2)] + sample[sample.length >> 1]) * 0.5
    row.q1 = sample[Math.floor(sample.length / 4)]
    row.q3 = sample[Math.floor((sample.length * 3) / 4)]
  }
  return { expected, rounds, ms, rows }
}

export function fixtures(atlas) {
  const cases = atlas.map(f => ({ words: f.a, expected: f.results[10] }))
  const extra = [
    Array(4096).fill(-1),
    Array.from({ length: 4096 }, (_, i) => Math.imul(i + 3, -145360093)),
    Array.from({ length: 4096 }, (_, i) => 1 << (i % 32)),
  ]
  for (const words of extra) {
    const expected = words.reduce(
      (n, value) => n + [...(value >>> 0).toString(2)].filter(x => x === '1').length,
      0,
    )
    cases.unshift({ words, expected })
  }
  return cases
}
