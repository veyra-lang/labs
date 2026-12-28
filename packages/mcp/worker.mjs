import { parentPort, workerData } from 'node:worker_threads'
import { focus, patchFunction } from '@veyra-lang/veyra/context'
import { scalar } from './tools.mjs'
import examples from './gen/examples.mjs'

function origin(input) {
  if (input.id !== undefined) {
    const example = examples.find(v => v.id === input.id)
    if (!example) throw RangeError('Choose an ID from veyra_examples.')
    return { source: example.source, file: example.id + '.vey' }
  }
  if (input.source !== undefined) return { source: input.source }
  if (!workerData.project)
    throw Error(
      'Choose an example ID, pass source text, or start veyra-mcp with --source FILE.vey.',
    )
  return workerData.project
}
async function run(name, input) {
  const limits = { budget: input.budget ?? 5000000, maxBytes: (input.memoryKiB ?? 16384) * 1024 }
  switch (name) {
    case 'veyra_focus': {
      const { source, file, dependencies } = origin(input)
      const answer = await focus(source, {
        ...limits,
        file,
        dependencies,
        target: input.target,
        goal: input.goal,
        maxChars: input.maxChars,
      })
      if (!answer.ok) return answer
      if (answer.kind === 'search') return { ok: true, functions: answer.functions }
      return { ok: true, revision: answer.revision, prompt: answer.prompt }
    }
    case 'veyra_patch': {
      const { source, file, dependencies } = origin(input)
      const report = await patchFunction(source, {
        ...limits,
        file,
        dependencies,
        target: input.target,
        revision: input.revision,
        find: input.find,
        replacement: input.replacement,
        tests: input.tests,
      })
      if (!report.ok) return report
      const { checks, changed, notice } = report
      return { ok: true, changed, checks, notice, written: false }
    }
    case 'veyra_guide': {
      const { guide } = await import('@veyra-lang/veyra/guide')
      return { ok: true, ...guide(input.topic ?? 'start') }
    }
    case 'veyra_examples': {
      if (!input.id)
        return {
          ok: true,
          examples: examples.map(({ id, title, purpose }) => ({ id, title, purpose })),
        }
      const example = examples.find(t => t.id === input.id)
      if (!example)
        throw RangeError(
          'Unknown example. Call veyra_examples with no arguments to list the available IDs.',
        )
      return { ok: true, ...example }
    }
    case 'veyra_format': {
      const { format } = await import('@veyra-lang/veyra')
      return { ok: true, source: format(input.source, { file: 'main.vey' }) }
    }
    case 'veyra_check': {
      const { task } = await import('@veyra-lang/veyra/review')
      const data = task(input.source, limits)
      const { version, file, exports: api, compute, views, memory, tests, diagnostic } = data
      return {
        ok: !diagnostic,
        version,
        file,
        exports: api,
        compute,
        views,
        memory,
        tests,
        diagnostic,
        limits,
      }
    }
    case 'veyra_review': {
      const { review } = await import('@veyra-lang/veyra/review')
      return review(input.original, input.proposed, {
        ...limits,
        repair: input.repair === true,
        keepTests: true,
      })
    }
    case 'veyra_trace': {
      const { recordTrace } = await import('@veyra-lang/veyra/trace')
      const { source, test, entry, args, focus, frames = 8 } = input
      return recordTrace(source, {
        ...limits,
        test,
        entry,
        args,
        focus,
        frames,
        traceBytes: 131072,
      })
    }
    case 'veyra_compare': {
      const { compare } = await import('./compare.mjs')
      return compare(input, limits)
    }
    default:
      throw Error('No matching tool.')
  }
}
function send(data) {
  const text = JSON.stringify(data, (key, value) =>
    typeof value === 'number' ? scalar(value) : value,
  )
  if (Buffer.byteLength(text) > 196608)
    throw RangeError('The result exceeds 192 KiB. Use a smaller example or fewer steps.')
  parentPort.postMessage(text)
}
if (parentPort) {
  try {
    send(await run(workerData.name, workerData.input))
  } catch (error) {
    const { code, file, line, column, excerpt, fn, step, actual, expected } = error
    send({
      ok: false,
      diagnostic: {
        code: String(code ?? 'V0001'),
        message: String(error.message).slice(0, 2000),
        file,
        line,
        column,
        excerpt: excerpt?.slice(0, 240),
        fn,
        step,
        actual,
        expected,
      },
    })
  }
}
