// Independent strict-TypeScript differential. Each generated source is an
// ordinary ES module. Do not execute it, especially the control-flow fixtures.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { checkProject, checkSource } from '../packages/typescript/index.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const sources = new Set()
const add = source => sources.add('export ' + source)
const types = [
  'number',
  'boolean',
  'string',
  'number[]',
  'string[]',
  'undefined',
  'null',
  'void',
  'number|string',
  'number|undefined',
  'string|null',
]
const values = [
  '42',
  'true',
  '"hi"',
  '[1]',
  '["a"]',
  'undefined',
  'null',
  'console.log(1)',
  '3 as number',
  '1 ? 2 : undefined',
  '1 ? "x" : null',
]
for (const [i, t] of types.entries()) {
  const x = values[i]
  for (const op of ['+', '-', '~', '!']) {
    add(`function f(x:${t}){return ${op}x}`)
    add(`const a=${op}${x}`)
  }
  for (const [j, u] of types.entries()) {
    const y = values[j]
    for (const op of ['+', '-', '*', '<=', '===', '&', '||', '&&', '>', '!==']) {
      add(`function f(x:${t},y:${u}){return x ${op} y}`)
      add(`const a=(${x}) ${op} (${y})`)
    }
    for (const op of ['=', '+=', '-=']) add(`function f(x:${t},y:${u}){x ${op} y}`)
    add(`const x:${t}=${y}; export const z:${u}=x`)
    add(`let x:${t}=${y}; x=${x}; export const z:${u}=x`)
    add(`function f(flag:boolean){if(flag){return ${x}} return ${y}} export const out:${u}=f(true)`)
  }
  for (const tail of ['', 'return', 'return undefined', 'return console.log()']) {
    add(`function f(flag:boolean):${t}{if(flag){return ${x}} ${tail}}`)
  }
  for (const body of [
    '',
    'return',
    'return undefined',
    'return console.log()',
    'return 2',
    'if(true){return 1}',
    'if(false){return 1}',
    'while(true){}',
  ]) {
    add(`function f():${t}{${body}}`)
  }
}
for (const [type, initial] of Object.entries({
  number: '42',
  string: '"x"',
  boolean: 'true',
  'number[]': '[8]',
  Float32Array: 'new Float32Array([1])',
  'number|undefined': '1',
})) {
  for (const rhs of ['"1"', '+1', 'true', 'null', '"length"', '"0"'])
    add(`function foo(x:${type}){return x[${rhs}]}`)
  for (const ref of ['x', 'x++', '++x', 'x+=1', 'x=1'])
    add(`function foo(x:${type}){if(true){${ref};const x=1}}`)
  for (const test of ['if (true)', 'while(true)', 'if (false)', 'while(false)', 'while(1)'])
    add(`function foo():${type}{${test}{return ${initial}}}`)
}
for (const x of [
  ...values,
  '0',
  '1',
  '1.0',
  '0.0',
  '2',
  '0.5',
  '+2',
  '-2',
  '""',
  "'a'",
  'new Int32Array(2)',
  '[2][0]',
  'false',
  'true',
  '(false)',
  '(true)',
  'true as boolean',
  'Math.floor(1)',
  'console.warn()',
  'null as null',
  'undefined as undefined',
]) {
  add(`function f(){if(${x}){return 3}}`)
  add(`function f():number{if(${x}){return 3}}`)
  add(`const x=(${x}) ? 3 : 4`)
  add(`const x=!(${x})`)
  add(`const x=(${x}) && true`)
  add(`function f():number{while(${x}){return 3}}`)
}
for (const v of ['[1,2]', 'new Uint8Array(2)', '"Hello"']) {
  for (const index of [
    '"1"',
    '"0.5"',
    '"length"',
    '"7"',
    '"01"',
    '"+1"',
    '"0x1"',
    '"-1"',
    '"nope"',
    '1/2',
    '0',
    'true',
    'undefined',
    'null',
  ]) {
    add(`const x=${v};export const n:number=x[${index}]`)
    add(`const x=${v};x[${index}]=1`)
  }
}
for (const value of [
  'true',
  'false',
  'null',
  'undefined',
  '42',
  '"x"',
  'console.log(1)',
  'new Uint8Array()',
  '[3]',
]) {
  add(`const x=(${value}) as number`)
  add(`const x="start" + ${value}`)
  add(`let s="";s+=${value}`)
  add(`const x=new Int32Array(${value})`)
}
for (const [name, ref] of Object.entries({
  Math: 'Math.sqrt(4)',
  console: 'console.log(0)',
  Int32Array: 'new Int32Array(1)',
})) {
  add(`function test(){${ref}; let ${name}=4}`)
  add(`const n=${ref}; let ${name}=4`)
}
const compared = [
  '1',
  '"a"',
  'true',
  'false',
  'null',
  'undefined',
  '[1]',
  'new Int32Array(1)',
  'console.log(1)',
]
for (const op of ['===', '!==', '==', '!=', '<', '>', '<=', '>='])
  for (const x of compared) for (const y of compared) add(`const n=(${x}) ${op} (${y})`)

// A condition can change the type of a parameter in one arm, or in the
// remainder of the function if the other arm returns. Zero is still a number.
for (const [type, initial, missing, read, fallback, result] of [
  ['number', '5', 'undefined', 'x+1', '42', 'number'],
  ['number', '5', 'null', 'x+1', '42', 'number'],
  ['boolean', 'true', 'undefined', '!x', 'false', 'boolean'],
  ['boolean', 'true', 'null', '!x', 'false', 'boolean'],
  ['string', '"ok"', 'undefined', 'x.length', '0', 'number'],
  ['string', '"ok"', 'null', 'x.length', '0', 'number'],
]) {
  const ty = type + '|' + missing
  for (const test of [
    'x',
    '!x',
    '!!x',
    '(x)',
    'x !== ' + missing,
    'x === ' + missing,
    'x == null',
    'x != null',
    'x && x',
  ]) {
    for (const [yes, no] of [
      [read, fallback],
      [fallback, read],
    ]) {
      for (const body of [
        `if(${test}){return ${yes}} return ${no}`,
        `return ${test} ? ${yes} : ${no}`,
        `if(${test}){return ${yes}} else {return ${no}}`,
      ]) {
        add(`function read(x:${ty}):${result}{${body}}`)
        add(`function read(x:${ty}){${body}} export const value:${result}=read(${missing})`)
      }
    }
  }
  for (const x of [initial, missing])
    for (const y of [initial, missing]) {
      for (const kind of ['let', 'const']) {
        add(`${kind} x:${ty}=${x}; export const answer:${result}=${read}`)
        add(`${kind} x:${ty}=${x}; x=${y}; export const answer:${result}=${read}`)
      }
      add(`function change(x:${ty}):${result}{x=${y};return ${read}}`)
      add(`let x:${ty}=${x}; {x=${y};} export const answer:${result}=${read}`)
    }
}
for (const type of [
  'number',
  'string',
  'number|string',
  'number|undefined',
  'void',
  'undefined',
  'void|number',
  'undefined|void',
]) {
  for (const condition of [
    'true',
    'false',
    '(true)',
    '0',
    '1',
    '42',
    '""',
    '"yes"',
    'null',
    'undefined',
    'console.log()',
    'x < 7',
    'x',
  ]) {
    for (const exit of [
      'return 2',
      'return "two"',
      'return undefined',
      'return',
      'return console.log()',
      '',
    ]) {
      for (const stmt of [
        `if(${condition})`,
        `while(${condition})`,
        `for(let i=0;${condition};i++)`,
      ]) {
        add(`function f(x:number):${type}{${stmt}{${exit}}}`)
      }
    }
  }
}
const literals = [
  '1',
  '2',
  '"x"',
  '"y"',
  'true',
  'false',
  'null',
  'undefined',
  '[1]',
  '[2]',
  'new Int32Array(2)',
  'new Uint8Array(2)',
]
for (const op of ['+', '===', '!=', '<', '==', '|', '&&', '||'])
  for (const x of literals)
    for (const y of literals) {
      add(`const a=${x}; export const b=${y}; export const result=a ${op} b`)
      add(`const result=${x} ${op} ${y}`)
    }
for (const type of [
  'boolean',
  'number',
  'string',
  'number[]',
  'string[]',
  'undefined',
  'null',
  'number|undefined',
  'void',
]) {
  for (const x of ['undefined', '1', '[1]', '"abc"', 'console.log()'])
    for (const sign of ['', '-', '+', '~', '!']) add(`const x:${type}=${sign}${x}`)
}
for (const type of ['number|string', 'number|undefined', 'number|null', 'number|boolean']) {
  for (const op of ['=', '+=', '-=', '*='])
    for (const y of ['1', '"test"', 'null', 'false', 'undefined']) {
      add(`function f(x:${type}){x ${op} ${y};return x}`)
      add(`let x:${type}=1;x ${op} ${y};export const a:number=x`)
    }
}

// A bare return in a function returning numbers contributes undefined.
// Inferred types and explicit annotations handle unreachable code differently.
const returns = [
  'return 1',
  'return "yes"',
  'return undefined',
  'return null',
  'return console.log()',
  'return',
  '',
]
for (const type of [
  'number',
  'string',
  'number|string',
  'number|undefined',
  'string|undefined',
  'undefined',
  'null',
  'void',
  'void|number',
  'number|null|undefined',
]) {
  for (const first of returns)
    for (const second of returns)
      for (const condition of ['x', 'true', 'false']) {
        const body = `if(${condition}){${first}} ${second}`
        add(`function measure(x:boolean){${body}} export const value:${type}=measure(false)`)
        add(`function measure(x:boolean):${type}{${body}}`)
      }
}
for (const type of ['number|string', 'number|undefined', 'number|null', 'number|boolean']) {
  for (const value of ['1', '"yes"', 'undefined', 'null', 'false']) {
    for (const statement of ['x++', '++x', 'x--', '--x', 'x+=3', 'x+="text"', 'x-=4', 'x=4']) {
      add(`let x:${type}=${value}; ${statement}`)
      add(`function f(x:${type}){x=${value};${statement}}`)
    }
  }
}
for (const type of [
  'number|undefined',
  'null|number',
  'number|null|undefined',
  'string|undefined',
  'string|null',
  'string|null|undefined',
]) {
  const read = type.includes('string') ? 'x.length' : 'x+1'
  for (const guard of [
    'null === x',
    'x === undefined',
    'x != null',
    'x !== undefined',
    'x !== null',
    'null == x',
    'x == undefined',
    'x',
    '!x',
    '!!x',
    '(x)',
    '!(x==null)',
    '!x || x',
    'x && x',
  ]) {
    for (const [a, b] of [
      [read, '0'],
      ['0', read],
      ['x', '0'],
      ['0', 'x'],
    ]) {
      const output = type.includes('string') && [a, b].includes('x') ? 'string|number' : 'number'
      for (const action of [
        `return ${guard} ? ${a} : ${b}`,
        `if(${guard}){return ${a}}return ${b}`,
        `if(${guard}){return ${a}} else {return ${b}}`,
      ])
        add(`function f(x:${type}):${output}{${action}}`)
    }
  }
}
for (const type of [
  'number',
  'string',
  'number[]',
  'string[]',
  'Float32Array',
  'Float64Array',
  'Int32Array',
]) {
  for (const init of [
    '1',
    '"abc"',
    '[1,2]',
    '["a","b"]',
    'new Float32Array([1,2])',
    'new Int32Array([1,2])',
  ]) {
    for (const suffix of ['[0]', '.length', '["0"]', '[1.2]', '[true]', '[null]', '["length"]']) {
      add(`function f(x:${type}){return x${suffix}} export const value:number=f(${init})`)
    }
  }
}
const mutable = ['1', '"hi"', 'undefined', 'null', 'true', '[2]', '["v"]', 'new Uint8Array(2)']
for (const kind of ['let', 'const'])
  for (const x of mutable) for (const y of mutable) add(`${kind} x=${x}; x=${y}`)

// A syntax error anywhere can suppress semantic diagnostics in tsc. A known
// type error in its own file prevents an incomplete run looking successful.
add('const sentinel:number=false')
const fixtures = [...sources].map(source => {
  const result = checkSource(source)
  return { source, decision: result.ok ? 'accepted' : result.unsupported ? 'deferred' : 'rejected' }
})
const cases = fixtures.slice(0, -1)
const accepted = cases.filter(x => x.decision === 'accepted').length
const rejected = cases.filter(x => x.decision === 'rejected').length
assert.ok(accepted >= 2600 && rejected >= 6617, 'A supported category unexpectedly fell back')
const tmp = join(root, '.tmp')
mkdirSync(tmp, { recursive: true })
const cwd = mkdtempSync(join(tmp, 'tsv-semantics-'))
try {
  for (const [i, item] of fixtures.entries())
    write(join(cwd, 'sample' + i + '.ts'), item.source + '\n')
  write(
    join(cwd, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        noEmit: true,
        strict: true,
        target: 'ES2022',
        module: 'ESNext',
        moduleDetection: 'force',
        skipLibCheck: true,
        types: [],
      },
      include: ['sample*.ts'],
    }),
  )
  const options = ['-p', 'tsconfig.json', '--pretty', 'false']
  const current = checkProject(options, { cwd, stdio: 'pipe' })
  const prior = spawnSync(
    process.execPath,
    [join(root, 'node_modules/typescript-compat/bin/tsc'), ...options],
    { cwd, encoding: 'utf8', maxBuffer: 24 << 20 },
  )
  for (const [name, report] of [
    ['current', current],
    ['prior', prior],
  ]) {
    assert.equal(report.status, 2, report.stderr || report.stdout.slice(-600))
    const errors = new Map()
    for (const line of report.stdout.split('\n')) {
      const match = line.match(/sample(\d+)\.ts\([^)]*\): error TS(\d+)/)
      if (match) errors.set(+match[1], +match[2])
      else if (line.includes('error TS')) throw Error(line)
    }
    assert.equal(
      errors.get(fixtures.length - 1),
      2322,
      name + ' compiler missed a known diagnostic',
    )
    const differences = []
    for (const [i, test] of cases.entries()) {
      if (test.decision === 'deferred') continue
      if (errors.has(i) !== (test.decision === 'rejected'))
        differences.push({ ...test, typescript: errors.get(i) ?? 'accepted' })
    }
    assert.deepEqual(differences.slice(0, 8), [], name + ' differences ' + differences.length)
    console.log(
      name,
      accepted,
      'accepted',
      rejected,
      'rejected',
      cases.length - accepted - rejected,
      'deferred',
    )
  }
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
