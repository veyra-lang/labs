export function factorial(n: bigint): bigint {
  let total = 1n
  for (let i = 2n; i <= n; i++) total *= i
  return total
}
export const exact = factorial(30n)
