import { cpus, freemem } from 'node:os'
export const now = () => Number(process.hrtime.bigint()) / 1e6
export const round = value => Math.round(value * 100) / 100

// Read host headroom using deltas. An instantaneous load average is not
// enough to distinguish a finished task from sustained CPU pressure.
function usage() {
  let idle = 0,
    total = 0
  for (const { times: t } of cpus()) {
    idle += t.idle
    total += t.idle + t.user + t.nice + t.sys + t.irq
  }
  return { idle, total }
}
export function monitor() {
  let previous = usage()
  return () => {
    const u = usage()
    const idle = (u.idle - previous.idle) / Math.max(1, u.total - previous.total)
    previous = u
    return { idle, freeMiB: freemem() / 1048576 }
  }
}

// Bounded memory even for a million commands. Resolution 1 ms.
export function histogram() {
  const bins = new Uint32Array(5001)
  let n = 0,
    max = 0
  function percentile(p) {
    let left = Math.ceil(n * p)
    for (let i = 0; i < bins.length; i++) if ((left -= bins[i]) <= 0) return i
    return max
  }
  return {
    add(x) {
      bins[Math.max(0, Math.min(bins.length - 1, Math.floor(x)))]++
      max = Math.max(max, x)
      n++
    },
    result() {
      return {
        samples: n,
        p50: percentile(0.5),
        p95: percentile(0.95),
        p99: percentile(0.99),
        max: round(max),
      }
    },
  }
}

export function summarize(samples) {
  const values = samples.slice().sort((a, b) => a - b)
  const quantile = q => round(values[Math.ceil(q * values.length) - 1])
  return {
    mean: round(values.reduce((a, b) => a + b, 0) / values.length),
    p50: quantile(0.5),
    p95: quantile(0.95),
    p99: quantile(0.99),
    max: quantile(1),
  }
}
