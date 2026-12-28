// Learn an AND gate with a bias and two weights.
let a = 0
let b = 0
let bias = 0
function lesson(x: number, y: number, target: number): void {
  const predicted = a * x + b * y + bias > 0 ? 1 : 0
  const error = target - predicted
  a += error * x
  b += error * y
  bias += error
}
for (let i = 0; i < 12; i++) {
  lesson(0, 0, 0)
  lesson(0, 1, 0)
  lesson(1, 0, 0)
  lesson(1, 1, 1)
}
export const oneSwitch = a + bias > 0
export const both = a + b + bias > 0
