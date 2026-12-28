import { loopback } from '../../packages/relay/lib/bench.mjs'
import { writeFileSync as write } from 'node:fs'

const save = process.argv.includes('--write'),
  quick = process.argv.includes('--quick')
if (save && quick) throw Error('Only full runs may replace the published result')
const result = await loopback({
  quick,
  progress: ({ run, format, count, width, callsPerSecond, p95, p99 }) => {
    console.log(
      run,
      format,
      count + ' × ' + width + ' B',
      Math.round(callsPerSecond) + ' calls/s',
      'p95',
      p95,
      'µs',
      'p99',
      p99,
      'µs',
    )
  },
})
if (save)
  write(
    new URL('../../results/relay.json', import.meta.url),
    JSON.stringify(result, null, 2) + '\n',
  )
console.table(
  result.rows.map(({ format, width, count, verified, median }) => ({
    format,
    width,
    count,
    verified,
    ...median,
  })),
)
