// A changed-column store can defer the commit, never a bounds fault.
// Compare all memory and observable state after calls, including after traps.
import { createCompiler } from '../labs/compiler/browser.mjs'
import { instantiate } from '../labs/src/index.mjs'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const previous = read(new URL('./frozen/5fc155b/veyrac.wasm', import.meta.url))
assert.equal(
  createHash('sha256').update(previous).digest('hex'),
  '8e63d16caae618f34712c904e86285883f84953db14ba7bde49982a98cb92ef7',
)
const current = read(process.argv[2] ?? 'veyra/build/veyra.wasm')
const [prior, compiler] = [previous, current].map(createCompiler)
const programs = []
let seed = 907001
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed
}
for (const length of [1, 3, 16, 33, 89, 1025]) {
  for (const declared of ['buffer', 'field']) {
    const prefix =
      'struct Point { a:int, b:int, x:real, y:real, w:double }\n' +
      declared +
      ' points: Point[' +
      length +
      ']\nstate calls = 0\n'
    const create = (body, comment = '') =>
      programs.push(prefix + comment + '\npub fn update(i:int,j:int){ ' + body + ' }')
    for (const op of ['+', '-', '*', '&', '|', '^', '+%', '*%']) {
      create('points[i] = Point(..points[i], a: points[i].a ' + op + ' points[j].b)')
    }
    create('points[i] = Point(..points[i], a: points[j].b)')
    create('points[i] = Point(..points[i], a: points[i].b, b: points[j].a)')
    create(
      'points[i] = Point(a:points[i].a, b:points[i].b, x:points[i].x, y:points[i].y, w: min(points[i].w, points[j].w))',
    )
    create('points[i] = Point(..points[j], b: points[i].a +% 1)')
    create(
      'points[i] = Point(..points[i], a: replace(j))',
      'fn replace(k:int)->int { calls+=1 points[k].b=5 return 9 }',
    )
    create(
      'points[i] = match choose(j) { 0=>Point(..points[i], w:points[i].w*2.0), _=>Point(..points[i], b:points[j].b) }',
      'fn choose(k:int)->int { calls+=1 points[k].a=0 return k }',
    )
    create(
      'each p in points { p = match p.a & 3 { 0=>Point(..p,a:p.a + i),1=>Point(..p,b:p.b-j),2=>Point(..p,x:p.x+p.y),_=>Point(..p,w:p.w*2.0) } }',
    )
    create('each p in points { p = Point(..p, y:p.y + points[j].x) }')
    create('each p in points { p = Point(..p, a:max(p.a,p.b)) }')
    create('each p in points { p = Point(..p, x:p.y-p.x) }')
  }
}
let trials = 0,
  traps = 0,
  smaller = 0,
  same = 0,
  larger = 0,
  totalBefore = 0,
  totalNow = 0
const invoke = (vm, i, j) => {
  try {
    vm.call('update', i, j)
    return null
  } catch (e) {
    assert.ok(e instanceof WebAssembly.RuntimeError)
    return [e.code, e.index, e.buffer, e.left, e.right, e.line, e.column]
  }
}
for (const [pos, source] of programs.entries()) {
  const length = Number(source.match(/Point\[(\d+)\]/)[1])
  const before = prior.compile(source).bytes,
    after = compiler.compile(source).bytes
  totalBefore += before.length
  totalNow += after.length
  if (before.length === after.length) same++
  else if (before.length > after.length) smaller++
  else larger++
  for (const checked of [false, true]) {
    const machines = [
      [prior, true],
      [compiler, false],
      [compiler, true],
    ].map(([cc, optimize]) =>
      instantiate(cc.compile(source, { metadata: true, checked, optimize })),
    )
    const values = [0, length - 1, -1, length, -2147483648, 2147483647, Math.floor(length / 2)]
    for (let n = 0; n < 48; n++) {
      const i = n < values.length ? values[n] : random() % length
      const j = n === 0 ? 0 : n < 2 * values.length ? values[n % values.length] : random() % length
      const rows = machines[0].arrays
      for (let k = 0; k < length; k++) {
        rows['points.a'][k] = random() | 0
        rows['points.b'][k] = random() | 0
        rows['points.x'][k] = (random() | 0) / 127
        rows['points.y'][k] = (random() | 0) / 33
        rows['points.w'][k] = (random() | 0) / 11
      }
      const memory = machines.map(vm => Buffer.from(vm.exports.memory.buffer))
      for (const block of memory.slice(1)) memory[0].copy(block)
      const results = machines.map(vm => invoke(vm, i, j))
      for (const [k, result] of results.entries()) {
        assert.deepEqual(result, results[0], [pos, k, checked, i, j, source].join(' '))
        assert.equal(machines[k].exports.calls.value, machines[0].exports.calls.value)
        assert.ok(memory[0].equals(memory[k]), [pos, k, checked, i, j, source].join(' '))
      }
      trials++
      if (results[0]) traps++
    }
  }
}
const rowSource = read(new URL('./speed/rows.vey', import.meta.url), 'utf8')
const [header, copy, manual] = rowSource.split(/pub fn (?:recordStep|columnStep)/)
const emit = (cc, body) => Buffer.from(cc.compile(header + 'pub fn apply' + body).bytes)
const from = emit(prior, copy),
  to = emit(compiler, copy)
assert.ok(to.equals(emit(compiler, manual)))
console.log(
  JSON.stringify(
    {
      programs: programs.length,
      trials,
      traps,
      bytes: { totalBefore, totalNow, smaller, same, larger },
      single: {
        before: from.length,
        after: to.length,
        manual: emit(compiler, manual).length,
        identical: true,
      },
      current: createHash('sha256').update(current).digest('hex'),
    },
    null,
    2,
  ),
)
