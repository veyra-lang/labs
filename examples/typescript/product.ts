// Project a sensor vector onto a learned direction.
export function dot(a: number[], b: number[]): number {
  let value = 0
  for (let i = 0; i < a.length; i++) {
    value += a[i] * b[i]
  }
  return value
}
export const confidence = dot([0.5, 0.25, 0.25], [2, 8, 4])
