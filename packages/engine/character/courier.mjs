import * as R from '../render/index.mjs'
import { parts } from './parts.mjs'
const tau = 2 * Math.PI
const pearl = '#fff3d4',
  sole = '#311f32',
  gold = '#ecaa43',
  strap = '#743c28',
  brass = '#a25721',
  glass = '#1a4657',
  linen = '#eacf97'
function envelope(g, x, y, z, k, shade, light = false) {
  const { add, line, push, pop } = g
  push(x, y, z, 0, 0, 0, k)
  add('box', shade, 0, 0, 0, 1, 0.67, 0.092)
  line(strap, -0.46, 0.28, 0.05, 0, -0.071, 0.05, 0.026)
  line(strap, 0.46, 0.28, 0.05, 0, -0.071, 0.05, 0.026)
  add('pipe', '#de3427', 0, -0.069, 0.064, 0.209, 0.072, 0.209, 0, Math.PI * 0.5)
  add('bud', gold, 0, -0.064, 0.108, 0.073, 0.073, 0.02)
  for (let i = 0; i < 6; i++)
    add(
      'block',
      i % 2 ? '#278096' : '#f94f30',
      -0.4 + i * 0.16,
      -0.261,
      0.047,
      0.085,
      0.042,
      0.016,
      0,
      0,
      -0.35,
    )
  if (light) {
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1
      for (let j = 0; j < 3; j++)
        add(
          'ball',
          pearl,
          (0.65 - j * 0.038) * side,
          0.14 - j * 0.115,
          0,
          0.49 - j * 0.07,
          0.134,
          0.103,
          0,
          0,
          side * (0.35 - j * 0.19),
        )
    }
  }
  pop()
}
function hat(g, l, time) {
  const { add, push, pop, line } = g
  const c = l.cap
  add('dome', c, 0, 0.051, -0.017, 0.413, 0.176, 0.414)
  add('rod', c, 0, 0.076, -0.016, 0.428, 0.079, 0.423)
  if (l.style === 1) {
    add('ball', c, 0, 0.167, -0.018, 0.397, 0.196, 0.396)
    add('ball', pearl, 0.037, 0.281, -0.053, 0.123, 0.123, 0.123)
    for (let i = 0; i < 25; i++) {
      const a = (tau * i) / 25
      add('rod', c, 0.203 * Math.sin(a), 0.081, 0.203 * Math.cos(a) - 0.016, 0.032, 0.087, 0.032)
    }
  } else if (l.style === 2) {
    add('ball', c, 0.056, 0.132, -0.016, 0.573, 0.206, 0.493, 0, 0.035, 0.23)
    add('ball', l.scarf, 0.031, 0.244, -0.022, 0.069, 0.056, 0.069)
    add('ball', strap, 0, 0.058, 0.127, 0.324, 0.031, 0.245, 0, 0.12)
  } else {
    add('ball', c, 0, 0.188, -0.037, 0.269, 0.122, 0.318)
    add('rod', strap, 0, 0.104, -0.013, 0.435, 0.047, 0.438)
    add('ball', c, 0, 0.035, 0.143, 0.373, 0.046, 0.258, 0, 0.147)
    for (const side of [-1, 1]) {
      add('ball', strap, side * 0.091, 0.125, 0.149, 0.174, 0.149, 0.086, side * 0.26)
      add('ball', gold, side * 0.091, 0.125, 0.16, 0.157, 0.136, 0.096, side * 0.26)
      add('ball', glass, side * 0.091, 0.125, 0.178, 0.13, 0.109, 0.079, side * 0.26)
      add('ball', '#5aa9b9', side * 0.096, 0.14, 0.196, 0.091, 0.054, 0.042, side * 0.26, 0, 0.24)
      add('ball', pearl, side * 0.09 + 0.011, 0.153, 0.211, 0.035, 0.02, 0.012, side * 0.26)
    }
    add('box', gold, 0, 0.116, 0.193, 0.056, 0.032, 0.022)
    add('box', brass, 0, 0.106, -0.234, 0.081, 0.061, 0.018)
    add('box', strap, 0, 0.106, -0.245, 0.062, 0.032, 0.017)
    add('box', gold, 0.008, 0.106, -0.256, 0.014, 0.038, 0.011)
  }
  for (const side of [-1, 1]) {
    add('ball', c, side * 0.188, -0.007, -0.048, 0.079, 0.186, 0.166)
    add('pipe', strap, side * 0.212, -0.018, -0.043, 0.123, 0.039, 0.123, 0, 0, Math.PI * 0.5)
    add('pipe', gold, side * 0.232, -0.018, -0.043, 0.103, 0.036, 0.103, 0, 0, Math.PI * 0.5)
    add('pipe', c, side * 0.252, -0.018, -0.043, 0.073, 0.019, 0.073, 0, 0, Math.PI * 0.5)
  }
  if (l.style !== 1) {
    push(0.159, 0.153, -0.105, 0, -0.36, -0.37 + 0.073 * Math.sin(time * 3.13))
    line(pearl, 0, 0, 0, 0, 0.17, 0, 0.008)
    add('ball', l.scarf, 0.002, 0.123, 0, 0.059, 0.165, 0.025)
    add('ball', pearl, 0.012, 0.174, 0.001, 0.04, 0.086, 0.029)
    pop()
  }
}
function face(g, l, s, t) {
  const { add, line, push, pop } = g
  add('ball', l.hair, 0, -0.006, -0.049, 0.366, 0.36, 0.359)
  add('ball', l.skin, 0, -0.031, 0.02, 0.351, 0.317, 0.347)
  add('ball', l.hair, 0, 0.042, -0.047, 0.376, 0.237, 0.358)
  for (const side of [-1, 1]) {
    add('ball', l.skin, 0.175 * side, -0.04, 0.024, 0.067, 0.088, 0.061)
    add('ball', l.hair, 0.139 * side, 0.018, 0.104, 0.081, 0.113, 0.061)
    add('ball', l.hair, 0.138 * side, -0.081, -0.107, 0.12, 0.143, 0.132)
    add('ball', l.hair, 0.078 * side, -0.107, -0.154, 0.121, 0.133, 0.119)
    add('ball', '#271629', side * 0.069, -0.027, 0.179, 0.037, 0.064 * (1 - s.blink * 0.93), 0.024)
    add('bud', pearl, side * 0.069 + 0.006, -0.012, 0.191, 0.011, 0.014 * (1 - s.blink), 0.007)
    add('ball', '#d97958', side * 0.098, -0.066, 0.153, 0.055, 0.022, 0.039, side * 0.19)
    add('ball', l.hair, side * 0.065, 0.02, 0.17, 0.047, 0.012, 0.021, side * 0.13, 0, side * 0.19)
    line('#793832', side * 0.028, -0.1, 0.171, 0, -0.11, 0.171, 0.008)
  }
  add('ball', l.skin, 0, -0.056, 0.191, 0.044, 0.036, 0.038)
  for (let j = 0; j < 4; j++)
    add('ball', l.hair, -0.109 + 0.068 * j, 0.049, 0.153, 0.097, 0.083, 0.061, 0, 0.1, 0.31)
  hat(g, l, t)
}
function torso(g, l, s, t) {
  const { add, line, push, pop } = g
  const crouch = s.lowAmount,
    drop = crouch * 0.18
  push(0, s.pelvis, 0.018, 0, s.lean, s.bank)
  add('round', l.coat, 0, 0.124 - drop * 0.5, 0, 0.297, 0.289 - drop, 0.209)
  for (let i = 0; i < 3; i++)
    add('ball', l.coat, 0, 0.035 + i * (0.079 - drop * 0.36), 0, 0.317, 0.149, 0.246)
  add('round', l.coat, 0, 0.013, 0.008, 0.322, 0.07, 0.217)
  add('round', strap, 0, 0.03, 0.004, 0.323, 0.037, 0.245)
  add('box', gold, 0, 0.028, 0.132, 0.066, 0.049, 0.022)
  add('box', brass, 0, 0.028, 0.148, 0.029, 0.028, 0.011)
  for (const side of [-1, 1]) {
    line(strap, 0.105 * side, 0.03, 0.092, 0.139 * side, 0.252 - drop, 0.073, 0.032, 'box', 0.034)
    add('box', gold, side * 0.134, 0.157 - drop * 0.5, 0.1, 0.052, 0.045, 0.013)
    add('box', pearl, side * 0.083, 0.069, 0.13, 0.068, 0.017, 0.024)
  }
  for (let j = 0; j < 3; j++)
    add('bud', gold, 0, 0.092 + j * 0.05 - drop * 0.37, 0.126, 0.018, 0.018, 0.014)
  // A double-stitched satchel and wax seal identify the courier from behind.
  push(0, 0.141 - drop * 0.5, -0.136, Math.PI, 0.05)
  add('round', '#8b4930', 0, 0, 0, 0.298, 0.256, 0.139)
  add('round', '#bd6832', 0, 0.015, 0.029, 0.285, 0.246, 0.138)
  add('box', '#d78336', 0, 0.069, 0.087, 0.287, 0.104, 0.049)
  for (const side of [-1, 1]) {
    add('box', strap, side * 0.096, 0.005, 0.104, 0.027, 0.207, 0.017)
    add('box', gold, side * 0.096, 0.006, 0.118, 0.043, 0.041, 0.018)
    add('box', strap, side * 0.096, 0.006, 0.13, 0.021, 0.022, 0.009)
    add('rod', brass, side * 0.155, -0.028, 0.009, 0.048, 0.125, 0.046)
    add('rod', gold, side * 0.155, 0.034, 0.009, 0.047, 0.018, 0.048)
  }
  envelope(g, 0, 0.008, 0.128, 0.139, pearl)
  add('bar', linen, 0, 0.15, 0.029, 0.092, 0.344, 0.092, 0, 0, Math.PI * 0.5)
  for (const sign of [-1, 1])
    add('pipe', strap, 0.108 * sign, 0.15, 0.029, 0.098, 0.022, 0.098, 0, 0, Math.PI * 0.5)
  pop()
  add('ball', l.scarf, 0, 0.268 - drop, 0, 0.343, 0.113, 0.31)
  add('ball', l.scarf, 0, 0.296 - drop, 0.019, 0.326, 0.065, 0.285)
  add('ball', l.scarf, 0.114, 0.237 - drop, 0.089, 0.092, 0.107, 0.079)
  push(
    0,
    0.421 - drop - 0.12 * crouch,
    0.018,
    s.shoulderYaw * 0.48 + 0.061 * Math.sin(t * 1.1),
    -0.74 * s.lean + 0.037 * Math.sin(t * 1.87),
    -0.44 * s.bank,
  )
  face(g, l, s, t)
  pop()
  pop()
}
function limbs(g, l, s, bones) {
  const { line, add, push, pop } = g
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1,
      hip = side * 0.081
    const kneeY = bones.kneeY[i],
      kneeZ = bones.kneeZ[i]
    const fy = bones.footY[i],
      fz = bones.footZ[i]
    line('#2b4856', hip, s.pelvis, 0.015, hip, kneeY, kneeZ, 0.126)
    add('ball', '#263c4b', hip, kneeY, kneeZ, 0.126, 0.129, 0.125)
    line('#33495a', hip, kneeY, kneeZ, hip, fy, fz, 0.111)
    push(hip, fy, fz, 0, bones.angle[i])
    add('round', l.boots, 0, 0.006, 0.025, 0.135, 0.117, 0.201)
    add('box', sole, 0, -0.052, 0.025, 0.141, 0.04, 0.208)
    add('rod', pearl, 0, 0.065, -0.016, 0.133, 0.041, 0.132)
    add('round', strap, 0, 0.015, 0.086, 0.131, 0.071, 0.104)
    for (const h of [0.041, 0.057]) add('box', linen, 0, h, 0.067, 0.08, 0.008, 0.052, 0, 0.23)
    pop()
    const hx = bones.handX[i],
      hy = bones.handY[i],
      hz = bones.handZ[i]
    const ex = bones.elbowX[i],
      ey = bones.elbowY[i],
      ez = bones.elbowZ[i]
    const ay = s.pelvis + 0.214 - 0.19 * s.lowAmount
    const az = 0.052 + 0.114 * s.lean
    add('ball', l.coat, side * 0.135, ay, az, 0.122, 0.124, 0.136)
    line(l.coat, side * 0.133, ay, az, ex, ey, ez, 0.116)
    add('ball', l.coat, ex, ey, ez, 0.118, 0.113, 0.121)
    line(l.coat, ex, ey, ez, hx, hy, hz, 0.103)
    line(
      pearl,
      hx * 0.71 + ex * 0.29,
      hy * 0.71 + ey * 0.29,
      hz * 0.71 + ez * 0.29,
      hx * 0.92 + ex * 0.08,
      hy * 0.92 + ey * 0.08,
      hz * 0.92 + ez * 0.08,
      0.116,
    )
    add('ball', l.boots, hx, hy, hz, 0.101, 0.117, 0.114)
    add('bud', strap, hx - side * 0.039, hy + 0.014, hz + 0.039, 0.048, 0.058, 0.056)
  }
}
function canopy(g, s, l) {
  const f = s.wingAmount
  if (f < 0.025) return
  const { line, add, push, pop } = g
  push(0, 0.702 + 0.448 * f, -0.188, 0, 0.08 * f, s.bank * 0.37, f)
  line(sole, 0, 0.035, 0.6, 0, -0.075, -0.69, 0.035)
  for (const sign of [-1, 1]) {
    line(brass, 0, 0.031, 0.59, sign * 1.63, -0.072, -0.343, 0.034)
    line(brass, 0, 0.08, -0.035, sign * 1.62, -0.064, -0.35, 0.034)
    line(sole, sign * 0.282, -0.374, 0.086, sign * 1.265, 0.026, -0.197, 0.014)
    line(sole, sign * 0.282, -0.374, 0.086, 0, 0.072, 0.49, 0.014)
    line(sole, sign * 0.282, -0.374, 0.086, 0, 0.044, -0.488, 0.014)
    line(strap, sign * 0.39, -0.377, 0.042, 0, -0.377, 0.042, 0.039)
    const a = sign * 1.63
    const tip = [a, -0.06, -0.34]
    const root = [0, 0.035, 0.6]
    const tail = [0, -0.068, -0.69]
    const mid = [sign * 0.72, 0.19, -0.091]
    function flap(color, p, q, r) {
      // Unit triangle on XY. The columns span the sewn panel in local 3D.
      g.triangle(color, p, q, r)
    }
    const edge = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t)
    const stripe = edge(root, tip, 0.72)
    const rim = edge(tail, tip, 0.72)
    flap(l.wing, root, stripe, mid)
    flap(l.scarf, stripe, tip, mid)
    flap(l.coat, tip, rim, mid)
    flap(l.scarf, rim, tail, mid)
    flap(l.wing, tail, root, mid)
    line(linen, ...mid, ...tip, 0.021)
    line(linen, ...mid, ...root, 0.02)
    line(linen, ...mid, ...tail, 0.021)
    add('ball', gold, ...tip, 0.078, 0.075, 0.078)
  }
  pop()
}
function bird(g, s, t) {
  const { push, pop, add, line } = g
  push(s.birdX, s.birdY + 0.084 * Math.sin(t * 3.9), s.birdZ, s.birdYaw)
  add('ball', '#28747b', 0, 0, 0, 0.363, 0.321, 0.395)
  add('ball', pearl, 0, -0.036, 0.074, 0.307, 0.265, 0.321)
  add('ball', '#14616e', 0, 0.041, 0.073, 0.338, 0.277, 0.323)
  for (const sign of [-1, 1]) {
    add('ball', gold, sign * 0.092, 0.048, 0.191, 0.111, 0.111, 0.09)
    add('ball', sole, sign * 0.093, 0.05, 0.219, 0.079, 0.083, 0.055)
    add('bud', pearl, sign * 0.101, 0.066, 0.247, 0.027, 0.029, 0.017)
    push(sign * 0.123, 0.016, -0.016, 0, 0.0, sign * (0.41 + 0.63 * Math.sin(s.birdWing)))
    for (let j = 0; j < 3; j++)
      add(
        'ball',
        ['#1a969c', '#1d858c', '#f0b346'][j],
        sign * (0.154 - j * 0.024),
        0.017,
        -0.082 + j * 0.078,
        0.39 - j * 0.033,
        0.077,
        0.124,
      )
    pop()
    add('ball', '#236679', sign * 0.044, 0.06, -0.207, 0.085, 0.057, 0.345, sign * -0.12, 0.136)
  }
  add('cone', '#fabd39', 0, 0.004, 0.229, 0.107, 0.133, 0.107, 0, Math.PI * 0.5)
  add('rod', brass, 0, 0.194, 0.04, 0.024, 0.081, 0.023)
  line(gold, 0, 0.236, -0.02, 0, 0.236, 0.093, 0.017)
  envelope(g, 0, -0.136, 0.14, 0.18, pearl)
  pop()
}
export function courier(parent, library) {
  const g = parts(parent, library),
    wings = parts(parent, library)
  function update(rig, time, options = {}) {
    const { s, a } = rig,
      l = options.look ?? rig.project.look
    g.begin()
    wings.begin()
    if (!options.hideActor) {
      g.push(s.px, s.py, s.pz, options.yaw ?? s.heading, 0, 0, s.stature)
      limbs(g, l, s, a.leg)
      torso(g, l, s, time)
      canopy(g, s, l)
      g.pop()
      const r = a.ribbon
      if (options.yaw === undefined)
        for (let i = 1; i < 9; i++) {
          const j = i - 1
          const color = i === 7 ? pearl : l.scarf
          g.line(
            color,
            r.x[j],
            r.y[j],
            r.z[j],
            r.x[i],
            r.y[i],
            r.z[i],
            s.stature * 0.108,
            'round',
            s.stature * 0.049,
          )
          g.add(
            'ball',
            color,
            r.x[i],
            r.y[i],
            r.z[i],
            0.105 * s.stature,
            0.065 * s.stature,
            0.08 * s.stature,
            s.heading,
          )
        }
    }
    if (s.destination >= 0 && !options.hideGuide) bird(wings, s, time)
    g.finish()
    wings.finish()
  }
  return {
    group: g.group,
    companion: wings.group,
    update,
    dispose() {
      g.dispose()
      wings.dispose()
    },
  }
}
export { envelope }
