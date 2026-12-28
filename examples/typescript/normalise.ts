// @veyra size=4 precision=js
export function normalise(xs: Float64Array, gain: number): void {
  for (let i = 0; i < xs.length; i++) {
    xs[i] = Math.min(1, Math.max(-1, xs[i] * gain))
  }
}
const signal = new Float64Array([-4, -1, 1, 4])
normalise(signal, 0.5)
export const peak = signal[3]
