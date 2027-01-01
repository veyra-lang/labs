// Compare the same bounded integer rules. Compile only a short expression
// with two variables. Reject declarations, imports, loops, calls into the
// host, strings and comments before passing an answer to any compiler.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { attempts, hash, extract, conditions, compilerHash } from '../cases.mjs'
import { tasks, argumentsSet, languages, text } from './tasks.mjs'

export { attempts, hash, compilerHash, conditions }
export const ids = languages.flatMap(lang => [...tasks.keys()].map(k => lang + '/' + k))
export const inputs = argumentsSet.length ** 2
const cc = createCompiler(
  readFileSync(
    process.env.EXAM_VEYRA_WASM || new URL('../../../compiler/veyrac.wasm', import.meta.url),
  ),
)
const label = { veyra: 'Veyra', moonbit: 'MoonBit', zig: 'Zig' }
function split(id) {
  const [lang, key] = id.split('/')
  if (!ids.includes(id)) throw Error('Unknown exercise ' + id)
  return { lang, task: tasks.get(key) }
}
function render(lang, name, expr) {
  switch (lang) {
    case 'veyra':
      return 'pub fn ' + name + '(x: int, y: int) -> int = ' + expr
    case 'zig':
      return 'export fn ' + name + '(x: i32, y: i32) i32 { return ' + expr + '; }'
    case 'moonbit':
      return 'pub fn ' + name + '(x : Int, y : Int) -> Int { ' + expr + ' }'
  }
}
const example = lang =>
  [
    render(lang, 'mix', '3 * x + y - 4'),
    render(lang, 'offset', '(x + 1) * (y - 2)'),
    render(
      lang,
      'choose',
      lang === 'zig'
        ? 'if (x < 2) y else x'
        : lang === 'moonbit'
          ? 'if x < 2 { y } else { x }'
          : 'x < 2 ? y : x',
    ),
    render(
      lang,
      'equal',
      lang === 'zig'
        ? 'if (x == y) 4 else 6'
        : lang === 'moonbit'
          ? 'if x == y { 4 } else { 6 }'
          : 'x == y ? 4 : 6',
    ),
    render(lang, 'total', 'x * (y + 1)'),
  ].join('\n')
export async function prompt(id, condition, history = []) {
  const { lang, task } = split(id)
  if (!conditions.includes(condition) || history.length >= attempts(condition))
    throw Error('Invalid condition or round.')
  const lines = [
    'Update one integer expression in ' +
      label[lang] +
      '. Both inputs are integers from 0 to 128 inclusive.',
    task.goal,
    'Return only the replacement expression. Use x, y, integers, comparisons, arithmetic, parentheses and conditional expressions. No new variables, comments, calls, function signature or markdown.',
    ...(condition === 'bare' ? [] : ['Examples in ' + label[lang], example(lang)]),
    'Current code',
    render(lang, 'solve', text(task.old, lang)),
  ]
  if (history.length) {
    const last = history.at(-1)
    lines.push(
      'Previous answer',
      last.answer,
      'Local check',
      last.feedback,
      'Return only the corrected expression.',
    )
  }
  return lines.join('\n\n')
}

export function expression(answer) {
  let value = extract(answer)
    .replace(/^return\s+/, '')
    .replace(/;$/, '')
    .trim()
  if (!value || value.length > 512 || /\/\*|\/\/|\*\/|\+\+|--/.test(value)) return null
  // Scan whole identifiers, including mixed name/digit spellings.
  const parts = value.match(/[A-Za-z_][A-Za-z_0-9]*|[0-9]+|[^\s]/g) ?? []
  if (parts.length > 96) return null
  const stack = []
  for (const word of parts) {
    if (word === '{' || word === '(') stack.push(word)
    if (stack.length > 12) return null
    if (word === '}' && stack.pop() !== '{') return null
    if (word === ')' && stack.pop() !== '(') return null
    if (!/^(?:x|y|if|else|and|or|[0-9]{1,6}|[-+*/%?{}()!<>=:&|])$/.test(word)) return null
  }
  return stack.length ? null : value
}

const workspace = mkdtempSync(join(tmpdir(), 'veyra-matched-'))
process.once('exit', () => rmSync(workspace, { recursive: true, force: true }))
const memo = new Map()
const zig = process.env.EXAM_ZIG || 'zig'
const moon = process.env.EXAM_MOONC || 'moonc'
function command(binary, args) {
  const result = spawnSync(binary, args, {
    cwd: workspace,
    timeout: 15000,
    encoding: 'utf8',
    maxBuffer: 65536,
  })
  if (result.error) throw result.error
  if (result.signal) throw Error('Tool stopped ' + result.signal)
  return result
}
export function versions() {
  const meta = [command(zig, ['version']), command(moon, ['-v'])]
  for (const p of meta) assert.equal(p.status, 0, p.stderr)
  return {
    zig: meta[0].stdout.trim(),
    moonbit: (meta[1].stdout + meta[1].stderr).trim(),
    compilerHash,
  }
}
function build(lang, code) {
  if (lang === 'veyra') {
    try {
      return cc.compile(code, { metadata: false, checked: true, maxBytes: 65536 }).bytes
    } catch (e) {
      if (!e.code) throw e
      return String(e.code) + ' ' + e.message
    }
  }
  const source = lang === 'zig' ? 'task.zig' : 'task.mbt'
  writeFileSync(join(workspace, source), code + '\n')
  let compile
  if (lang === 'zig') {
    compile = command(zig, [
      'build-exe',
      source,
      '-target',
      'wasm32-freestanding',
      '-O',
      'ReleaseSmall',
      '-fno-entry',
      '--export=solve',
      '-femit-bin=answer.wasm',
    ])
  } else {
    if (!process.env.EXAM_MOON_CORE)
      throw Error('Specify the compiled MoonBit core bundle with EXAM_MOON_CORE.')
    const bundle = resolve(process.env.EXAM_MOON_CORE)
    const base = join(bundle, 'builtin/builtin'),
      prelude = join(bundle, 'prelude/prelude')
    compile = command(moon, [
      'build-package',
      source,
      '-pkg',
      'challenge',
      '-target',
      'wasm',
      '-i',
      base + '.mi',
      '-i',
      prelude + '.mi',
      '-o',
      'task.core',
    ])
    if (compile.status === 0) {
      compile = command(moon, [
        'link-core',
        base + '.core',
        prelude + '.core',
        'task.core',
        '-main',
        'challenge',
        '-target',
        'wasm',
        '-exported_functions',
        'solve',
        '-o',
        'answer.wasm',
      ])
    }
  }
  if (compile.status !== 0) {
    const issue =
      compile.stderr.split('\n').find(l => l.includes('error:') || l.includes('[E')) ??
      compile.stderr.split('\n')[0]
    return issue
      .replaceAll(workspace, '<build>')
      .replace(/\/[^\s:]+\/task\./g, 'task.')
      .slice(0, 320)
  }
  return readFileSync(join(workspace, 'answer.wasm'))
}

const domain = Array.from({ length: 129 }, (_, i) => i)
export async function check(id, answer, exhaustive = false) {
  const { lang, task } = split(id)
  const expr = expression(answer)
  if (!expr)
    return {
      ok: false,
      code: 'format',
      feedback:
        'Return one bounded expression with x and y. No declarations, calls, strings, comments or function signature.',
    }
  const key = (exhaustive ? 'full/' : '') + id + '\n' + expr
  if (memo.has(key)) return memo.get(key)
  const bytes = build(lang, render(lang, 'solve', expr))
  let result = { ok: true }
  if (typeof bytes === 'string') {
    result = { ok: false, code: 'compile', feedback: bytes }
  } else {
    const module = new WebAssembly.Module(bytes)
    assert.equal(WebAssembly.Module.imports(module).length, 0)
    const f = new WebAssembly.Instance(module).exports.solve
    assert.equal(f.length, 2)
    try {
      const values = exhaustive ? domain : argumentsSet
      outer: for (const x of values)
        for (const y of values) {
          if (f(x, y) !== task.expected(x, y)) {
            result = {
              ok: false,
              code: 'held-out',
              feedback: 'The expression compiled, but did not satisfy the requested rule.',
            }
            break outer
          }
        }
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError)) throw e
      result = {
        ok: false,
        code: 'trap',
        feedback: 'An integer operation trapped on a valid input.',
      }
    }
  }
  memo.set(key, result)
  return result
}
export async function calibrate(id) {
  const { lang, task } = split(id)
  const good = await check(id, text(task.answer, lang))
  assert.ok(good.ok, id + ' ' + good.feedback)
  assert.ok((await check(id, text(task.answer, lang), true)).ok, id + ' full-domain control')
  const old = await check(id, text(task.old, lang))
  assert.equal(old.code, 'held-out', id + ' ' + old.feedback)
  const bare = hash(await prompt(id, 'bare'))
  const examples = hash(await prompt(id, 'examples'))
  assert.equal(examples, hash(await prompt(id, 'feedback')))
  return { id, bare, examples }
}
