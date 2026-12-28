// Minimum energy to cross a 1D trail with one- or two-tile jumps.
export function cross(cost: number[]): number {
  let previous = cost[0]
  let current = cost[1]
  for (let i = 2; i < cost.length; i++) {
    const next = Math.min(previous, current) + cost[i]
    previous = current
    current = next
  }
  return current
}
export const energy = cross([2, 1, 8, 2, 9, 3])
