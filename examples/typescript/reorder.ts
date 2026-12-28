export function drops(ids: number[]): number {
  let largest = -1
  let late = 0
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] <= largest) {
      late += 1
    }
    largest = Math.max(largest, ids[i])
  }
  return late
}
export const rejected = drops([1, 2, 4, 2, 3, 5])
