// @veyra size=4 precision=js
export function drift(x: Float32Array, vx: Float32Array, dt: number): void {
  for (let i = 0; i < x.length; i++) {
    x[i] += vx[i] * dt
  }
}
const x = new Float32Array([1, 3, 5, 7])
const v = new Float32Array([2, 4, 6, 8])
drift(x, v, 0.5)
export const last = x[3]
