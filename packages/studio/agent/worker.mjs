import { parentPort, workerData } from 'node:worker_threads'
import { inspect } from './inspect.mjs'
const { recording, tool, args } = workerData
try {
  const result = await inspect(recording, tool, args)
  parentPort.postMessage(result)
} catch (e) {
  const message =
    e.name === 'SyntaxError'
      ? 'Expected an exported JSON recording.'
      : String(e.message).split('\n')[0].slice(0, 240)
  parentPort.postMessage({ ok: false, diagnostic: { code: 'V_REPLAY', message } })
}
