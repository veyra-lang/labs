// Fit a linear neuron on two observations, then test it at x = 3.
let weight = 0
let bias = 0
for (let i = 0; i < 100; i++) {
  const x = i % 2 === 0 ? -1 : 1
  const target = 2 * x + 1
  const error = weight * x + bias - target
  weight -= 0.25 * error * x
  bias -= 0.25 * error
}
export const prediction = Math.round(3 * weight + bias)
