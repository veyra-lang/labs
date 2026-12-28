import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile } from '../src/index.mjs'
import { checkSource, tsv } from '../packages/typescript/index.mjs'

test('the shipped TypeScript frontend exactly matches the Veyra source and its fuel budget', () => {
  const file = 'packages/typescript/compiler.vey'
  const { bytes } = compile(read(file, 'utf8'), { file, fuel: 12_000_000 })
  assert.deepEqual(Buffer.from(bytes), read('packages/typescript/compiler.wasm'))
})

test('the standalone frontend checks typed-array widths, calls, arithmetic, mutation and constructor results', async () => {
  const text = `export function sum(items: Float32Array, scale: number): number {
  let total=0
  for(let i:number=0;i<items.length;++i) {
    total += Math.max(0, items[i] * scale)
  }
  return total
}
type Samples = Float32Array
const samples: Samples = new Float32Array([1, 2, -3])
export const result = sum(samples, 1_000.0_5)
export const total = Math.sqrt(0.25)
`
  const output = checkSource(text)
  assert.equal(output.ok, true)
  const mod = await import(
    'data:text/javascript;base64,' + Buffer.from(output.code).toString('base64')
  )
  assert.equal(mod.result, 3000.1499999999996)
  assert.equal(mod.total, 0.5)
  for (const [code, expected] of [
    ['export const x: Float32Array = new Float64Array(4)', 2322],
    ['export const x: number[] = new Float32Array(4)', 2322],
    ['export const x = new Float64Array(2); x[1] = false', 2322],
    ['export const x = Math.sqrt("1")', 2322],
    ['export const x = Math.floor(1,2)', 2554],
    ['export let y=10; if(true) {let y=y+1}', 2448],
    ['export const x = 1e_1', 1124],
  ]) {
    const r = checkSource(code)
    assert.equal(r.ok, false)
    assert.equal(r.unsupported, false)
    assert.equal(r.diagnostic.code, expected, code)
    if (code.includes('Float32Array = new'))
      assert.match(r.diagnostic.reason, /Float64Array.*Float32Array/)
  }
})

test('the checker defers syntax and mixed array/scalar unions it cannot represent', () => {
  for (const code of [
    'export let x=0; x\n++',
    'export function bad(null:number) {}',
    'export function mixed(flag:boolean){return flag ? 1 : [1]} export const a:number[] = mixed(true)',
    'export function both(flag:boolean){if(flag){return [1]}return 1}',
    'export function spin(n:number){for(let i=0\ni<n;i++){}}',
    'export function pick<T>(n:T):T{return n}',
    'export const page=<b>Hello</b>',
    'export const bad = 1_',
    'export const bad = 0_17',
    'export const text="a\ud800b"',
    ' '.repeat(262145),
    '1;'.repeat(25000),
  ]) {
    const output = checkSource(code)
    assert.equal(output.ok, false)
    assert.equal(output.unsupported, true)
    assert.equal(output.diagnostic.code, 90001)
    assert.equal(
      checkSource('export const next:number=42').ok,
      true,
      'the next call must reset the frontend',
    )
  }
})

test('UTF-16 diagnostics count BOM, comments and all JavaScript line breaks', () => {
  for (const end of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
    const source = '\ufeff// вчера 🎯' + end + 'export const м = false'.replace('м', 'm: number')
    const report = checkSource(source, 'invoice.mts')
    assert.equal(report.ok, false)
    const d = report.diagnostic
    assert.equal(d.file, 'invoice.mts')
    assert.equal(d.line, 2)
    assert.equal(d.column, source.indexOf('false') - source.indexOf('export') + 1)
    assert.equal(d.offset, source.indexOf('false'))
    const scan = tsv().scan(source)
    assert.equal(scan.ok, true)
    for (const token of scan.tokens) assert.equal(source.slice(token.start, token.end), token.text)
  }
})

test('erasing a type declaration cannot join its surrounding expressions', async () => {
  const res = checkSource('export const value:number=1\ntype Alias=number\n+2')
  assert.equal(res.ok, true)
  const { value } = await import(
    'data:text/javascript;base64,' + Buffer.from(res.code).toString('base64')
  )
  assert.equal(value, 1)
  assert.equal(checkSource('export let x=1; x\n++x').ok, true)
})

test('readable output removes type padding without reformatting literals or comments', async () => {
  for (const newline of ['\n', '\r\n', '\u2028', '\u2029']) {
    const source = [
      'export type Mass = number',
      '//  Keep  these  spaces  🎯',
      'export function energy(speed: number, mass: Mass): number {',
      '  return (mass * speed * speed) / 2',
      '}',
      'export const text: string = "a  : number  b"',
      'export const joules: number = energy(4, 3)',
    ].join(newline)
    const result = checkSource(source, 'energy.ts', { readable: true })
    assert.equal(result.ok, true)
    assert.equal(result.positioned, checkSource(source).code)
    assert.equal(Buffer.byteLength(result.positioned), Buffer.byteLength(source))
    assert.ok(result.code.includes('function energy(speed, mass) {'))
    assert.ok(result.code.includes('export const text = "a  : number  b"'))
    assert.ok(result.code.includes('//  Keep  these  spaces  🎯' + newline))
    const instance = await import(
      'data:text/javascript;base64,' + Buffer.from(result.code).toString('base64')
    )
    assert.equal(instance.joules, 24)
    assert.equal(instance.text, 'a  : number  b')
  }
})

test('readable TypeScript keeps statement breaks, assertions, comment gaps and module state', async () => {
  for (const s of [
    'export const value:number=1\ntype Alias=number\n+2',
    'export const value: number = 1 as number',
    'export const word: string = "é🌲"\nexport const value: number = 1',
    'export const value: /* keep\\n*/ number = 1',
    'type NumberList = number[]\nexport const value = [1, 2, 3][0]',
    'export const n: number = 1\nexport const value = n as number + 0',
  ]) {
    const checked = checkSource(s, 'file.ts', { readable: true })
    assert.equal(checked.ok, true, s)
    for (const text of [checked.code, checked.positioned]) {
      const vm = await import('data:text/javascript;base64,' + Buffer.from(text).toString('base64'))
      assert.equal(vm.value, 1, s)
    }
  }
  assert.equal(
    checkSource('export const n: number = false', undefined, { readable: true }).ok,
    false,
  )
  assert.equal(
    checkSource('export const n: number = 9', undefined, { readable: true }).code,
    'export const n = 9',
  )
})
