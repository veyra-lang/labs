// Differential acceptance of damaged programs. Do not execute arbitrary
// edits. Only validate and instantiate accepted WebAssembly modules.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createCompiler, CompilerDiagnostic } from '../../compiler/browser.mjs'
import { compile, instantiate } from '../../src/index.mjs'
const engine = createCompiler(read(new URL('../../compiler/veyrac.wasm', import.meta.url)))
const corpus = [
  'mask a[67] mask b[67] pub fn main()->int{a[2]=true b=!a for i in b{b[i]=false}return count(b)}',
  'tensor a[3,4] tensor b[4,3] tensor c[3,3] pub fn run(){matmul(a,b,c) softmax(c)}',
  'net A[4]{3 tanh 2 softmax} pub fn step(){A.seed(7) A.target[1]=1.0 A.train(.1)}',
  'packet P[7]{i:int,q:real,b:byte} pub fn main()->bool{return P.unpack(P.pack(4,.25,3))}',
  'list a:double[] limit 1000 text b[] limit 120 pub fn f(){a.push(.25) b.set("note")}',
  'ring a:bool[9] pub fn f(){a.push(true) for i,v in a {if v{a[i]=false}}}',
  'curve Motion pingpong {0s:0,1s:1 smooth,2s:2} pub fn f(t:real)->real=Motion.velocity(t)',
  'world Land[5,5,8] chunk 4 {air,rock} pub fn main()->int{Land[1,2,3]=1 return Land.solid}',
  'volume V[5,7,5] chunk 4 {air,a} pub fn main()->int{V.ball(1.0,2.0,2.0,1.0) return V.solid}',
  'big x[60]=345987321987654321n text s[60] pub fn run(n:int)->bool{x*=n return x.writeTo(s)}',
  'pub fn tiny(x:double=5e-324f64)->double=x*1.234567890123456789e300f64',
  'big a[20] big b[45] pub fn main()->int{a=2 b=a*30 return b.digit(0)}',
  'list a:int[2] text b[4] pub fn fill()->bool { a.push(2) a.push(3) b.set("V") return !a.tryPush(4) && !b.tryAppend("EYRA") }',
]
let seed = 938177
const rnd = n => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0
  return Math.floor(((seed >>> 0) / 4294967296) * n)
}
const add = [
  '',
  '0',
  'n',
  ':',
  ' //',
  '\n',
  'e',
  '+',
  '1',
  'var',
  'true',
  '!',
  '.',
  '&',
  '@',
  '[',
  '(',
  ')',
  ']',
  ',',
  '=>',
  'if',
  '{',
  'i',
  '}',
  '\x01',
  '?',
  '2.1',
  '-',
  '=',
  String.fromCodePoint(240),
]
const issues = []
const rounds = 60000
let valid = 0
for (let round = 0; round < rounds; round++) {
  const src = corpus[rnd(corpus.length)]
  const where = rnd(src.length),
    mutation = src.slice(0, where) + add[rnd(add.length)] + src.slice(where + rnd(4))
  if (src === mutation) {
    round--
    continue
  }
  try {
    const a = engine.compile(mutation, { metadata: true, maxBytes: 1 << 20 })
    instantiate(a)
    valid++
    try {
      compile(mutation, { maxBytes: 1 << 20 })
    } catch (err) {
      issues.push(['extra', mutation, String(err).split('\n')[0]])
    }
  } catch (err) {
    if (!(err instanceof CompilerDiagnostic)) issues.push(['invalid', mutation, String(err)])
  }
}
console.log(
  rounds,
  'edits ·',
  valid,
  'accepted ·',
  rounds - valid,
  'diagnostics ·',
  issues.length,
  'invalid modules or false acceptances',
)
assert.deepEqual(issues, [])
