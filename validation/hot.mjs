// Compare the Wasm inliner with unoptimized code including partial writes on traps.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createCompiler } from '../labs/compiler/browser.mjs'
const cc = createCompiler(readFileSync(process.argv[2] ?? 'veyra/build/veyra.wasm'))
const tests = [
  [
    'nested',
    `var i = 0
    var total = 1
    while i < size {
      i += 1
      if i == 3 { continue }
      if i == 9 { break }
      total += a[start + i]
      b[(start + i) & 15] = total
    }
    return total`,
  ],
  [
    'early',
    `var i = 0
    while i < size {
        if i == 4 { return a[start + i] }
        b[(i + 5) & 15] += 2
        i += 1
    }
    return i + start`,
  ],
  [
    'twoloops',
    `var total = 2
    for i in 0..size {
      for j in 0..size {
          if j == 3 { break }
          total += a[start + j]
      }
      b[i & 15] += total
    }
    return total`,
  ],
  [
    'div',
    `var total = 1
    for i in 0..size {
        b[i & 15] += 33
        total += 700 / (start - i)
    }
    return total`,
  ],
  [
    'overflow',
    `var total = 42
    for i in 0..size {
        b[i & 15] = total
        total *= 500000
    }
    return total`,
  ],
  [
    'reset',
    `var k = 0
    var total = 0
    while k < size {
       total += start + k
       k += 1
    }
    return total`,
  ],
]
let count = 0,
  trap = 0
function execute(e, start, size) {
  const mem = new Int32Array(e.memory.buffer)
  mem.fill(0)
  for (let k = 0; k < 16; k++) mem[k] = k * 97 - 7
  try {
    return [e.run(start, size), Buffer.from(mem.buffer).toString('base64')]
  } catch (err) {
    if (!(err instanceof WebAssembly.RuntimeError)) throw err
    trap++
    return [err.message, Buffer.from(mem.buffer).toString('base64')]
  }
}
for (const [name, body] of tests) {
  const source = `buffer a: int[16]
buffer b: int[16]
fn leaf(start: int, size: int) -> int {
 ${body}
}
fn middle(start: int, size: int) -> int {
 return 7 + leaf(start, size)
}
pub fn run(start: int, size: int) -> int {
 var sum = 0
 for row in 0..3 {
   for col in 0..2 {
      sum += middle(start + row, size - col)
      b[0] += 1
   }
 }
 return sum
}`

  const opt = cc
    .inspect(source)
    .optimizations.filter(v => v.kind === 'inlined-call')
    .map(v => v.fn)
  console.log(name, opt)
  for (const opts of [{}, { checked: true }, { budget: 75 }, { optimize: 'size' }]) {
    const build = (compiler, options) =>
      new WebAssembly.Instance(new WebAssembly.Module(compiler.compile(source, options).bytes))
        .exports
    const a = build(cc, opts.budget ? opts : { ...opts, optimize: false }),
      b = build(cc, opts)
    for (const start of [-3, -1, 0, 1, 4, 8, 12, 14, 15, 16, 2147483647, -2147483648]) {
      for (const size of [-2, 0, 1, 2, 3, 4, 5, 7, 10]) {
        assert.deepEqual(
          execute(a, start, size),
          execute(b, start, size),
          [name, start, size, JSON.stringify(opts)].join(' '),
        )
        count++
      }
    }
  }
}
console.log({ count, trap: trap / 2 })

const source = readFileSync('labs/bench/heldout/second/suite.vey', 'utf8')
const engines = [false, true].map(
  optimize =>
    new WebAssembly.Instance(
      new WebAssembly.Module(cc.compile(source, { optimize, metadata: true }).bytes),
    ).exports,
)
count = 0
let state = 0x9abcde
const random = () => (state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0)
for (let seed = 0; seed < 64; seed++) {
  const mem = new Int32Array(engines[0].memory.buffer)
  const reals = new Float32Array(mem.buffer)
  for (let i = 0; i < mem.length; i++) mem[i] = random()
  for (let i = 0; i < 16384; i++) {
    if (seed < 5) mem[i] = [0, -1, i, i % 2, -i][seed]
    reals[65536 + i] = seed === 4 ? i * 0.01 : (random() & 65535) / 2048
    reals[81920 + i] = seed === 4 ? -i * 0.01 : (random() & 65535) / 2048
  }
  new Int32Array(engines[1].memory.buffer).set(mem)
  for (const i of [0, 5, 8, 9]) {
    const out = engines.map(e => e['task' + i]())
    assert.equal(out[0], out[1])
    assert.ok(
      Buffer.from(mem.buffer).equals(Buffer.from(engines[1].memory.buffer)),
      [seed, i].join('/'),
    )
    count++
  }
}
console.log('matched memory and return', count)
