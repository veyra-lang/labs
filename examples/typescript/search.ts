export function lowerBound(xs: number[], price: number): number {
  let low = 0
  let high = xs.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (xs[mid] < price) {
      low = mid + 1
    } else {
      high = mid
    }
  }
  return low
}
export const first = lowerBound([2, 3, 5, 5, 9], 5)
