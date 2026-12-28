import { Worker } from 'node:worker_threads'
import { definitions, validateCall } from './tools.mjs'
export { definitions }
export const deadlineMs = 5000

export async function inspect(name, input = {}, opts = {}) {
  validateCall(name, input)
  opts.signal?.throwIfAborted()
  const timeout = opts.timeout ?? deadlineMs
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > deadlineMs)
    throw RangeError('Choose a timeout between 1 ms and 5,000 ms.')
  // Isolate both compilation and execution. A fresh worker holds no
  // previous program, test case, browser handle or client credentials.
  const attached =
    (name === 'veyra_focus' || name === 'veyra_patch') &&
    input.id === undefined &&
    input.source === undefined
  const project = attached
    ? typeof opts.project === 'function'
      ? opts.project()
      : opts.project
    : undefined
  const worker = new Worker(new URL('./worker.mjs', import.meta.url), {
    workerData: { name, input, project },
    env: {},
    execArgv: [],
    stdout: true,
    stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
  })
  let timer, cancel
  try {
    return await new Promise((resolve, reject) => {
      cancel = () => reject(Error('Request cancelled.'))
      opts.signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(
        () =>
          reject(
            Error(
              'The calculation reached its wall-clock limit. Try a smaller program or fewer steps.',
            ),
          ),
        timeout,
      )
      worker.on('error', () =>
        reject(Error('The analysis worker stopped. Check input size and memory requirements.')),
      )
      worker.once('exit', () =>
        reject(Error('The analysis worker ended without returning a result.')),
      )
      worker.once('message', message => {
        try {
          resolve(JSON.parse(message))
        } catch {
          reject(Error('Invalid analysis result.'))
        }
      })
    })
  } finally {
    clearTimeout(timer)
    if (cancel) opts.signal?.removeEventListener('abort', cancel)
    await worker.terminate()
  }
}
