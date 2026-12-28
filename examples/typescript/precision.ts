// @veyra size=1 precision=js
export function difference(x: Float32Array): void {
  for (let i = 0; i < x.length; i++) {
    x[i] = x[i] + 1 - x[i]
  }
}
const sample = new Float32Array([33554432])
difference(sample)
export const delta = sample[0]
