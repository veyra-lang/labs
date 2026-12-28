import { clamp, field } from './interface.mjs'

export const minimum = 2.4e-11
export const maximum = 4
export const overview = [-0.52, 0, 2.4]
export const juliaView = [0, 0, 2.85]
const deep = [-0.743643887037151, 0.13182590420533]

function chart(x, y, span, palette, phase, steps) {
  return {
    map: [x, y, span],
    julia: [...juliaView],
    point: [x, y],
    active: 0,
    palette,
    phase,
    steps,
  }
}
export const scenes = [
  chart(-0.7463, 0.1102, 0.0027, 0, 0.17, 800),
  chart(...deep, 0.000073, 0, 0.17, 1100),
  chart(...deep, 3e-10, 1, 0.04, 1950),
  chart(-0.1011, 0.9563, 0.018, 2, 0.22, 720),
  { ...chart(...overview, 0, 0.14, 512), point: [-0.123, 0.745] },
  { ...chart(...overview, 1, 0.45, 512), point: [-0.123, 0.745], active: 1 },
]
export const copy = config => ({
  map: [...config.map],
  julia: [...config.julia],
  point: [...config.point],
  active: config.active,
  palette: config.palette,
  phase: config.phase,
  steps: config.steps,
})
function coordinate(values, n) {
  return (
    Array.isArray(values) &&
    values.length === n &&
    field(values[0], -4, 4) &&
    field(values[1], -4, 4)
  )
}
function view(values) {
  return coordinate(values, 3) && field(values[2], minimum, maximum)
}
export function valid(config) {
  return (
    !!config &&
    view(config.map) &&
    view(config.julia) &&
    coordinate(config.point, 2) &&
    [0, 1].includes(config.active) &&
    [0, 1, 2].includes(config.palette) &&
    field(config.phase, 0, 1) &&
    Number.isInteger(config.steps) &&
    field(config.steps, 32, 2048)
  )
}
export function coordinateAt([x, y, span], point) {
  return [
    x + ((point.x - point.w * 0.5) * span) / point.h,
    y + ((point.h * 0.5 - point.y) * span) / point.h,
  ]
}
export function scaleAt(view, factor, point) {
  const [x, y] = coordinateAt(view, point)
  const span = clamp(view[2] * factor, minimum, maximum)
  const scale = span / view[2]
  return [clamp(x + (view[0] - x) * scale, -4, 4), clamp(y + (view[1] - y) * scale, -4, 4), span]
}
export function translate(view, dx, dy, height) {
  return [
    clamp(view[0] - (dx * view[2]) / height, -4, 4),
    clamp(view[1] + (dy * view[2]) / height, -4, 4),
    view[2],
  ]
}
