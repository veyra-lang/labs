// Integrity first. Every implementation must return the expected value on four fixtures
// and again at the end of each batch. Time is reported in nanoseconds per invocation.
import { pairedIndex } from './inputs.mjs'
export function candidate(name, vm) {
  const arrays = vm.arrays || vm
  return { name, code: vm.exports || vm, arrays }
}
export function wasmCandidate(name, ex) {
  const arrays = {}
  for (const [j, key] of Array.from('abrtxyzw').entries()) {
    const Type = j < 4 ? Int32Array : Float64Array
    arrays[key] = new Type(ex.memory.buffer, ex.ptr(j), 4096)
  }
  return { name, code: ex, arrays }
}
export function prime(c, data) {
  const { a, b, x, y } = c.arrays
  a.set(data.a)
  b.set(data.b)
  for (let i = 0; i < 4096; i++) {
    x[i] = a[i] / 256
    y[i] = b[i] / 256
  }
}
export function verify(meta, idx, c, input, v) {
  const wanted = input.results[idx]
  const tolerance = meta.kind === 'double' ? 1e-8 * Math.max(1, Math.abs(wanted)) : 0
  if (!Number.isFinite(v) || Math.abs(v - wanted) > tolerance)
    throw Error(`${c.name} • ${meta.title} • ${input.seed}: ${v} expected ${wanted}`)
}
let sink = 0
// One fixed batch size per competitor and input. Only untimed calibration
// probes choose the count. Keep their full history for independent replay.
export function calibrate(measure, target) {
  const probes = []
  let n = 1
  for (;;) {
    const times = [measure(n), measure(n), measure(n)]
    probes.push([n, ...times])
    const mid = times.sort((a, b) => a - b)[1]
    if (
      probes.length === 8 ||
      ((mid * 100 >= 85 * target || n === 500000) && (mid * 100 <= 135 * target || n === 1))
    )
      return { batch: n, probes }
    const dt = Math.max(1, mid)
    n = Math.min(500000, n * 64, Math.max(1, Math.floor((n * target + Math.floor(dt / 2)) / dt)))
  }
}
export function webSuite(tasks, fixtures, impl, rounds, ms, onRound = () => {}) {
  const n = tasks.length,
    timed = fixtures.at(-1)
  for (const data of fixtures) {
    for (const c of impl) {
      prime(c, data)
      for (let j = 0; j < n; j++) verify(tasks[j], j, c, data, c.code['task' + j]())
    }
  }
  const slots = tasks.map((m, i) =>
    impl.map(c => {
      const f = c.code['task' + i]
      function measure(reps) {
        let last = 0
        const t = performance.now()
        for (let k = 0; k < reps; k++) last = f()
        const elapsed = performance.now() - t
        sink += last
        verify(m, i, c, timed, last)
        return Math.round(elapsed * 1e6)
      }
      const { batch, probes } = calibrate(measure, Math.round(ms * 1e6))
      return { i, key: c.name, batch, probes, elapsed: [], samples: [], measure }
    }),
  )
  const starts = tasks.map(() => new Uint16Array(impl.length))
  const previous = tasks.map(() => [])
  for (let r = 0; r < rounds; r++) {
    for (let j = 0; j < n; j++) {
      const index = (47 * j + 17 * r) % n,
        group = slots[index]
      const first = (index + r) % impl.length
      starts[index][first]++
      for (let k = 0; k < impl.length; k++) {
        const s = group[pairedIndex(index, r, k, impl.length)]
        if (r % 2 === 0) previous[index][k] = s
        else if (s !== previous[index][impl.length - 1 - k])
          throw Error('Candidate order did not reverse')
        const ns = s.measure(s.batch)
        s.elapsed.push(ns)
        s.samples.push(ns / s.batch)
      }
    }
    onRound(r + 1)
  }
  if (
    starts.some(a => Math.max(...a) - Math.min(...a) > 1 || a.reduce((p, x) => p + x, 0) !== rounds)
  )
    throw Error('Unbalanced execution order')
  return slots.flat().map(({ measure, ...r }) => r)
}
