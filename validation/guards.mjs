// Differential checks for arm masks, update proofs, alias distances and
// batched arithmetic. Written independently of the compiler's host tests.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { createCompiler } from '../labs/compiler/browser.mjs'
import { instantiate } from '../labs/src/index.mjs'

const hash = b => createHash('sha256').update(b).digest('hex')
const latest = read(process.argv[2] ?? 'veyra/build/veyra.wasm')
const baseline = read(new URL('frozen/4d7a5ed/veyrac.wasm', import.meta.url))
assert.equal(hash(baseline), 'e4806be1513451da05d6d77272cf708f46d7c0061f873a8033c4d0d7d1bc5cc1')
const old = createCompiler(baseline),
  current = createCompiler(latest)
const result = {
  compiler: hash(latest),
  programs: 0,
  calls: 0,
  traps: 0,
  differentModules: 0,
  byCategory: {},
}
let state = 3158035
function rand() {
  state ^= state << 13
  state ^= state >>> 17
  state ^= state << 5
  return state | 0
}
const pool = [
  0, 1, -1, -32768, 32767, 32768, 46341, 1048575, -1048576, 2147483647, -2147483648, 129,
]
function attempt(vm, seed) {
  try {
    return ['return', vm.call('run', seed)]
  } catch (e) {
    assert.ok(e instanceof WebAssembly.RuntimeError)
    return ['trap', e.code, e.line, e.column, e.left, e.right, e.index, e.length, e.operation]
  }
}
const programs = new Set()
function compare(group, body) {
  const src =
    'buffer a: int[256]\nbuffer b: int[256]\nbuffer out: int[256]\nbuffer t: byte[256]\nstate seen=0\nfn effect(n:int)->int {seen+%=1 return n}\npub fn run(seed:int)->int {\n' +
    body +
    '\n}'
  if (programs.has(src)) return
  programs.add(src)
  result.programs++
  result.byCategory[group] = (result.byCategory[group] ?? 0) + 1
  for (const checked of [false, true]) {
    const configs = [
      [current, false],
      [old, false],
      [current, 'size'],
      [current, true],
    ]
    let programs
    try {
      programs = configs.map(([c, optimize]) =>
        c.compile(src, { optimize, checked, metadata: true }),
      )
    } catch (e) {
      console.error(src)
      throw e
    }
    const vms = programs.map(p => instantiate(p))
    if (!Buffer.from(programs[0].bytes).equals(programs.at(-1).bytes)) result.differentModules++
    for (const [id, seed] of [
      0,
      1,
      -1,
      2147483647,
      -2147483648,
      rand(),
      rand(),
      rand(),
      rand(),
    ].entries()) {
      const base = vms[0].arrays
      for (let i = 0; i < 256; i++) {
        const word = () =>
          id < 3
            ? (i % 17) - 8
            : id < 5
              ? (rand() & 65535) - 32768
              : id === 5
                ? pool[(rand() >>> 0) % pool.length]
                : id === 6
                  ? rand() & 1048575
                  : id === 7
                    ? rand()
                    : seed
        base.a[i] = word()
        base.b[i] = word()
        base.out[i] = word()
        base.t[i] = id < 4 ? (i / (1 + id * 7)) | 0 : rand() >>> 24
      }
      if (id === 3 || id === 4) base.a[((rand() >>> 0) % 125) + 2] = seed
      const data = vms.map(vm => Buffer.from(vm.exports.memory.buffer))
      for (let j = 1; j < data.length; j++) data[0].copy(data[j])
      const actual = vms.map(vm => {
        vm.exports.seen.value = 0
        return [attempt(vm, seed), vm.exports.seen.value]
      })
      for (let j = 1; j < actual.length; j++) {
        const label = [group, checked, id, seed, j, src].join(' ')
        assert.deepEqual(actual[j], actual[0], label)
        if (!data[j].equals(data[0])) {
          const first = data[j].findIndex((v, k) => v !== data[0][k])
          assert.fail(label + ' first changed byte ' + first)
        }
      }
      result.calls++
      if (actual[0][0][0] === 'trap') result.traps++
    }
  }
}
for (const end of [7, 8, 15, 16, 17, 19, 31, 32, 33, 62, 65, 66, 67, 69, 97, 127, 128, 129]) {
  const inner = body => 'for i in 1..' + end + ' { ' + body + ' }'
  for (const rhs of [
    'a[i]*b[i]+a[i]-b[i]',
    '(a[i] - b[i]) * (b[i]+a[i])',
    '(a[i] * 2 - b[i]) + abs(a[i])',
    '(a[i] -% b[i]) * 2 + abs(b[i])',
    '2*a[i]+b[i]*2+1',
    'a[i]*%b[i] - (a[i] + b[i])',
    'abs(a[i] - b[i]) + abs(b[i] - a[i+1])',
    '(a[i]-b[i]) * 2 + (a[i+1]-b[i-1]) * 3',
    '(b[i] & 31) * a[i] + (b[i+1]>>>16) * a[i-1]',
    '(a[i] * (255 - t[i]) + b[i] * t[i]) >> 8',
    'a[i] * b[i] * 0 + a[i] - a[i]',
    '2*(a[i]-a[i+1]) - 3*(a[i-1]-b[i])',
    'a[i]+b[i]+out[i]*t[i]',
    '(a[i]+b[i]) +% (b[i] * 3)',
    '(a[i]-b[i])*(a[i]-b[i])',
    'a[i] == 0 ? 0 : b[i] * 2 + a[i]',
    'a[i] >= 0 ? b[i] * 2 : b[i] * 3 + a[i]',
    'effect(a[i]) * b[i] + b[i] - a[i]',
  ]) {
    compare('arithmetic', inner('out[i]=' + rhs) + ' return out[1]')
    compare('discarded', inner('let u=' + rhs + ' out[i]=i') + ' return out[1]')
  }
  for (const update of [
    'n += 1',
    'n -= 1',
    'n +%= a[i]',
    'n ^= i',
    'n *= 2',
    'n = i',
    'n += n',
    'n += i',
  ]) {
    for (const side of ['', 'out[i]=n', 'if b[i]<seed {n -= 1}', 'seen=n']) {
      const body =
        'var v = a[i] if v > 1 { v = 11 ' +
        update +
        ' } else if v < 0 { if b[i]<0 { v=-v ' +
        update +
        ' } else { v=0 n += 1 } } ' +
        side +
        ' out[i]=v'
      compare('arms', 'var n=seed ' + inner(body) + ' return n')
    }
  }
  for (const init of ['0', '2147483600', '-2147483648']) {
    for (const start of ['var hit=0', 'var hit=1']) {
      for (const set of ['hit=1', 'hit=2', 'hit=1+3', 'hit=seed', 'hit+=1', 'hit=effect(2)']) {
        const body = start + '\nif i>1 { ' + set + ' } out[i]=hit\nn+=hit'
        compare('flags', 'var n=' + init + ' ' + inner(body) + ' return n')
      }
    }
    compare(
      'counter',
      'for k in 0..2 {var n=' +
        init +
        ' ' +
        inner('n+=1') +
        ' if seed>0 {n+=1} seen=n} return seen',
    )
  }
}
for (const span of [32, 63, 64, 127, 129, 144]) {
  for (const gap of [-12, -8, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 8, 12]) {
    const dest = 'out[i+shift]',
      src = 'out[i]'
    for (const body of [
      dest + '=' + src + '+%7',
      src + '=' + dest + ' ^ i',
      dest + ' = ' + src + ' +% out[i-1] out[i+1] = ' + dest + ' -% 3',
      'if b[i]>0 { ' + dest + '=' + src + ' } else if a[i]<0 { ' + src + '=out[i+1] }',
    ]) {
      compare(
        'overlap',
        'let shift=(seed&3)+(' +
          gap +
          ') for i in 20..' +
          (span + 20) +
          ' { ' +
          body +
          ' } return out[20]',
      )
    }
  }
}
assert.ok(
  result.traps > 500 && result.programs === programs.size && result.calls === 18 * programs.size,
)
console.log(JSON.stringify(result, null, 2))
