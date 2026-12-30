// The lamp in the pennant: half a second on, half a second off, as on the real
// robots. Every rover has its own beat, so a grid does not flash as one.
const HALF = 0.5
const EDGE = 0.05

export function beacon(clock = () => performance.now() / 1000) {
  const beats = new WeakMap()
  let count = 0
  /** Brightness of the lamp of a rover, from 0 to 1. */
  return rover => {
    if (!beats.has(rover)) beats.set(rover, (count++ * 0.37) % (2 * HALF))
    const t = (clock() + beats.get(rover)) % (2 * HALF)
    const rise = Math.min(1, t / EDGE)
    const fall = Math.min(1, Math.max(0, (t - HALF) / EDGE))
    return rise - fall
  }
}
