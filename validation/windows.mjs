// Vary alignment, history, alias distance and the placement of guards.
// Decode each compiler result in a fresh VM. Faults and partial writes are observable.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { createCompiler } from '../labs/compiler/browser.mjs'
import { instantiate } from '../labs/src/index.mjs'

const digest = b => createHash('sha256').update(b).digest('hex')
const bytes = read(process.argv[2] ?? 'veyra/build/veyra.wasm')
const previous = read(new URL('frozen/f5c1148/veyrac.wasm', import.meta.url))
assert.equal(digest(previous), '6aaf4d0fe8f410d01482b1dd36aebd0ef501fe28671f8c449f4cd02559501700')
const [old, current] = [previous, bytes].map(createCompiler)
const totals = {
  programs: 0,
  changed: 0,
  vector: 0,
  prefix: 0,
  select: 0,
  trials: 0,
  traps: 0,
  compiler: digest(bytes),
}
let state = 2114035
const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) | 0)
function invoke(vm, n) {
  try {
    return ['ok', vm.call('run', n)]
  } catch (err) {
    assert.ok(err instanceof WebAssembly.RuntimeError)
    return ['trap', err.code, err.index, err.length, err.left, err.right, err.line, err.column]
  }
}
function check(src) {
  const report = current.inspect(src).optimizations
  totals.programs++
  for (const [kind, key] of [
    ['i32x4-rows', 'vector'],
    ['i32x4-prefix', 'prefix'],
    ['branchless-choice', 'select'],
  ])
    if (report.some(item => item.kind === kind)) totals[key]++
  const before = Buffer.from(old.compile(src).bytes),
    after = Buffer.from(current.compile(src).bytes)
  if (!before.equals(after)) totals.changed++
  for (const checked of [false, true]) {
    const variants = [
      [current, false],
      [current, 'size'],
      [current, true],
      [old, true],
    ]
    const vms = variants.map(([cc, optimize]) =>
      instantiate(cc.compile(src, { metadata: true, checked, optimize })),
    )
    const memory = vms.map(vm => Buffer.from(vm.exports.memory.buffer))
    const words = new Int32Array(memory[0].buffer)
    const seeds = [
      0,
      -1,
      1,
      127,
      -2147483648,
      2147483647,
      rand(),
      rand(),
      rand(),
      rand(),
      rand(),
      rand(),
    ]
    for (const [round, n] of seeds.entries()) {
      if (round < 3) words.fill(n)
      else for (let i = 0; i < words.length; i++) words[i] = round === 3 ? i : rand()
      for (let i = 1; i < vms.length; i++) memory[0].copy(memory[i])
      const result = vms.map(vm => [invoke(vm, n), vm.exports.total.value, vm.exports.events.value])
      for (let i = 1; i < vms.length; i++) {
        const why = [checked, n, i, src].join(' ')
        assert.deepEqual(result[i], result[0], why)
        assert.ok(memory[0].equals(memory[i]), why)
      }
      totals.trials++
      if (result[0][0][0] === 'trap') totals.traps++
    }
  }
}
for (const width of [
  1, 4, 14, 15, 16, 17, 18, 19, 20, 21, 23, 31, 32, 33, 35, 37, 64, 67, 128, 131, 256,
]) {
  const n = width * 5
  const top =
    'buffer data: int[' +
    n +
    '] buffer out: int[' +
    n +
    '] buffer bytes: byte[' +
    n +
    ']\n' +
    'state total=0 state events=0\nfn hit(i:int)->int { events+=1 return data[i] }\n' +
    'pub fn run(seed:int)->int { var sum=seed\n'
  const run = code => check(top + code + '\ntotal=sum return out[' + (n - 1) + '] ^ out[0] ^ sum }')
  const loop = (body, first = 0, offset = 0, end = width) =>
    run(
      'for row in ' +
        first +
        '..5 { for x in ' +
        offset +
        '..' +
        end +
        ' { let i=row*' +
        width +
        '+x\n' +
        body +
        ' } }',
    )
  const above = 'i-' + width
  const next = 'x<' + (width - 1)
  for (const expr of [
    'min(out[p-(x>0 ? 1 : 0)],out[p+(' + next + ' ? 1 : 0)])',
    'out[p-int(x!=0)] ^ out[p+int(' + next + ')]',
    'out[p-(x<1 ? 0 : 1)] + out[p+(x==' + (width - 1) + ' ? 0 : 1)]',
    'data[i+(x<' + (width >> 1) + ' ? 0 : 1)]',
    'data[p+(x==0 ? -1 : 0)]',
    'data[i+(x<' + (width - 1) + ' ? 0 : 1)]',
    'out[p-(x>=1 ? 1 : seed)]',
    'out[p] * (seed|1)',
    'out[p]+out[p+int(x>0)]',
    'out[p+4] ^ data[p+3]',
    'out[i] ^ out[i-1]',
    'out[i+1]',
    'out[(row&1)*' + width + '+x]',
    'out[(i-1)&15]',
    'out[seed]',
    'out[p+int(x>0)]+hit(i)',
    'out[i-4] ^ out[i-8]',
    'out[0]+data[i]',
    'out[i] + 1',
  ])
    loop('let p=' + above + ' out[i]=' + expr, 1)
  for (const k of [0, 1, 2, 3, 4, 5, 7, 8, 15, 16]) {
    run('for x in 0..' + width + ' { let i=x+' + k + ' out[i]=out[i-' + k + '] + data[x] }')
  }
  for (const expr of [
    'row==0 ? seed : out[' + above + ']',
    'row!=0 ? out[' + above + '] : data[i]',
    'row==0 ? hit(i) : out[' + above + ']',
    'row==1 ? seed : out[' + above + ']',
    'row==0 ? seed : out[i-' + (width + 1) + ']',
    'row==0 ? data[seed] : out[' + above + ']',
    'row!=0 ? out[' + above + '] : out[i+1]',
    'row==0 ? seed : out[i-2]',
  ]) {
    loop('sum += bytes[i] out[i]=sum+(' + expr + ')')
    loop('sum -= data[i] out[i]=(' + expr + ') ^ sum', 0, 1)
  }
  loop('sum+=bytes[i] out[i]=sum')
  loop('let p=' + above + ' out[i]=out[p]+data[i] out[p]=seed', 1)
  loop('var a=i a+=1 out[i]=out[a]-data[i]')
  loop('let p=' + above + ' out[i]=out[p] events+=1', 1)
  loop('sum+=1 out[i]=sum+data[i] sum-=out[i]')
  loop('if x==seed {break} out[i]=data[i]+1')
  loop('let p=seed+i out[p]=bytes[i]')
  run('for x in 0..' + width + ' { out[x]=data[x-int(x>0)] + data[x+int(' + next + ')] }')
  run('for x in 0..' + width + ' { out[x]=data[x-int(x==0)] }')
  run('for x in 0..' + width + ' { out[x]=data[x+int(x==' + (width - 1) + ')] }')
  run(
    'for x in 0..' +
      width +
      ' { let i=bytes[x] if i==0 { sum=0 } else if i<seed { sum=1 } else { sum+=1 } }',
  )
  run(
    'for x in 0..' +
      width +
      ' { let i=bytes[x] if i==0 { sum=0 } else if i<seed { sum=hit(seed) } else { sum+=1 } }',
  )
  run(
    'var v=seed for x in 0..' +
      width +
      ' { let i=bytes[x] if i==0 { sum=0 v=seed } else if i<v { v=1 sum=v } else { sum+=1 } } events=v',
  )
  run(
    'for x in 0..' + width + ' { if seed<0 { let s=seed+1 sum=s } else { let s=seed-1 sum=s^x } }',
  )
}
assert.ok(
  totals.vector >= 80 && totals.changed >= 100 && totals.prefix >= 25 && totals.traps > 1000,
)
console.log(JSON.stringify(totals, null, 2))
