import { parentPort, workerData } from 'node:worker_threads'
import { execute } from './operations.mjs'

parentPort.postMessage(execute(workerData))
parentPort.close()
