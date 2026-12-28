// An exponential moving average damps spikes in round-trip time.
export function smooth(times: number[]): number {
  let estimate = times[0]
  for (let i = 1; i < times.length; i++) {
    estimate += (times[i] - estimate) / 2
  }
  return estimate
}
export const prediction = smooth([24, 40, 48, 20])
