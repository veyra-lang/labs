// The CLI owns local files and output. This worker gets text only.
import { parentPort, workerData } from 'node:worker_threads'
import { focus, patchFunction } from './agent-context.mjs'
if (parentPort) {
  const { command, source, options } = workerData
  const inspect = command === 'focus' ? focus : patchFunction
  parentPort.postMessage(await inspect(source, options))
}
