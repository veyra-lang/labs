type Samples = number[]
export function power(xs: Samples): number {
  let energy = 0
  for (let i = 0; i < xs.length; i++) {
    energy += xs[i] * xs[i]
  }
  return energy / xs.length
}
export const watts = power([0, 2, 0, -2])
