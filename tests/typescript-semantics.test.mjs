import test from 'node:test'
import assert from 'node:assert/strict'
import { checkSource } from '../packages/typescript/index.mjs'

// Only the literal fixtures in this file are evaluated. Exercise both outputs
// that a user can download, including the compact JavaScript view in the lab.
async function evaluate(source, verify) {
  const result = checkSource(source, 'sample.ts', { readable: true })
  assert.equal(result.ok, true, source + ' ' + JSON.stringify(result.diagnostic))
  assert.equal(Buffer.byteLength(result.positioned), Buffer.byteLength(source))
  for (const text of new Set([result.code, result.positioned])) {
    const mod = await import('data:text/javascript;base64,' + Buffer.from(text).toString('base64'))
    verify(mod)
  }
}
function reject(source, code) {
  const result = checkSource(source, 'edit.ts')
  assert.equal(result.ok, false, source)
  assert.equal(result.diagnostic.code, code, source)
  assert.equal(result.unsupported, code === 90001, source)
  assert.ok(result.diagnostic.reason)
  assert.equal('code' in result, false)
  return result.diagnostic
}

test('standalone modules preserve legal escapes and reject invalid generated JavaScript', async () => {
  for (const [body, code] of [
    ['\\1', 1487],
    ['\\07', 1487],
    ['\\8', 1488],
    ['\\9', 1488],
    ['\\x0', 1125],
    ['\\xzz', 1125],
    ['\\u12', 1125],
    ['\\u{}', 1125],
    ['\\u{110000}', 1198],
    ['\\u{000000000000110000}', 1198],
  ]) {
    for (const quote of ['"', "'", '\x60']) {
      const prefix = 'export const reply: string = ' + quote
      const diagnostic = reject('// 🌾\r\n' + prefix + body + quote, code)
      assert.equal(diagnostic.line, 2)
      assert.ok(diagnostic.column >= prefix.length + 1)
    }
  }
  for (const [body, expected] of [
    ['\\x41\\u0042', 'AB'],
    ['\\u{1f339}', '🌹'],
    ['\\u{000000000041}', 'A'],
    ['\\0', '\0'],
    ['\\\\9', '\\9'],
    ['left\\\r\nright', 'leftright'],
  ])
    await evaluate('export const text: string = "' + body + '"', mod =>
      assert.equal(mod.text, expected),
    )
  reject('export const void = 1', 90001)
})

test('unary conversion follows JavaScript and still checks nullish operands', async () => {
  await evaluate(
    [
      'export const price:number = +"42.5"',
      'export const debt:number = -true',
      'export const mask:number = ~"3"',
      'export const first:number = +[7]',
      'export const missing:number = +"?"',
      'export function read(x: number|string): number { return +x }',
    ].join('\n'),
    mod => {
      assert.equal(mod.price, 42.5)
      assert.equal(mod.debt, -1)
      assert.equal(mod.mask, -4)
      assert.equal(mod.first, 7)
      assert.ok(Number.isNaN(mod.missing))
      assert.ok(Object.is(mod.read('-0'), -0))
    },
  )
  for (const value of ['null', 'undefined']) reject('export const x = +' + value, 2362)
  reject('export const x = 1 * "3"', 2365)
})

test('block declarations hide outer bindings, even before the inner declaration', async () => {
  for (const expression of ['x', 'x++', '++x', 'x+=3', 'x=4', '{ x }']) {
    const prefix = 'export function pick(x:number){ if(true){ '
    const diagnostic = reject(prefix + expression + '; const x=1 } }', 2448)
    assert.equal(diagnostic.column, prefix.length + expression.indexOf('x') + 1)
  }
  await evaluate('export function pick(x:number){{const x=1} {x+=2} return x}', mod =>
    assert.equal(mod.pick(5), 7),
  )
  reject('export function f(){ console.log(0); let console = 4 }', 2448)
  for (const text of [
    'export const root = Math.sqrt(4); const Math = 3',
    'export const data = new Int32Array(2); let Int32Array = 5',
  ])
    reject(text, 90001)
})

test('straight-line union assignments retain the declared type and narrow the current value', async () => {
  await evaluate(
    [
      'export const name:number|string="width"',
      'export const label:string=name',
      'let v: number|string=2',
      'export const n:number=v',
      'v="next"',
      'export const s:string=v',
      'v=9',
      'export const result:number=v',
    ].join('\n'),
    mod => {
      assert.equal(mod.label, 'width')
      assert.equal(mod.n, 2)
      assert.equal(mod.s, 'next')
      assert.equal(mod.result, 9)
    },
  )
  reject('let v:number|string=1; v=true', 2322)
  reject('let v:number|string=1; if(true){v="two"}', 90001)
  reject('export const label:number|string="text"; export const total:number=label', 2322)
})

test('boolean literals and missing return paths agree with strict TypeScript', async () => {
  await evaluate(
    [
      'export function yes():number { if(true){return 21} }',
      'export function second():number { if(false){return 0} else {return yes()*2} }',
      'export function loop():number { while(true){return 9} }',
      'export function optional(x:boolean):number|undefined { if(x){return 2} return }',
    ].join('\n'),
    mod => {
      assert.equal(mod.second(), 42)
      assert.equal(mod.loop(), 9)
      assert.equal(mod.optional(false), undefined)
    },
  )
  reject('export function a():number|undefined{}', 2366)
  reject('export function a():number|undefined{if(false){return 1}}', 2366)
  reject('export function a():undefined{return console.log()}', 2322)
  reject('export const a:boolean=!console.log(1)', 1345)
  reject('export const a=(false) === (true)', 2367)
})

test('unknown property keys and literal conditions defer to the full TypeScript checker', () => {
  for (const text of [
    'export const a=[4,5]["1"]',
    'export const a="hi"["length"]',
    'export const a=[4,5]; a["0"]=9',
    'export function f(){if("no"){return 1}}',
    'export const a=!42',
    'export const a=(null) > (null)',
    'export const a=undefined ? true : false',
  ])
    reject(text, 90001)
  reject('export const a=[4,5][false]', 2538)
  const d = reject('export const x:number[]=[1,"x"]', 2322)
  assert.match(d.reason, /\(number \| string\)\[\]/)
})

test('truth tests keep zero distinct from a missing argument and join the live branches', async () => {
  await evaluate(
    [
      'export function quantity(x:number|undefined):number { if(!x){return 9} return x+1 }',
      'export function exact(x:number|undefined):number { if(x===undefined){return 9} return x+1 }',
      'export function width(x:string|null|undefined):number {return x != null ? x.length : -1}',
      'export function reverse(x:string|null):number {if(null===x){return -1} else {return x.length}}',
      'export function missing(x:number|null):null {if(x!==null){return null} return x}',
      'export function caption(x:string|null):number {x="read"; return x.length}',
      'export function step(x:number|string):number {x=41; x++; return x}',
    ].join('\n'),
    mod => {
      assert.equal(mod.quantity(0), 9)
      assert.equal(mod.quantity(2), 3)
      assert.equal(mod.exact(0), 1)
      assert.equal(mod.exact(undefined), 9)
      assert.equal(mod.width(''), 0)
      assert.equal(mod.width(undefined), -1)
      assert.equal(mod.width(null), -1)
      assert.equal(mod.width('a🌾'), 3)
      assert.equal(mod.reverse(null), -1)
      assert.equal(mod.reverse('abc'), 3)
      assert.equal(mod.missing(null), null)
      assert.equal(mod.caption(null), 4)
      assert.equal(mod.step('one'), 42)
    },
  )
  reject('export function f(x:string|null){if(x){return x.length}return x.length}', 2339)
  reject('export function f(x:string|null|undefined){return x===null ? 0 : x.length}', 90001)
})

test('inference distinguishes bare returns, void expressions and unreachable values', async () => {
  await evaluate(
    [
      'export function f(x:boolean){if(x){return 42}return}',
      'export const found:number|undefined=f(true)',
      'export const missing:number|undefined=f(false)',
      'export function scan():number {for(let i=0;true;i++){return 6}}',
    ].join('\n'),
    mod => {
      assert.equal(mod.found, 42)
      assert.equal(mod.missing, undefined)
      assert.equal(mod.scan(), 6)
    },
  )
  reject(
    'export function f(x:boolean){if(x){return 1}return console.log()} export const n:number|undefined=f(false)',
    2322,
  )
  reject(
    'export function f(){if(false){return "other"}return 1} export const value:number=f()',
    2322,
  )
  reject('export function f(){for(let i=0;console.log();i++){return i}}', 1345)
})

test('literal comparisons consider widened constants, spelling and reference identity', async () => {
  reject('export const x=1; export const y=2; export const same=x===y', 2367)
  reject('export const different="left"!=="right"', 2367)
  reject('export const equal=[1]===[1]', 90001)
  reject('export const same=1===1.0', 90001)
  await evaluate('export const wide:number=1; export const equal=wide===2', mod =>
    assert.equal(mod.equal, false),
  )
})
