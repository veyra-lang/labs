#!/usr/bin/env node
import { loopback } from './lib/bench.mjs'

if (process.argv.includes('--help')) {
  console.log(
    'veyra-relay-test [--quick] [--json]\nThree isolated servers on 127.0.0.1. No target URLs are accepted.',
  )
} else if (process.argv.slice(2).some(arg => !['--quick', '--json'].includes(arg))) {
  console.error('Unknown option. Only --quick and --json are accepted.')
  process.exitCode = 2
} else {
  const result = await loopback({ quick: process.argv.includes('--quick') })
  if (process.argv.includes('--json')) console.log(JSON.stringify(result))
  else {
    console.log(
      'Loopback WebSocket · three workers · medians of ' +
        result.runs +
        ' run(s) · latency in µs per batch',
    )
    console.table(
      result.rows.map(({ format, count, width, verified, median: m }) => ({
        format,
        count,
        width,
        verified,
        'calls/s': Math.round(m.callsPerSecond),
        'records/s': Math.round(m.recordsPerSecond),
        p50: m.p50,
        p95: m.p95,
        p99: m.p99,
      })),
    )
  }
}
