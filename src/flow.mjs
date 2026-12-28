import { workerTeam } from './flow-workers.mjs'
import { gpuFlow } from './flow-gpu.mjs'

const active = new WeakSet()
const finite = (n, name) => {
  if (typeof n !== 'number' || !Number.isFinite(Math.fround(n)))
    throw TypeError('Expected a finite real value for ' + name)
  return Math.fround(n)
}
function integer(n, low, high, name) {
  if (!Number.isSafeInteger(n) || n < low || n > high)
    throw RangeError(name + ' must be an integer from ' + low + ' to ' + high + '.')
  return n
}

function plan(vm, name) {
  const descriptor = vm.manifest
  const fn = key => descriptor?.functions?.find(f => f.name === key)
  const entry = fn(name)
  const flow = descriptor?.flows?.find(item => item.name === name)
  if (!entry || typeof vm.exports[name] !== 'function') throw Error('Unknown entry ' + name)
  const calls = flow
    ? flow.stages
    : [{ kernel: name, args: entry.params.map((p, index) => ({ index })) }]
  if (!calls.length || calls.length > 2048) throw RangeError('Invalid flow length.')
  const stages = calls.map(({ kernel: key, args }) => {
    const kernel = descriptor.compute.find(k => k.name === key)
    const definition = fn(key)
    if (!kernel || !definition || definition.params.length !== args.length)
      throw TypeError('Expected a checked kernel or flow, received ' + key)
    const mapping = args.map(arg => {
      if (Object.hasOwn(arg, 'index')) {
        const index = integer(arg.index, 0, entry.params.length - 1, 'Flow parameter')
        return values => values[index]
      }
      const value = finite(arg.value === '-0' ? -0 : arg.value, 'kernel argument')
      return () => value
    })
    return { kernel, definition, resolve: values => mapping.map(arg => arg(values)) }
  })
  function parameters(args) {
    if (args.length > entry.params.length) throw TypeError('Too many arguments for ' + name)
    const values = entry.params.map((p, i) =>
      finite(args[i] === undefined ? p.default : args[i], p.name),
    )
    return { values, resolved: stages.map(step => step.resolve(values)) }
  }
  return { stages, parameters }
}

function singleThread(vm, name) {
  return {
    backend: 'wasm',
    workers: 0,
    memoryBytes: 0,
    inputBytes: 0,
    outputBytes: 0,
    run(times, parameters, values) {
      for (let i = 0; i < times; ++i) vm.exports[name](...values)
    },
    dispose() {},
  }
}

/** Prepare once. Repeat an entire ordered sequence without copying its
 * intermediate columns back into the parent between stages. */
export async function prepareFlow(vm, name, options = {}) {
  const { stages, parameters } = plan(vm, name)
  const backend = options.backend ?? 'auto'
  if (!['auto', 'webgpu', 'workers', 'wasm'].includes(backend))
    throw TypeError('Invalid flow backend.')
  const defaults = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency || 4) - 1))
  const config = {
    ...options,
    workers: integer(options.workers ?? defaults, 1, 64, 'workers'),
    timeout: integer(options.timeout ?? 15000, 1, 600000, 'timeout'),
    maxWorkerBytes: integer(options.maxWorkerBytes ?? 134217728, 0, 2147483647, 'maxWorkerBytes'),
  }
  const { signal } = options
  signal?.throwIfAborted()
  const reasons = []
  const rows = Math.max(...stages.map(s => s.kernel.range?.rows ?? 0))
  const candidates =
    backend !== 'auto'
      ? [backend]
      : vm.exports.$fuel || vm.inspector
        ? ['wasm']
        : rows < 4096 && !stages.some(s => s.kernel.kind !== 'each')
          ? ['wasm']
          : options.workers > 1
            ? ['workers', 'webgpu', 'wasm']
            : ['webgpu', 'wasm']
  let runner,
    closed = false,
    busy = false,
    last = null
  for (const key of candidates) {
    try {
      runner =
        key === 'webgpu'
          ? await gpuFlow(vm, stages, config)
          : key === 'workers'
            ? await workerTeam(vm, stages, config)
            : singleThread(vm, name)
      break
    } catch (error) {
      if (backend !== 'auto') throw error
      reasons.push(key + ' unavailable. ' + error.message)
      signal?.throwIfAborted()
    }
  }
  function dispose() {
    if (closed) return
    closed = true
    signal?.removeEventListener('abort', dispose)
    runner.dispose()
  }
  signal?.addEventListener('abort', dispose, { once: true })
  if (signal?.aborted) {
    dispose()
    signal.throwIfAborted()
  }
  async function repeat(times, ...args) {
    if (closed) throw Error('This flow has been disposed.')
    if (busy || active.has(vm)) throw Error('Await the previous dispatch on this instance.')
    integer(times, 1, Math.floor(8192 / stages.length), 'iterations')
    const { values, resolved } = parameters(args)
    busy = true
    active.add(vm)
    const start = performance.now()
    try {
      try {
        await runner.run(times, resolved, values)
      } catch (error) {
        if (closed || backend !== 'auto' || runner.backend === 'wasm') throw error
        // Workers and WebGPU only commit after the last operation completes.
        // On device loss the parent still has a consistent starting point.
        reasons.push(runner.backend + ' stopped. ' + error.message)
        runner.dispose()
        runner = singleThread(vm, name)
        await runner.run(times, resolved, values)
      }
      last = Object.freeze({
        name,
        backend: runner.backend,
        workers: runner.workers,
        iterations: times,
        passes: stages.length * times,
        milliseconds: performance.now() - start,
        inputBytes: runner.inputBytes,
        outputBytes: runner.outputBytes,
        extraBytes: runner.memoryBytes,
      })
      return last
    } finally {
      busy = false
      active.delete(vm)
    }
  }
  return {
    get backend() {
      return runner.backend
    },
    get workers() {
      return runner.workers
    },
    get extraBytes() {
      return runner.memoryBytes
    },
    get last() {
      return last
    },
    get reason() {
      return reasons.join(' ')
    },
    stages: Object.freeze(stages.map(s => s.kernel.name)),
    run: (...args) => repeat(1, ...args),
    repeat,
    dispose,
  }
}
