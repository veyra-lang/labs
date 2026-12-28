export function choose(scores: number[]): number {
  let best = 0
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] > scores[best]) {
      best = i
    }
  }
  return best
}
export const action = choose([0.125, 0.25, 0.5, 0.125])
