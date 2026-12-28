export function packets(payload: number, mtu: number): number {
  const header = 20
  return Math.ceil(payload / (mtu - header))
}
export const count = packets(3000, 1200)
