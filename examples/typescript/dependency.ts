// @veyra size=4 precision=js
export function history(xs: Float32Array): void {
  for (let i = 1; i < xs.length; i++) {
    xs[i] += xs[i - 1]
  }
}
const line = new Float32Array([1, 3, 5, 7])
history(line)
export const end = line[3]
