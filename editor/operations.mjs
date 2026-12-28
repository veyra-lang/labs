// This entry runs in a short-lived worker. It receives source text, never an
// editor URI, a shell command, a workspace path or a user-supplied host import.
import { compile, instantiate, supportsSIMD, version } from '../src/index.mjs'
import { parseArguments } from '../src/arguments.mjs'
import { review, task } from '../src/review.mjs'
import { recordTrace } from '../src/trace.mjs'
import { baselineName } from './project.mjs'
import { counterexample } from '../src/counterexample.mjs'

const file = 'current.vey'
const maxBytes = 64 * 1024 * 1024,
  budget = 10000000
const limits = { maxBytes, budget }
const base = { file, maxBytes, fuel: budget }

function source(text, other = 0) {
  if (typeof text !== 'string' || text.length + other > 512000)
    throw RangeError('Choose a program up to 512,000 UTF-16 code units.')
  return text
}

function program(request) {
  const text = source(request.source)
  if (request.units === undefined) return { text, input: text, dependencies: [], shared: 0 }
  const { units, index, action } = request
  if (
    !Array.isArray(units) ||
    !Number.isInteger(index) ||
    !units[index] ||
    units[index].source !== text
  )
    throw Error('The active document no longer matches the linked project.')
  const labels = new Set()
  let size = 0
  for (const unit of units) {
    const name = unit?.name
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      /[\\/\x00-\x1f\x7f]/.test(name) ||
      labels.has(name)
    )
      throw Error('Use distinct file names without folder paths.')
    labels.add(name)
    size += source(unit.source, size).length
  }
  if ((action === 'task' || action === 'review') && index !== units.length - 1)
    throw Error('Choose the main document to review an edit.')
  return {
    text,
    input: units,
    name: units[index].name,
    dependencies: units.slice(0, -1),
    shared: size - text.length,
  }
}

function fault(err) {
  const out = {
    message: String(err.message ?? err),
    code: err.code ?? 'V0001',
    file: err.file ?? file,
  }
  for (const name of [
    'hint',
    'line',
    'column',
    'length',
    'fn',
    'actual',
    'expected',
    'operator',
    'index',
    'buffer',
    'stream',
  ])
    if (err[name] !== undefined) out[name] = err[name]
  if (err.locals) out.locals = Object.fromEntries(Object.entries(err.locals).slice(0, 32))
  return out
}

function invoke(text, { entry, args = [] }) {
  const artifact = compile(text, { ...base, debug: true })
  const signature = artifact.manifest.functions.find(f => f.name === entry)
  if (!signature || entry.startsWith('$')) throw Error('Choose a public function.')
  const params = parseArguments(artifact.manifest, entry, args.map(String))
  const vm = instantiate(artifact)
  const value = vm.call(entry, ...params)
  return {
    entry,
    ok: true,
    result: value === undefined ? 'void' : Object.is(value, -0) ? '-0' : String(value),
    memory: vm.exports.memory?.buffer.byteLength ?? 0,
    type: signature.result,
  }
}

function checks(text, { testId, testIds }) {
  const debug = compile(text, { ...base, tests: true, debug: true })
  const selection = Array.isArray(testIds)
    ? new Set(testIds)
    : testId == null
      ? null
      : new Set([testId])
  const tests = debug.manifest.tests.filter(t => !selection || selection.has(t.name))
  if (selection && tests.length !== selection.size) throw Error('The selected tests have changed.')
  if (!tests.length)
    throw Error(
      testId == null ? 'No tests in this document.' : 'The selected test no longer exists.',
    )
  if (tests.length > 512) throw RangeError('Run at most 512 tests at a time.')
  const release = compile(text, { ...base, tests: true, simd: supportsSIMD() })
  const modes = [
    ['debug', new WebAssembly.Module(debug.bytes)],
    ['optimized', new WebAssembly.Module(release.bytes)],
  ]
  const results = []
  let attemptedReplay = false
  for (const test of tests) {
    const row = {
      testId: test.name,
      title: test.title,
      line: test.line,
      invocations: test.samples?.count ?? 1,
      ok: true,
      group: 'current',
    }
    for (const [build, mod] of modes) {
      try {
        instantiate(mod).call(test.name)
      } catch (err) {
        row.ok = false
        row.build = build
        row.diagnostic = fault(err)
        if (build === 'debug' && test.samples && !attemptedReplay) {
          attemptedReplay = true
          row.replay = counterexample(text, test, err, base)
        }
        break
      }
    }
    results.push(row)
  }
  return { checks: results, ok: results.every(item => item.ok) }
}

export function execute(request) {
  try {
    const { text, input, name, dependencies, shared } = program(request)
    switch (request.action) {
      case 'run':
        return invoke(input, request)
      case 'tests':
        return checks(input, request)
      case 'review':
        return review(source(request.original, shared), text, {
          ...limits,
          dependencies,
          originalFile: baselineName(request.units),
          candidateFile: name ?? 'candidate.vey',
          repair: request.repair === true,
        })
      case 'task': {
        const result = task(text, {
          ...limits,
          dependencies,
          file: name ?? 'original.vey',
          goal: request.goal,
        })
        return {
          ok: !result.diagnostic,
          prompt: result.prompt,
          checks: result.tests ?? [],
          diagnostic: result.diagnostic,
        }
      }
      case 'trace': {
        const options = { ...limits, file, frames: 220, traceBytes: 2 * 1024 * 1024 }
        if (request.test != null) options.test = request.test
        else {
          if (typeof request.entry !== 'string' || request.entry.startsWith('$'))
            throw Error('Choose a public function.')
          options.entry = request.entry
          options.args = request.args ?? []
        }
        const report = recordTrace(input, options)
        return { ok: report.ok, report, diagnostic: report.fault }
      }
      default:
        throw TypeError('Unknown Veyra action.')
    }
  } catch (error) {
    return { ok: false, version, diagnostic: fault(error) }
  }
}
