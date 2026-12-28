type Damage = number
export function hit(power: Damage, armour: number, critical: boolean): Damage {
  const net = Math.max(0, power - armour)
  return critical ? net * 2 : net
}
export const hp = 80 - hit(35, 10, true)
