// Receive the same two modules used by the page. Only the fixed guide
// program runs here. Include the check after timing in the same worker.
import { instantiate } from '../../src/index.mjs'

const median = values => {
  const a = values.slice().sort((x, y) => x - y)
  return (a[7] + a[8]) / 2
}
function compare({ binary, scalar, args }) {
  const pair = [binary, scalar].map(b => instantiate(b))
  const expected = pair[0].call('main', ...args)
  if (pair[1].call('main', ...args) !== expected) throw Error('Different peak delays.')
  const reference = new Uint8Array(pair[0].exports.memory.buffer).slice()
  const check = () => {
    for (const vm of pair) {
      const bytes = new Uint8Array(vm.exports.memory.buffer)
      if (reference.length !== bytes.length || reference.some((v, i) => bytes[i] !== v))
        throw Error('Memory differed between builds.')
    }
  }
  check()
  const timed = (fn, count) => {
    let answer
    const start = performance.now()
    for (let i = 0; i < count; i++) answer = fn()
    const elapsed = performance.now() - start
    if (answer !== expected) throw Error('Peak moved during the run.')
    return elapsed
  }
  const fns = pair.map(vm => vm.exports.align)
  for (const fn of fns) timed(fn, 32)
  let count = 16
  // Bound both the calibration and the number of calls on a slow device.
  while (count < 4096) {
    const times = fns.map(fn => timed(fn, count))
    if (Math.min(...times) >= 2 || Math.max(...times) > 36) break
    count *= 2
  }
  const rounds = Array.from({ length: 16 }, (_, i) => {
    const order = i % 2 ? [1, 0] : [0, 1]
    const times = []
    for (const index of order) times[index] = timed(fns[index], count)
    return { first: i % 2 ? 'scalar' : 'grouped', groupedMs: times[0], scalarMs: times[1] }
  })
  check()
  const fastUs = (median(rounds.map(r => r.groupedMs)) * 1000) / count
  const plainUs = (median(rounds.map(r => r.scalarMs)) * 1000) / count
  if (!(Math.min(fastUs, plainUs) > 0))
    throw Error('Browser clock is too coarse. Try a different browser.')
  return { expected, count, rounds, fastUs, plainUs, bytesChecked: reference.length }
}
onmessage = ({ data }) => {
  try {
    postMessage(compare(data))
  } catch (e) {
    postMessage({ error: e.message })
  }
}
