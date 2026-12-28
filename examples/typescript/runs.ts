export function longest(xs: number[]): number {
  let streak = 0
  let best = 0
  for (let i = 0; i < xs.length; i++) {
    streak = xs[i] > 0 ? streak + 1 : 0
    best = Math.max(best, streak)
  }
  return best
}
export const days = longest([1, 1, 0, 1, 1, 1, 0])
