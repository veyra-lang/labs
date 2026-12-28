// Every training example is a point in a two-dimensional space.
export function closest(a: number, b: number): number {
  const x = [2, 3, 9, 11]
  const y = [8, 4, 5, 1]
  let best = 1000000
  let index = 0
  for (let i = 0; i < x.length; i++) {
    const dx = a - x[i]
    const dy = b - y[i]
    const d = dx * dx + dy * dy
    if (d < best) {
      best = d
      index = i
    }
  }
  return index
}
export const match = closest(8, 4)
