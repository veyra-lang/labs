export function nearest(x: number[], y: number[]): number {
  let distance = 10000
  for (let i = 0; i < x.length; i++) {
    const square = x[i] * x[i] + y[i] * y[i]
    distance = Math.min(distance, square)
  }
  return Math.sqrt(distance)
}
export const radius = nearest([11, 3, 5], [6, 4, 7])
