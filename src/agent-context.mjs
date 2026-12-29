// A fresh Veyra compiler owns the scanner, dependency graph, edit rules,
// source receipt and splicing. The host checks limits and runs the tests.
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { verifier } from './agent-execution.mjs'

const focusFormat = 'veyra.focus.1'
const patchFormat = 'veyra.patch.1'
const defaultGoal = 'Explain a risk in this function and propose a correction.'
let installed
async function compilerFor(options) {
  if (options.compiler) return options.compiler
  // Offline browser hosts inject a compiler instance. Node loads only the
  // packaged binary. No imports from the JavaScript front end or a CDN.
  const path = 'node:fs/promises'
  installed ??= import(path).then(async ({ readFile }) =>
    createCompiler(await readFile(new URL('../compiler/veyrac.wasm', import.meta.url))),
  )
  return installed
}
function problem(code, message) {
  return Object.assign(Error(message), { code })
}
function bounded(value, name, limit = 2097152) {
  if (typeof value !== 'string' || value.length > limit || /[\u0000\ud800-\udfff]/u.test(value))
    throw problem(
      'A1001',
      'Use valid Unicode text up to ' + limit + ' UTF-16 code units for ' + name + '.',
    )
  return value
}
function units(source, options) {
  const deps = options.dependencies ?? []
  if (!Array.isArray(deps) || deps.length > 63)
    throw problem('A1001', 'Use up to 63 earlier Veyra files.')
  const names = new Set()
  let room = 2097152
  return [...deps, { name: options.file ?? 'main.vey', source }].map(item => {
    const name = typeof item?.name === 'string' ? item.name.split(/[\\/]/).at(-1) : ''
    if (!name?.trim() || name.length > 255 || /[\x00-\x1f\x7f\u2028\u2029]/.test(name))
      throw problem('A1001', 'Give every Veyra file a short name.')
    if (names.has(name))
      throw problem('A1001', 'Use distinct Veyra file names. Duplicate ' + name + '.')
    names.add(name)
    bounded(item?.source, 'the project', room)
    room -= item.source.length
    return { name, source: item.source }
  })
}
function integer(value, max, name, min = 1) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw problem('A1001', 'Choose ' + name + ' from ' + min + ' through ' + max + '.')
  return value
}
function limits(options) {
  return {
    maxBytes: integer(options.maxBytes ?? 16777216, 67108864, 'the declared byte limit', 0),
    budget: integer(options.budget ?? 5000000, 10000000, 'the test budget'),
  }
}
function identifier(raw) {
  const value = bounded(raw, 'the function name', 128)
  if (!/^[\p{L}_][\p{L}\p{N}\p{M}_]*$/u.test(value))
    throw problem('A1002', 'Use a single function name, without parentheses.')
  return value
}
function clip(value, max = 210) {
  if (typeof value !== 'string') return value
  return value.length <= max ? value : value.slice(0, max - 1) + '…'
}
function rejection(format, stage, error) {
  const diagnostic = {
    code: error.code ?? 'A1001',
    message: clip(error.message || 'The change could not be checked.', 360),
  }
  for (const key of ['file', 'line', 'column', 'hint']) {
    if (error[key] !== undefined) diagnostic[key] = clip(error[key])
  }
  if (diagnostic.code === 'V8013')
    diagnostic.hint =
      'Check declared limits, including list capacity. Allow up to 64 MiB if needed.'
  return { format, ok: false, phase: stage, diagnostic }
}
function check(result) {
  if (!result.error) return result
  const n = result.error
  const need = result.minimum > 0 ? ' Allow at least ' + result.minimum + ' prompt bytes.' : ''
  const messages = {
    9001: 'Review the function name and edit limits.',
    9002: 'Choose a function in the editable file.',
    9003: 'The requested source does not fit.' + need + ' Select a smaller function if necessary.',
    9004: 'Replace exactly one function body. Supply any new tests separately.',
    9005: 'Keep the original signature. Send just the body, starting with { or =.',
    9006: 'The source, dependencies or target changed. Request fresh context before patching.',
    9007: 'Pass only additional test blocks in tests.',
    9009: 'Match one unique span of whole tokens inside the function body.',
  }
  throw problem('A' + (n - 8000), messages[n] ?? 'Check the editor inputs.')
}

export async function focus(source, options = {}) {
  let phase = 'input'
  try {
    const files = units(source, options),
      file = files.at(-1).name
    const maxChars = integer(options.maxChars ?? 6000, 65536, 'the prompt limit', 256)
    const limit = limits(options)
    const goal = bounded(options.goal ?? defaultGoal, 'the goal', 1024).trim()
    if (!goal) throw problem('A1001', 'Give the requested change a short description.')
    const target = options.target == null ? null : identifier(options.target)
    const compiler = await compilerFor(options)
    const search = words =>
      check(compiler.prepareEdit(files, { mode: 4, goal: words, ...limit })).functions
    phase = 'original'
    if (!target)
      return {
        format: focusFormat,
        ok: true,
        kind: 'search',
        file,
        functions: search(options.goal ?? ''),
      }
    const args = { target, goal, maxChars, ...limit }
    let result = compiler.prepareEdit(files, { ...args, mode: options.module ? 2 : 0 })
    if (result.error === 9002) {
      return {
        ...rejection(focusFormat, 'target', problem('A1002', 'Choose a function in ' + file + '.')),
        functions: search(target),
      }
    }
    phase = 'scope'
    check(result)
    if (result.kind !== 'contract') {
      const n = result.kind === 'tested' ? 1 : 0
      try {
        const failure = verifier(compiler, limit).suite(
          [{ name: file, source: result.module }],
          n,
          n,
          false,
        )
        if (failure) throw problem('A1010', 'The selected example did not pass its original test.')
      } catch (error) {
        if (options.module) throw error
        result = check(compiler.prepareEdit(files, { ...args, mode: 1 }))
      }
    }
    const { revision, kind, line, endLine, total, shown, omitted, witness, hops, prompt } = result
    return {
      format: focusFormat,
      ok: true,
      file,
      target,
      revision,
      kind,
      line,
      endLine,
      declarations: shown,
      total,
      omitted,
      ...(hops ? { witness: clip(witness), hops } : {}),
      prompt,
      ...(options.module ? { module: result.module } : {}),
    }
  } catch (error) {
    return rejection(focusFormat, phase, error)
  }
}

export async function patchFunction(source, options = {}) {
  let phase = 'input'
  try {
    const files = units(source, options),
      primary = files.at(-1)
    const limit = limits(options)
    const target = identifier(options.target)
    const replacement = bounded(options.replacement, 'the replacement', 65536)
    const { revision, tests, find } = options
    if (tests !== undefined && !bounded(tests, 'the new tests', 65536).trim())
      return rejection(
        patchFormat,
        'new tests',
        problem('A1007', 'Pass only additional test blocks in tests.'),
      )
    if (find !== undefined && !bounded(find, 'the exact text', 8192).trim())
      return rejection(
        patchFormat,
        'replacement',
        problem('A1009', 'Match a unique span of whole tokens inside the function body.'),
      )
    if (!find && !replacement.trim())
      throw problem('A1004', 'Return the new body starting with { or =.')
    const compiler = await compilerFor(options)
    phase = 'replacement'
    const result = compiler.prepareEdit(files, {
      mode: 3,
      target,
      revision,
      replacement,
      tests,
      find,
      ...limit,
    })
    if (result.error === 9006) phase = 'revision'
    if (result.error === 9007) phase = 'new tests'
    check(result)
    const { source: candidate, changed, testsBefore, added, extra } = result
    const input = [...files.slice(0, -1), { ...primary, source: candidate }]
    const run = verifier(compiler, limit)
    phase = 'review'
    const failed = run.suite(input, testsBefore + added, testsBefore, true)
    if (failed) return { format: patchFormat, ...failed, test: clip(failed.test) }
    phase = 'previous body'
    const comparison = run.contrast(files, extra, testsBefore, added)
    return {
      format: patchFormat,
      ok: true,
      phase: 'complete',
      target,
      changed,
      checks: { original: testsBefore, added, publicInterface: true, ...comparison },
      ...(testsBefore === 0 ? { notice: 'No original tests. Check behaviour separately.' } : {}),
      source: candidate,
    }
  } catch (error) {
    return rejection(patchFormat, phase, error)
  }
}
