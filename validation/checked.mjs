// Run from the workspace root after building both compilers (see AUDIT.md).
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createCompiler } from '../labs/compiler/browser.mjs'
const read = p => readFileSync(p, 'utf8')
const baseline = createCompiler(readFileSync(process.argv[2] || 'veyra/build/baseline/veyra.wasm'))
const compiler = createCompiler(readFileSync(process.argv[3] || 'veyra/build/veyra.wasm'))
const counters = {
  compared: 0,
  oldBytes: 0,
  newBytes: 0,
  identical: 0,
  lengthsOnly: 0,
  otherChanges: [],
  programs: 0,
  calls: 0,
  traps: 0,
  optimized: 0,
}
// Compare section payloads and code bodies. Only the outer length of
// each section, the code count and individual body lengths are ignored.
// Keep the section ID, ordering, instruction bytes and all other data.
function payloads(bytes) {
  assert.ok(WebAssembly.validate(bytes))
  let pos = 8
  const byte = () => {
    assert.ok(pos < bytes.length)
    return bytes[pos++]
  }
  const u32 = () => {
    let value = 0
    for (let i = 0; i < 5; i++) {
      const next = byte()
      value += (next & 127) * 2 ** (i * 7)
      if (!(next & 128)) return value
    }
    throw Error('Unterminated length')
  }
  const get = end => {
    assert.ok(pos <= end && end <= bytes.length)
    const s = Buffer.from(bytes.subarray(pos, end)).toString('base64')
    pos = end
    return s
  }
  const sections = []
  while (pos < bytes.length) {
    const tag = byte(),
      len = u32(),
      end = pos + len
    if (tag === 10) {
      const bodies = []
      for (let i = u32(); i > 0; i--) {
        const length = u32()
        bodies.push(get(pos + length))
      }
      assert.equal(pos, end)
      sections.push([tag, bodies])
    } else sections.push([tag, get(end)])
  }
  return JSON.stringify(sections)
}
for (const folder of [
  'veyra/tests',
  'veyra/examples',
  'veyra/examples/tour',
  'veyra/examples/ten',
]) {
  for (const file of readdirSync(folder)
    .filter(x => x.endsWith('.vey'))
    .sort()) {
    const path = folder + '/' + file
    const source = read(path)
    let old
    try {
      old = baseline.compile(source, { metadata: false }).bytes
    } catch {
      continue
    }
    const current = compiler.compile(source, { metadata: false }).bytes
    counters.oldBytes += old.length
    counters.newBytes += current.length
    if (Buffer.from(old).equals(current)) counters.identical++
    else if (payloads(old) === payloads(current)) counters.lengthsOnly++
    else counters.otherChanges.push(path)
    counters.compared++
  }
}
let seed = 0x12546f86
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0
  return seed
}
const edge = [
  -2147483648, -2147483647, -65536, -1, 0, 1, 2, 7, 8, 15, 16, 31, 32, 46341, 65535, 2147483646,
  2147483647,
]
const ops = ['+', '-', '*', '+%', '-%', '*%', '>>', '<<', '>>>', '^', '&', '|', '/', '%']
function build(expr, shape) {
  const helpers = 'fn late(a:int, b:int) -> int = ' + expr + '\n'
  const entry = `pub fn run(x: int, y: int) -> int {
  let index = x & 31
  cells[index] = x
  var result = 0
  for i in 0..8 {
    let a = x +% i
    let b = y -% i
    let v = ${shape === 1 ? 'late(a,b)' : '(' + expr + ')'}
    if v < 0 { result +%= v } else { result ^= v }
    cells[i] = result
  }
  if (x & 7) == 0 { result += cells[y] }
  return result
}\n`
  return 'buffer cells: int[32]\n' + (shape === 1 ? entry + helpers : helpers + entry)
}
function make(source, optimize) {
  const bytes = compiler.compile(source, { metadata: true, checked: true, optimize }).bytes
  const mod = new WebAssembly.Module(bytes)
  const e = new WebAssembly.Instance(mod).exports
  const manifest = JSON.parse(
    new TextDecoder().decode(WebAssembly.Module.customSections(mod, 'veyra')[0]),
  )
  return { e, bytes, manifest, data: Buffer.from(e.memory.buffer) }
}
function call({ e, manifest }, x, y) {
  e.$runtimeFault.value = e.$integerFault.value = 0
  try {
    return e.run(x, y)
  } catch (err) {
    if (!(err instanceof WebAssembly.RuntimeError)) throw err
    const f =
      manifest.integerFaults?.[e.$integerFault.value - 1] ??
      manifest.runtimeFaults?.[e.$runtimeFault.value - 1]
    assert.ok(f, 'A trap with no site at ' + x + ', ' + y)
    return [
      f.code ?? f.operation,
      f.file,
      f.line,
      f.column,
      e.$faultLeft.value,
      e.$faultRight.value,
    ].join('/')
  }
}
for (let i = 0; i < 112; ++i) {
  const expr =
    '(a ' +
    ops[i % ops.length] +
    ' b) ' +
    ops[(i * 5 + Math.floor(i / ops.length)) % ops.length] +
    ' (b +% 3)'
  const source = build(expr, i % 2)
  const plain = make(source, false)
  const fast = make(source, true)
  if (fast.bytes.length !== plain.bytes.length) counters.optimized++
  counters.programs++
  for (let j = 0; j < 512; j++) {
    const x = j < 289 ? edge[j % 17] : random(),
      y = j < 289 ? edge[Math.floor(j / 17)] : random()
    const a = call(plain, x, y),
      b = call(fast, x, y)
    const detail = JSON.stringify({ expr, i, j, x, y, a, b })
    assert.equal(a, b, detail)
    assert.ok(fast.data.equals(plain.data), detail)
    counters.calls++
    if (typeof a === 'string') counters.traps++
  }
}
assert.ok(counters.optimized > 0)
console.log(JSON.stringify(counters, null, 2))
