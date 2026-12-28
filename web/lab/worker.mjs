import { sweep } from './probes.mjs'
import { changedLines } from './review-diff.mjs'
import { counterexample } from '../../src/counterexample.mjs'
import { compareBuilds } from './comparison.mjs'
import {
  compile,
  instantiate,
  supportsSIMD,
  format,
  collection,
  bigInteger,
} from '../../src/index.mjs'
import { task as prepareTask, review } from '../../src/review.mjs'
import { recordTrace } from '../../src/trace.mjs'
import { parseArguments } from '../../src/arguments.mjs'
import { createFrontend } from '../../packages/typescript/engine.mjs'
import { accelerate } from '../../packages/typescript/kernels.mjs'
import { runData } from '../runs/data.mjs'
import { captureViews } from '../../src/views.mjs'
import tsv from '../../packages/typescript/compiler.wasm'

// This worker accepts source text only. It never accepts a Wasm binary or
// evaluates JavaScript text. The parent terminates it after each job.
onmessage = ({ data }) => {
  const { job, source, values, entry, step, language } = data
  try {
    if (typeof source !== 'string' || source.length > 65536)
      throw RangeError('Limit the source to 65,536 characters.')
    if (job === 'compile-report') {
      const output = compareBuilds(data, () =>
        Uint8Array.from(atob(__VEYRAC__), c => c.charCodeAt(0)),
      )
      return postMessage(
        output,
        output.records.filter(v => v.bytes).map(v => v.bytes.buffer),
      )
    }
    if (job === 'task') {
      const dataOut = prepareTask(source, {
        file: 'main.vey',
        goal: data.goal,
        budget: 10000000,
        maxBytes: 16 * 1024 * 1024,
      })
      return postMessage({ prompt: dataOut.prompt, errorNote: !!dataOut.diagnostic })
    }
    if (job === 'review') {
      if (typeof data.candidate !== 'string' || data.candidate.length > 65536)
        throw RangeError('Limit the proposal to 65,536 characters.')
      const report = review(source, data.candidate, {
        repair: data.repair === true,
        keepTests: true,
        budget: 10000000,
        maxBytes: 16 * 1024 * 1024,
      })
      const change = changedLines(source, report.candidate ?? data.candidate)
      return postMessage({ report, change })
    }
    if (language === 'ts') {
      const start = performance.now()
      const frontend = createFrontend(tsv)
      const check = frontend.check(source, 'module.ts', { readable: true })
      if (check.ok) {
        const { kernels, skipped } = accelerate(source, frontend)
        return postMessage({
          type: 'ts',
          code: check.code,
          positioned: check.positioned,
          engine: 'veyra',
          tokens: check.tokens,
          erased: check.erased,
          elapsed: performance.now() - start,
          skipped: skipped.slice(0, 8),
          kernels: kernels
            .slice(0, 8)
            .map(k => ({ ...k, module: compile(k.src, { metadata: false }).bytes })),
        })
      }
      const { line, column, reason, code } = check.diagnostic
      return postMessage({
        unsupported: check.unsupported,
        error: `module.ts:${line}:${column}   TSV${code}\n${reason}`,
        line,
        column,
      })
    }
    if (job === 'sweep')
      return postMessage({ type: 'sweep', table: sweep(source, entry, values, data.range) })
    if (job === 'format') {
      const formatted = format(source)
      if (formatted.length > 65536)
        throw RangeError(
          'Formatted source exceeds the editor limit. Download the file and use veyra fmt.',
        )
      return postMessage({ type: 'format', source: formatted })
    }
    if (job === 'trace') {
      if (
        data.test &&
        (typeof data.replayText !== 'string' || source.length + data.replayText.length > 65536)
      )
        throw RangeError('That test and source exceed the editor limit.')
      const input = data.test
        ? [
            { name: 'main.vey', source },
            { name: 'replay.vey', source: data.replayText },
          ]
        : source
      const report = recordTrace(input, {
        entry,
        args: data.test ? [] : values,
        test: data.test,
        maxBytes: 16 * 1024 * 1024,
      })
      return postMessage({ type: 'trace', report })
    }
    const start = performance.now()
    const debug = job === 'step' || job === 'test'
    const artifact = compile(source, {
      file: 'main.vey',
      simd: supportsSIMD(),
      debug,
      tests: job === 'test' || job === 'check',
      maxBytes: 16 * 1024 * 1024,
      fuel: job === 'save' ? false : 28000000,
    })
    const compiled = performance.now()
    const { manifest } = artifact
    if (job === 'save')
      return postMessage({ type: 'save', bytes: artifact.bytes }, [artifact.bytes.buffer])
    let machine = instantiate(artifact)
    let result = null,
      trace = [],
      locals = null,
      fault = null,
      checks = [],
      steps = 0,
      coverage
    const t = performance.now()
    if (job === 'test') {
      if (!manifest.tests.length)
        throw Error('No tests in this file. Add test "sum" { assert main() == 385 }.')
      if (manifest.tests.length > 100)
        throw Error('The playground supports up to 100 tests per file.')
      const reached = new Map()
      for (const test of manifest.tests) {
        const vm = instantiate(machine.module)
        machine = vm
        vm.inspector.watch({ coverage: true, trace: 9 })
        const name =
          test.title +
          (test.samples ? ' · ' + test.samples.count + ' samples, seed ' + test.samples.seed : '')
        try {
          vm.call(test.name)
          checks.push({ name, ok: true })
        } catch (error) {
          const replay = counterexample(source, test, error, {
            file: 'main.vey',
            maxBytes: 16 * 1024 * 1024,
          })
          checks.push({ name, ok: false, error: String(error), replay })
          fault = error
          break
        } finally {
          for (const site of vm.inspector.coverage())
            if (!reached.has(site.id) || site.hits) reached.set(site.id, site)
        }
      }
      trace = machine.inspector.history()
      steps = machine.inspector.steps
      const missed = [...reached.values()].filter(s => !s.hits)
      coverage = {
        covered: reached.size - missed.length,
        total: reached.size,
        missed: missed.slice(0, 15),
      }
    } else if (job !== 'check') {
      const args = parseArguments(manifest, entry, values)
      if (machine.inspector) machine.inspector.watch({ trace: 9, step })
      try {
        result = machine.call(entry, ...args)
      } catch (err) {
        fault = err
        if (!debug && err instanceof WebAssembly.RuntimeError) {
          // Reproduce a trap in a fresh instrumented instance for a source diagnostic.
          try {
            const diagnostic = instantiate(
              compile(source, {
                file: 'main.vey',
                debug: true,
                maxBytes: 16 * 1024 * 1024,
                fuel: 28000000,
              }),
            )
            diagnostic.call(entry, ...args)
          } catch (detail) {
            if (detail.line) fault = detail
          }
        }
      }
      if (machine.inspector) {
        trace = machine.inspector.history()
        steps = machine.inspector.steps
      }
    }
    const elapsed = performance.now() - t
    const globals = Object.fromEntries(
      manifest.globals
        .slice(0, 80)
        .filter(v => !v.name.startsWith('$') && !v.name.startsWith('_seq_'))
        .map(v => [v.name, machine.exports[v.name].value]),
    )
    const paused = fault?.code === 'V0000'
    if (fault?.locals) locals = fault.locals
    postMessage({
      type: job,
      views:
        manifest.views && (job === 'run' || job === 'step') && (!fault || paused)
          ? captureViews(machine)
          : null,
      picture:
        !manifest.views && job === 'run' && !fault ? runData(machine, data.sample, result) : null,
      paused,
      result,
      checks,
      coverage,
      trace,
      steps,
      locals,
      globals,
      line: fault?.line,
      column: fault?.column,
      error: fault && !paused ? String(fault) : null,
      elapsed,
      compile: compiled - start,
      bytes: artifact.bytes.length,
      footprint: manifest.footprint,
      memoryNow: machine.exports.memory?.buffer.byteLength ?? 0,
      growth: manifest.growth,
      ops: manifest.optimizations.slice(0, 48),
      functions: manifest.functions.map(f => f.name).slice(0, 100),
      decimals: (manifest.big ?? []).slice(0, 8).map(spec => {
        const value = bigInteger(machine, spec.name).string()
        return {
          name: spec.name,
          digits: value.replace(/^-/, '').length,
          value: value.length > 8192 ? value.slice(0, 8188) + '…' : value,
        }
      }),
      collections: (manifest.collections ?? []).slice(0, 18).map(spec => {
        const data = collection(machine, spec.name)
        return {
          name: spec.name,
          kind: data.kind,
          length: data.length,
          capacity: data.capacity,
          limit: data.limit,
          sample:
            data.kind === 'text' && data.length <= 1024
              ? data.string()
              : Array.from({ length: Math.min(data.length, 6) }, (_, i) => data.at(i)),
        }
      }),
      arrays: manifest.arrays
        .filter(a => !a.name.startsWith('_seq_') && !a.name.startsWith('_wide_'))
        .slice(0, 18)
        .map(v => ({
          name: v.name,
          values: Array.from(machine.arrays[v.name].subarray(0, 6)),
          size: v.size,
        })),
    })
  } catch (error) {
    postMessage({ error: String(error), line: error.line, column: error.column })
  }
}
