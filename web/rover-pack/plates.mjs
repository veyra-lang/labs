export const NUMBERS = ['07', '22', '31', '68', '12', '54', '16', '93']
export function botPlate(i, skin) {
  const own = Number(NUMBERS[skin] ?? NUMBERS[0])
  return String(i + 1 < own ? i + 1 : i + 2).padStart(2, '0')
}
