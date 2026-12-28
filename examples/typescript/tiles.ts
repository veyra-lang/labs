// The last row runs from tile 48 to tile 55.
export function tile(row: number, column: number): number {
  return row * 8 + column
}
export const goal = tile(6, 5)
