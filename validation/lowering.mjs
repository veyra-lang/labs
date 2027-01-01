// Compare six builds of small stateful programs, including stale aliases
// after a call, self-overlap, early exits and partial writes before a trap.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { createCompiler } from '../labs/compiler/browser.mjs'

const latest = read(process.argv[2] ?? 'labs/compiler/veyrac.wasm')
const before = read(new URL('frozen/bf2b997/veyrac.wasm', import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
assert.equal(sha(before), '424604015b6fc213dcd788124467bae40d23f252e8f00a832b78d2a9ed7e2cbb')
const prior = createCompiler(before), current = createCompiler(latest)
let seed = 117943691
function next() {
  seed ^= seed << 13
  seed ^= seed >>> 17
  seed ^= seed << 5
  return seed | 0
}
function pick(items) {
  return items[(next() >>> 0) % items.length]
}
const variants = [
  'cloud[pick].x = v + cloud[pick].y',
  'cloud[0].x += v',
  'cloud[(pick +% 1) & 3].dx = v',
  'if pick >= 0 && pick < 4 { cloud[pick].dy = cloud[0].x - v }',
  'if pick != 3 { cloud[pick].y = cloud[2].x } else { px = py }',
  'px, py = py, v + cloud[1].x',
  'if pick < 2 { px = cloud[pick].x } else { py = -py }',
  'seen = seen + pick',
]
const prefix = `struct Pair { x: real, y: real }
struct Item { row: Pair, n: int, ok: bool }
state px = 1.0
state py = 2.0
state pick = 0
state seen = 0
field cloud[4] { x: real, y: real, dx: real, dy: real }
buffer history: int[24]
fn nextRow(k: int) -> int {
    seen = seen *% 7 +% k
    return seen & 3
}
fn pair(i: int) -> Pair {
    let x = cloud[i].x + real(nextRow(i))
    return Pair(x: x, y: py + cloud[nextRow(1)].dy)
}
`
function program(no) {
  const span = 2 + no % 3
  const count = 2 + ((no / 3) | 0) % 3
  const clause = pick([
    'if pick < 0 { return Item(row: pair(i), n: i, ok: false) }',
    'if i == pick { py += cloud[i].dy }',
    'if pick == 3 && nextRow(i) > 1 { px = cloud[2].y }',
    'if i == pick { px, py = py, px } else { seen +%= i }',
  ])
  const side = [
    'if i == pick { touch(u) }',
    'if i != pick { cloud[pick].x += v }',
    'cloud[0].x = i == 1 ? v : u',
    'if (i & 1) == 0 { touch(v) } else { px += cloud[1].x }',
    'if (i & 1) != 0 { cloud[nextRow(i)].dy = u + py }',
    'if i == 1 { cloud[pick].dy = u } else { py *= 0.1 }',
    'cloud[(i+1)&3].x += v',
    'touch(cloud[0].x)',
  ]
  const shortcut = pick([
    'if i == pick { continue }',
    'if i == pick { break }',
    'if pick < 0 && i == 1 { return floatBits(px) }',
    'if i == 0 && pick == 17 { py = px }',
    'if i > 0 && i == pick { touch(real(i)) }',
    '',
  ])
  const bounds = no % 2 === 0 ? '0..' + count : '0..=' + (count - 1)
  const elem = pick(['i', 'pick', '(i+pick)&3', 'nextRow(i)', '2', '3'])
  const inside = pick([
    'if j == i { continue }',
    'if i > 0 && j == 1 { break }',
    'if pick < 0 && j == 1 { px = -px }',
    'if i == j { seen +%= j } else { py = u * 0.25 }',
    '',
  ])
  const place = pick(['p.x', 'p.y', 'u', 'v', 'px', 'py'])
  const elemUpdate = pick(['+=', '=', '-='])
  const text = prefix + `
fn touch(v: real) {
    ${pick(variants)}
    seen +%= 19
}
fn item(i: int) -> Item {
    ${clause}
    let p = pair(i)
    return Item(row: p, n: nextRow(i+1), ok: i > pick)
}
fn step(i: int) {
    var u = px - cloud[i].x
    var v = py - cloud[i].y
    let r = max(1.0, sqrt(u*u+v*v))
    u, v = u/r, v/r
    for j in 0..${span} {
        ${inside}
        let ax = cloud[i].x - cloud[j].x
        let ay = cloud[i].y - cloud[j].y
        let d = ax*ax+ay*ay
        if j != i && d > 0.01 && d < 100.0 {
            u += ax/d * 3.0
            v += ay/d * 3.0
        }
    }
    cloud[i].dx = mix(cloud[i].dx, u, 0.1)
    cloud[i].dy = mix(cloud[i].dy, v, 0.2)
    cloud[i].x += cloud[i].dx
    ${pick(side)}
    cloud[i].y += cloud[i].dy
    history[i] = floatBits(cloud[i].x + cloud[i].y)
}
pub fn run(n: int) -> int {
    seen = n
    pick = (n & 7) - 2
    px = cloud[0].x
    py = cloud[1].dy
    for i in ${bounds} {
        ${shortcut}
        step(i)
        history[4+i] = floatBits(px + cloud[i].dy)
    }
    let tokenValue = finish()
    return tokenValue ^ floatBits(px + py + cloud[0].y)
}
fn finish() -> int {
    for i in 0..${2 + no % 8} {
        let at = i & 3
        let entry = item(at)
        let p = entry.row
        var u = p.x + cloud[at].dx
        var v = p.y - cloud[at].dy
        if at == 1 { touch(px) }
        if i == pick { py = u + v }
        cloud[${elem}].y ${elemUpdate} ${place}
        if entry.ok && i > 2 { continue }
        history[8+i] = floatBits(px + py) ^ entry.n
        px = py + cloud[at].dx
        if pick == 5 { touch(v) }
    }
    return floatBits(px + cloud[0].x + py + cloud[2].y) ^ seen
}`
  // Keep both an uninlined record-valued call and a second function
  // where it cannot block scalar analysis of the action loop.
  if (no % 3 === 0) return text.replace(
    /    let tokenValue = finish\(\)[\s\S]*?fn finish\(\) -> int \{\n/,
    '',
  )
  if (no % 3 === 1) return text.replace('let tokenValue = finish()', `let first = px + py
    var tokenValue = 0
    for k in 0..9 {
        if k == 2 && pick > 0 { touch(px) }
        py += px
        if k == pick { break }
        if k == 4 { continue }
        px = first + py
        history[16 + (k&7)] = floatBits(py)
        if k > 6 { tokenValue ^= finish() }
    }`)
  return text
}
function instantiate(cc, source, checked, optimize, fuel) {
  const {bytes} = cc.compile(source, {metadata:true, checked, optimize, fuel, simd:true})
  const module = new WebAssembly.Module(bytes)
  const api = new WebAssembly.Instance(module).exports
  const layout = JSON.parse(Buffer.from(WebAssembly.Module.customSections(module,'veyra')[0]))
  const mem = Buffer.from(api.memory.buffer)
  const keys = Object.keys(api).filter(k => api[k] instanceof WebAssembly.Global)
  const init = keys.map(k => [api[k], api[k].value])
  return {
    mem, layout, hash:sha(bytes),
    run(n,buf,amount) {
      mem.set(buf)
      for (const [g,x] of init) g.value = x
      if (fuel) api.$fuel.value = amount
      let result
      try {
        result=['ok',api.run(n)]
      } catch(err) {
        if (!(err instanceof WebAssembly.RuntimeError)) throw err
        result = ['trap',err.message]
        for (const t of ['runtimeFault','integerFault']) {
          const site = api['$'+t]?.value
          if (!site) continue
          const { site: _, ...record } = layout[t+'s'][site-1]
          result.push([t,record,api.$faultLeft.value,api.$faultRight.value])
        }
      }
      return [...result,api.$fuel?.value,api.px.value,api.py.value,api.pick.value,api.seen.value]
    },
  }
}
const result = {
  compiler:sha(latest), programs:0, ordinary:0, metered:0, stops:0, bytes:0, changed:0,
  retained:0, state:0, calls:0, unrolled:0,
}
const sources=new Set()
for(let id=0;id<720;id++) {
  const src=program(id)
  if(sources.has(src)) continue
  sources.add(src)
  result.programs++
  for(const checked of [false,true]) {
    try {
      const ordinary = [[prior,false],[current,false],[current,'size'],[current,true]]
        .map(([cc,opt]) => instantiate(cc,src,checked,opt,false))
      const metered = [[prior,false],[current,false],[current,'speed']]
        .map(([cc,opt]) => instantiate(cc,src,checked,opt,true))
      assert.equal(metered[0].hash,metered[1].hash)
      for(const group of [ordinary,metered]) {
        const fast=group.at(-1)
        result.changed += Number(group[0].hash!==fast.hash)
        const kinds=new Set(fast.layout.optimizations.map(k=>k.kind))
        for(const [name,kind] of [['retained','retained-cells'],['state','loop-state'],
          ['calls','inlined-call'],['unrolled','unroll']]) result[name]+=Number(kinds.has(kind))
      }
      for(const n of [-2147483648,2147483647,-1,0,1,2,3,4,5,6,7,next()]) {
        const words=Buffer.alloc(160)
        for(let i=0;i<16;i++){
          let x=pick([-0,0,1,-1,(next()%100)/16,(next()%10)/128,1e-40,2e-27])
          words.writeFloatLE(x,i*4)
        }
        for(let i=16;i<40;i++)words.writeInt32LE(next(),4*i)
        function test(group,fuel) {
          const reference=group[0].run(n,words,fuel)
          for(let k=1;k<group.length;k++){
            const actual=group[k].run(n,words,fuel)
            const label=[id,checked,n,k,fuel].join('/')
            assert.deepEqual(actual,reference,label)
            if(!group[k].mem.equals(group[0].mem)) {
              const at=group[k].mem.findIndex((x,j)=>x!==group[0].mem[j])
              assert.fail(label+' memory at '+at)
            }
            result.bytes += group[k].mem.length
          }
          result.stops+=Number(reference[0]==='trap')
        }
        test(ordinary,0)
        result.ordinary++
        for(const budget of [0,id%24+1,(next()>>>0)%88+1,16777216]){
          test(metered,budget)
          result.metered++
        }
      }
    }catch(e){console.error('program',id,checked,src);throw e}
  }
}
assert.ok(result.retained>300 && result.state>300 && result.calls>300 && result.unrolled>300, JSON.stringify(result))
assert.equal(result.ordinary,result.programs*24)
assert.equal(result.metered,result.ordinary*4)
console.log(JSON.stringify(result,null,2))
