import { clamp, field } from '../coral/interface.mjs'

const model = (yaw, pitch, distance, power, twist, cut, theme, lens = 0.91) => ({
  camera: 'orbit',
  yaw,
  pitch,
  distance,
  power,
  twist,
  cut,
  theme,
  lens,
  eye: [0, 0, 3],
})
export const scenes = [
  model(0.38, 0.17, 2.95, 8, 0, 1.6, 1),
  model(0.48, 0.52, 3.15, 4, 0, 1.6, 2),
  model(0.63, -0.22, 2.95, 6, 0.47, 1.6, 0),
  model(0.11, 0.18, 2.72, 8, 0.61, 1.6, 1),
  model(0.73, 0.41, 3, 10, -0.18, 0.25, 2),
  model(0.49, 0.55, 1.76, 8, 0.17, 1.6, 0, 0.72),
]
export const copy = c => ({
  camera: c.camera,
  yaw: c.yaw,
  pitch: c.pitch,
  distance: c.distance,
  power: c.power,
  twist: c.twist,
  cut: c.cut,
  theme: c.theme,
  lens: c.lens,
  eye: [...c.eye],
})
export function valid(c) {
  return (
    !!c &&
    ['orbit', 'fly'].includes(c.camera) &&
    field(c.yaw, -Math.PI, Math.PI) &&
    field(c.pitch, -1.54, 1.54) &&
    field(c.distance, 1.4, 8) &&
    [4, 6, 8, 10].includes(c.power) &&
    field(c.twist, -0.85, 0.85) &&
    field(c.cut, -0.98, 1.6) &&
    [0, 1, 2].includes(c.theme) &&
    field(c.lens, 0.14, 1.5) &&
    Array.isArray(c.eye) &&
    c.eye.length === 3 &&
    c.eye.every(value => field(value, -12, 12))
  )
}
export function normalize(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

export function pose(e, c) {
  if (c.camera === 'orbit') e.orbit(c.yaw, c.pitch, c.distance)
  else {
    e.look(c.yaw, c.pitch)
    e.place(...c.eye)
  }
  return ['eyeX', 'eyeY', 'eyeZ', 'sx', 'cx', 'sy', 'cy'].map(key => e[key].value)
}
export function parameters(e, c) {
  return [...pose(e, c), c.lens, c.power, c.twist, c.cut, c.theme]
}

export function changeCamera(e, c, mode) {
  if (c.camera === mode) return
  const p = pose(e, c).slice(0, 3)
  if (mode === 'orbit') {
    c.distance = clamp(Math.hypot(...p), 1.4, 8)
    c.yaw = Math.atan2(p[0], p[2])
    c.pitch = clamp(Math.atan2(p[1], Math.hypot(p[0], p[2])), -1.54, 1.54)
  } else c.eye = p
  c.camera = mode
}

export function clearance(e, c) {
  return e.fieldAt(...c.eye, c.power, c.twist, c.cut, 12)
}

export function move(e, c, side, up, forward) {
  changeCamera(e, c, 'fly')
  const length = Math.hypot(side, up, forward)
  if (!length) return false
  pose(e, c)
  // Stop before crossing a surface, and slow down inside narrow cavities.
  // This guard is a navigation aid, not a geometric collision proof.
  const allowed = Math.max(0.00025, Math.min(0.24, 0.54 * clearance(e, c)))
  const scale = Math.min(1, allowed / length)
  e.fly(side * scale, up * scale, forward * scale)
  const eye = [e.eyeX.value, e.eyeY.value, e.eyeZ.value]
  if (eye.some(n => Math.abs(n) > 12) || e.fieldAt(...eye, c.power, c.twist, c.cut, 12) <= 0.0007)
    return false
  c.eye = eye
  return true
}
