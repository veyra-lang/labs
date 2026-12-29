import { checkProject, checkSource } from '../packages/typescript/index.mjs'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const file =
  process.argv.find(arg => arg.startsWith('--out='))?.slice(6) || 'results/typescript.json'
const dir = resolve('.tmp/tsv-compat')
mkdirSync(dir, { recursive: true })
const cases = []
function fixture(text) {
  cases.push({ text })
}
const types = ['number', 'string', 'boolean']
const literals = ['14', '"Veyra"', 'true']
for (const type of types)
  for (const literal of literals) {
    for (const name of ['height', 'value']) {
      fixture(`export const ${name}: ${type} = ${literal}`)
      fixture(`export function ${name}(): ${type} { return ${literal} }`)
      fixture(
        `export function use(${name}: ${type}) {return ${name}}\\nexport const answer = use(${literal})`.replace(
          '\\n',
          '\n',
        ),
      )
      fixture(`type Test = ${type}; export const ${name}: Test = ${literal}`)
      fixture(`export const ${name}: ${type}[] = [${literal}]`)
      fixture(
        `export function pick(${name}: ${type}[]) { return ${name}[0] } export const x = pick([${literal}])`,
      )
      fixture(`export let ${name}: ${type} | number = ${literal}`)
      fixture(`export function update(${name}: ${type}) { ${name}=${literal} }`)
    }
  }
for (const op of ['+', '-', '*', '/', '%', '<', '>', '===', '!='])
  for (const ty of types) {
    fixture(`export function compare(x: number, y:number):${ty} { return x ${op} y }`)
  }
for (const text of [
  'export function f(x:number){ let x=3; return x }',
  'export function f(x:number){ const x=3; return x }',
  'export function f(x:number){ {let x=3; x+=2} return x }',
  'export function f(x:number){ if(x>0){const x=3; return x} return x }',
  'export const x: number[] = [1,2,3]; x[0]=false',
  'export function x(a: number) { return a.length }',
  'export const x=1; x=3',
  'export const y:boolean=false; export const y:number=4',
  'export function ok(b:boolean):number { if(b){return 1} else {return 2} }',
  'export function bad(b:boolean):number { if(b){return 1} }',
  'export const a=[true,false]; export const size:number=a.length',
  'export function twice(n:number):number {return n*2} export const x=twice(1,2)',
  'export type T=number; export type T=string',
  'export const x=3 as number',
  'export let s:string="α"; s+="β"',
  'export const xs: number[]=[2,4,8]; export let sum=0; for(let i=0;i<xs.length;i++){sum+=xs[i]}',
  'export const a:string="é"; export const b: number=a[0]',
  'export const enabled:boolean=true; export const x:number = enabled ? 2 : 4',
  read('examples/typescript/simple.ts', 'utf8'),
  read('examples/typescript/scan.ts', 'utf8'),
])
  fixture(text)
// Typed-array indexing uses ordinary number arithmetic. Storage widths are
// part of assignability and must not disappear into the number[] mask.
for (const view of ['Float32Array', 'Float64Array']) {
  for (const rhs of ['new Float32Array(4)', 'new Float64Array(4)', '[1,2]', 'true']) {
    fixture(`export const dst: ${view} = ${rhs}`)
    fixture(`export function take(a: ${view}) {return a.length} export const n=take(${rhs})`)
  }
  for (const rhs of ['1', 'false', '"2"'])
    fixture(`export const xs = new ${view}([1,2]); xs[0] = ${rhs}`)
  fixture(`export const xs: number[] = new ${view}(4)`)
  fixture(
    `type View=${view}; export const v: View = new ${view}([1,2]); export const x: number=v[1]`,
  )
  fixture(
    `export function f(a: ${view}): number {let sum = 0; for(let i=0;i<a.length;++i){sum += a[i]} return sum} export const n = f(new ${view}(8))`,
  )
  fixture(
    `export const xs = new ${view}(1_024); export const ys = new ${view}(xs); export const n: number = ys.length`,
  )
  fixture(
    `export const a: ${view} = new ${view}([1,2]); a[1] += Math.max(-1, a[0]); a[0] = Math.sqrt(a[0])`,
  )
  fixture(
    `// @veyra size=4 precision=js\nexport function drift(x: ${view}, v: ${view}, dt:number): void {for(let i=0;i<x.length;i++){ x[i] += v[i] * dt }}`,
  )
}
for (const view of [
  'Uint8Array',
  'Int32Array',
  'Uint32Array',
  'Uint16Array',
  'Int16Array',
  'Uint8ClampedArray',
  'Int8Array',
]) {
  fixture(`export const nums = new ${view}(4)`)
  fixture(`export const length: number = new ${view}([1, 2, 3]).length`)
  fixture(`export const first: number = new ${view}([10, 20])[0]`)
  fixture(`export const xs: ${view} = new ${view}([1, 2]); xs[0] = 7`)
  fixture(`export const invalid: boolean = new ${view}(1)[0]`)
  fixture(`export const xs = new ${view}([1, 2]); xs[0] = false`)
  fixture(`export const floats: Float32Array = new ${view}([1, 2])`)
  fixture(
    `export function add(x:${view}) { return x[0] + x[1] } export const n=add(new ${view}([1, 2]))`,
  )
}
for (const op of ['&', '|', '^', '<<', '>>', '>>>']) {
  fixture(`export const result: number = 1 + 4 ${op} 2`)
  fixture(`export const result: boolean = (1 + 4 ${op} 2) === 3`)
  fixture(`export const result: number = 3 ${op} "bad"`)
  fixture(`export const result: boolean = true ${op} 1`)
}
for (const src of [
  'export const start: number = [1,2,3][0]',
  'export const wrong: string = [1,2,3][0]',
  'export const count: number = ("hello").length',
  'export const count: number = ["hello"][0].length',
  'export const count: string = ["hello"][0].length',
  'export const inverse: number = ~4',
  'export const id = 1; console.log("hello", id)',
  'export const errors: void = console.error(1)',
  'export const x: boolean = console.warn(2)',
  'export const data = new Int32Array(2)',
  'export const x = Math.random()',
  'export const x = Math.random(2)',
  'export const x = Math.hypot(3,4,5)',
  'export const x = Math.atan2(1,2,3)',
])
  fixture(src)
for (const op of [
  'abs',
  'acos',
  'acosh',
  'asin',
  'asinh',
  'atan',
  'atanh',
  'cbrt',
  'ceil',
  'clz32',
  'cos',
  'cosh',
  'exp',
  'expm1',
  'floor',
  'fround',
  'log',
  'log1p',
  'log2',
  'log10',
  'round',
  'sign',
  'sin',
  'sinh',
  'sqrt',
  'tan',
  'tanh',
  'trunc',
  'atan2',
  'imul',
  'pow',
  'min',
  'max',
  'hypot',
]) {
  fixture(`export const x: number = Math.${op}(1)`)
  fixture(`export const x: number = Math.${op}("1")`)
  fixture(`export const x: number = Math.${op}(1,2)`)
}
for (const newline of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
  fixture(`// αβγδεζ 🖋${newline}export const x: number = false`)
  fixture(`export let x = 1${newline}x${newline}++x`)
  fixture(`export function f(): number { return${newline}1 }`)
}
for (const text of [
  'export let n = 2; if(true){let n=n+1}',
  'export function f(n:number){for(let n=n;n<2;++n){n++}}',
  'export function typed(): void {return undefined}',
  'export function maybe(q:boolean):number|undefined {if(q){return 1}return}',
  'export const mass:number = 1_000.0_5e1_0',
  '\ufeff// ＩＯ\nexport const scale:number = 1',
  'export const first:number=1\ntype Alias=number\n+2',
  'export const x:number = Math.min()',
  'export const y:number = Math.max(1,2,3)',
  'export function f(x:number){return x as number}',
  'export function cast(x:string):number {return x}',
  'export const x: string = "left\\\r\nright"',
])
  fixture(text)
for (const [i, t] of cases.entries()) {
  write(dir + '/test' + i + '.ts', t.text + '\n')
  const result = checkSource(t.text)
  t.veyra = result.ok ? 'ok' : result.unsupported ? 'unsupported' : result.diagnostic.code
}
const args = [
  '--noEmit',
  '--strict',
  '--target',
  'ES2022',
  '--module',
  'ESNext',
  '--skipLibCheck',
  '--pretty',
  'false',
  ...cases.map((_, i) => 'test' + i + '.ts'),
]
const official = checkProject(args, { cwd: dir, stdio: 'pipe' })
const older = spawnSync(
  process.execPath,
  [resolve('node_modules/typescript-compat/bin/tsc'), ...args],
  { cwd: dir, encoding: 'utf8' },
)
const info = {
  cases,
  versions: [
    official.version,
    JSON.parse(read('node_modules/typescript-compat/package.json')).version,
  ],
}
for (const [name, report] of [
  ['current', official],
  ['prior', older],
]) {
  assert.equal(report.status, 2, report.stderr || report.stdout.slice(-400))
  const lines = report.stdout.trim().split('\n')
  for (const line of lines) {
    const match = line.match(/test(\d+)\.ts\([^)]*\): error TS(\d+)/)
    if (!match) {
      if (line.includes('error TS')) throw Error(line)
      continue
    }
    const [, i, code] = match
    cases[i][name] ??= +code
  }
  for (const item of cases) item[name] ??= 'ok'
  const supported = cases.filter(x => x.veyra !== 'unsupported')
  const diff = supported.filter(x => (x.veyra === 'ok') !== (x[name] === 'ok'))
  console.log(
    name,
    cases.length,
    supported.length,
    'checked. Verdict differences',
    diff.length,
    diff.slice(0, 3),
  )
}
const outside = [
  'export const x = {name:"A"}',
  'export const run=<T>(x:T)=>x',
  'import {x} from "./x"',
  'export interface Item{size:number}',
  'export class T {}',
  'type State = {time:number}',
  'export function f(x:string){return ${x}}',
  'export function change(x:boolean) {return x ? [1] : 1}',
  'export function mixed(x:boolean) {if(x){return [1]}return 1}',
  'export function optional(x:boolean) {if(x){return new Float64Array(2)}}',
  'export function changed(x:boolean) {return x ? new Float32Array(1) : new Float64Array(1)}',
  'export function bad(null:number) {return null}',
  'export const a = 1__2',
  'export const a = 0_1',
  'export const wide = new BigInt64Array(2)',
  'export let x = 1; x\n++',
  'export function bad(xs:number[]) {for(let i=0\ni<xs.length;++i){}}',
  'export function wrap<T>(item:T): T {return item}',
  'export const row = <div>Hello</div>',
  'export interface A {readonly id:number}',
  'export const xy = new Map<number, number>()',
].map(text => ({ text, unsupported: !!checkSource(text).unsupported }))
info.outside = outside
assert.deepEqual(
  outside.filter(x => !x.unsupported),
  [],
)
assert.ok(
  cases.every(
    x =>
      x.veyra === 'unsupported' ||
      ((x.veyra === 'ok') === (x.current === 'ok') && (x.veyra === 'ok') === (x.prior === 'ok')),
  ),
)

const serialized = JSON.stringify(info, null, 2) + '\n'
assert.ok(
  cases.every(c => c.veyra !== 'unsupported'),
  'A supported fixture unexpectedly fell back',
)
if (process.argv.includes('--check'))
  assert.equal(
    read(file, 'utf8'),
    serialized,
    'Regenerate the checked TypeScript corpus with node tools/tsv-compat.mjs.',
  )
else write(file, serialized)
console.log(
  cases.length,
  'verdicts matched both compilers.',
  outside.length,
  'out-of-scope examples rejected.',
)
