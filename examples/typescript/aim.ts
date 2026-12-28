// Choose a target by cosine similarity, without normalising the cursor.
export function aim(x: number, y: number): number {
  const length = Math.sqrt(x * x + y * y)
  if (length === 0) {
    return 0
  }
  return (3 * x + 4 * y) / (5 * length)
}
export const aligned = aim(6, 8)
