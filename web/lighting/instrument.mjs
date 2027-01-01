import * as R from '../../packages/engine/render/index.mjs'
import {
  pi,
  tau,
  group,
  box,
  ball,
  cylinder,
  turn,
  torus,
  orbit,
  annulus,
  rod,
  merge,
  compass,
  numerals,
  star,
} from './form.mjs'

const center = 1.67
function plinth(root, m) {
  const foot = group(root)
  turn(foot, m.dark, [
    [0.001, 0.002],
    [0.97, 0.002],
    [1.04, 0.042],
    [1.065, 0.085],
    [1.035, 0.112],
    [0.992, 0.123],
    [0.97, 0.165],
    [0.905, 0.193],
    [0.825, 0.213],
    [0.001, 0.213],
  ])
  for (const [r, w, y] of [
    [1.05, 0.014, 0.055],
    [1.03, 0.012, 0.12],
    [0.965, 0.018, 0.167],
    [0.896, 0.008, 0.194],
    [0.79, 0.019, 0.212],
    [0.64, 0.008, 0.217],
    [0.49, 0.018, 0.223],
  ])
    orbit(foot, m.gold, r, w, y)
  turn(foot, m.brass, [
    [0.28, 0.222],
    [0.44, 0.221],
    [0.45, 0.24],
    [0.36, 0.282],
    [0.323, 0.29],
    [0.31, 0.326],
    [0.215, 0.353],
    [0.193, 0.428],
    [0.18, 0.582],
    [0.23, 0.605],
    [0.266, 0.62],
    [0.25, 0.653],
    [0.145, 0.672],
    [0.08, 0.697],
    [0.066, 1.19],
    [0.11, 1.22],
    [0.1, 1.26],
    [0, 1.27],
  ])
  turn(foot, m.enamel, [
    [0.187, 0.365],
    [0.21, 0.4],
    [0.206, 0.471],
    [0.173, 0.505],
    [0.182, 0.578],
    [0.19, 0.596],
  ])
  for (const [r, w, y] of [
    [0.395, 0.009, 0.265],
    [0.32, 0.012, 0.32],
    [0.197, 0.009, 0.406],
    [0.197, 0.016, 0.59],
    [0.263, 0.01, 0.625],
    [0.088, 0.009, 0.78],
    [0.083, 0.01, 1.14],
  ])
    orbit(foot, m.gold, r, w, y, 48)
  const dial = group(foot, 0, 0.224, 0)
  dial.rotation.x = -pi * 0.5
  compass(dial, m.gold, 0.94, 180, 0.085)
  numerals(dial, m.gold, 0.716, 0.066)
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24
    const radius = 0.559
    if (i % 3 === 0) star(dial, m.gold, 0.045, radius * Math.cos(a), radius * Math.sin(a), 0.002, 4)
    else ball(dial, m.gold, 0.011, radius * Math.cos(a), radius * Math.sin(a), 0.008, 8)
    const cap = cylinder(
      foot,
      m.brass,
      0.029,
      0.035,
      0.038,
      0.99 * Math.cos(a),
      0.143,
      0.99 * Math.sin(a),
      12,
    )
    box(foot, m.dark, 0.032, 0.006, 0.007, cap.position.x, 0.164, cap.position.z).rotation.y = a
  }
  for (const side of [-1, 1]) {
    const post = group(foot, side * 0.91, 0.15, 0)
    post.rotation.z = side * -0.235
    turn(
      post,
      m.brass,
      [
        [0, 0],
        [0.14, 0],
        [0.14, 0.056],
        [0.1, 0.111],
        [0.13, 0.14],
        [0.116, 0.197],
        [0.082, 0.222],
        [0.063, 1.26],
        [0.104, 1.29],
        [0.103, 1.32],
        [0.062, 1.36],
        [0.05, 1.46],
        [0.003, 1.53],
      ],
      0,
      0,
      0,
      40,
    )
    for (const y of [0.12, 0.21, 0.31, 1.12, 1.21, 1.28])
      orbit(post, m.gold, y === 0.12 ? 0.124 : y < 0.4 ? 0.085 : 0.071, 0.01, y, 24)
    ball(foot, m.brass, 0.11, side * 1.275, center, 0)
    torus(foot, m.gold, 0.083, 0.012, side * 1.28, center, 0.076, 26)
    ball(foot, m.lapis, 0.05, side * 1.28, center, 0.103)
    rod(foot, m.brass, [side * 0.57, 0.21, 0], [side * 1.13, 0.95, 0], 0.033, 16)
    rod(foot, m.gold, [side * 0.63, 0.218, 0.048], [side * 1.126, 0.95, 0.05], 0.012, 8)
  }
  return foot
}
function mainDial(root, m) {
  const frame = group(root, 0, center, 0)
  frame.rotation.y = -0.14
  frame.rotation.z = 0.065
  const rim = group(frame)
  turn(
    rim,
    m.brass,
    [
      [1.138, -0.036],
      [1.138, 0.036],
      [1.148, 0.06],
      [1.315, 0.06],
      [1.334, 0.034],
      [1.334, -0.04],
      [1.306, -0.057],
      [1.155, -0.057],
      [1.138, -0.036],
    ],
    0,
    0,
    0,
    128,
  ).rotation.x = pi * 0.5
  annulus(rim, m.enamel, 1.236, 0.151, 0.061, 148)
  for (const [r, w, z] of [
    [1.137, 0.017, 0.041],
    [1.155, 0.008, 0.062],
    [1.19, 0.005, 0.064],
    [1.29, 0.005, 0.064],
    [1.316, 0.012, 0.059],
    [1.334, 0.013, 0.028],
    [1.331, 0.012, -0.025],
  ])
    torus(rim, m.gold, r, w, 0, 0, z, 128)
  const face = group(rim, 0, 0, 0.067)
  compass(face, m.gold, 1.306, 180, 0.023, 0.004)
  numerals(face, m.gold, 1.237, 0.071)
  for (let i = 0; i < 12; i++) {
    const a = (tau * (i + 0.5)) / 12
    star(face, m.gold, 0.032, Math.cos(a) * 1.237, Math.sin(a) * 1.237, 0)
    const rr = 1.167
    for (let n = 0; n < 4; n++) {
      const b = (tau * (i + n / 4)) / 12
      ball(face, m.gold, n === 0 ? 0.009 : 0.004, rr * Math.cos(b), rr * Math.sin(b), 0.002, 8)
    }
  }
  const cap = group(frame, 0, 1.315, 0)
  turn(
    cap,
    m.brass,
    [
      [0.091, 0],
      [0.12, 0.024],
      [0.096, 0.051],
      [0.072, 0.083],
      [0.064, 0.125],
      [0, 0.128],
    ],
    0,
    0,
    0,
    40,
  )
  ball(cap, m.brass, 0.075, 0, 0.147, 0)
  torus(cap, m.gold, 0.098, 0.014, 0, 0.259, 0, 40)
  star(cap, m.gold, 0.084, 0, 0.262, 0.015)
}
function sun(root, m) {
  const g = group(root, 0, center, 0)
  ball(g, m.amber, 0.501, 0, 0, 0, 72)
  for (const y of [-0.483, 0.483]) {
    cylinder(g, m.brass, 0.134, 0.134, 0.036, 0, y, 0)
    ball(g, m.gold, 0.064, 0, y * 1.074, 0)
  }
  const hoop = group(g)
  hoop.rotation.z = -0.336
  orbit(hoop, m.gold, 0.505, 0.01, 0.019)
  orbit(hoop, m.brass, 0.506, 0.007, -0.009)
  const starAxis = group(g)
  starAxis.rotation.y = -0.75
  starAxis.rotation.x = -0.25
  const ring = group(starAxis)
  ring.rotation.z = 0.58
  torus(ring, m.gold, 0.537, 0.012, 0, 0, 0, 88)
  for (let i = 0; i < 48; i++) {
    const a = (tau * i) / 48,
      length = i % 2 ? 0.048 : 0.081
    const pos = 0.537 + length * 0.5
    const hand = cylinder(
      ring,
      m.gold,
      0.002,
      i % 2 ? 0.009 : 0.015,
      length,
      -Math.sin(a) * pos,
      Math.cos(a) * pos,
      0,
      6,
    )
    hand.rotation.z = a
  }
  return g
}
function orbital(root, m, r, tilt, roll, body, diameter, decorated) {
  const track = group(root, 0, center, 0)
  track.rotation.x = tilt
  track.rotation.z = roll
  orbit(track, m.brass, r, 0.019, 0, 116)
  orbit(track, m.gold, r - 0.036, 0.006, 0, 116)
  for (let i = 0; i < 60; i++) {
    const a = (tau * i) / 60
    const radius = r - 0.018
    box(
      track,
      m.gold,
      i % 5 ? 0.038 : 0.065,
      0.008,
      i % 5 ? 0.006 : 0.014,
      radius * Math.cos(a),
      0,
      radius * Math.sin(a),
    ).rotation.y = -a
  }
  const hand = group(track)
  const planet = group(hand, r, 0, 0)
  const s = diameter * 0.5
  ball(planet, body, s, 0, 0, 0, 44)
  const atlas = group(planet)
  atlas.rotation.z = 0.53
  orbit(atlas, m.gold, s * 1.025, 0.008, 0, 56)
  if (decorated) {
    for (let i = -2; i <= 2; i++) {
      const y = s * i * 0.37
      if (i) orbit(atlas, m.gold, Math.sqrt(s * s - y * y) + 0.0016, 0.003, y, 64)
    }
    for (let i = 0; i < 5; i++)
      torus(atlas, m.gold, s + 0.0016, 0.0034, 0, 0, 0, 64, 8).rotation.y = (pi * i) / 5
    const jewel = group(atlas)
    jewel.rotation.x = -pi * 0.5
    annulus(jewel, m.gold, s * 1.28, 0.036, 0, 58)
    torus(jewel, m.brass, s * 1.45, 0.006, 0, 0, 0, 56)
  }
  rod(atlas, m.gold, [0, -s * 1.3, 0], [0, s * 1.32, 0], 0.009)
  for (const sign of [-1, 1]) ball(atlas, m.gold, 0.021, 0, s * 1.27 * sign, 0, 12)
  ball(hand, m.brass, 0.064, -r, 0, 0, 22)
  ball(hand, m.gold, 0.027, 0, 0, -r, 18)
  return { track, hand }
}
export function instrument(root, m) {
  const groupRoot = group(root)
  plinth(groupRoot, m)
  mainDial(groupRoot, m)
  merge(groupRoot)
  const amber = merge(sun(root, m))
  const motions = [
    [orbital(root, m, 1.53, 0.39, -0.33, m.lapis, 0.46, true), 0.35, -0.67],
    [orbital(root, m, 1.009, -0.87, 0.91, m.pearl, 0.318, false), -0.79, 2.4],
    [orbital(root, m, 0.784, 0.57, 0.97, m.copper, 0.185, false), 1.82, -2.14],
  ]
  for (const [{ track, hand }] of motions) {
    track.remove(hand)
    merge(track)
    merge(hand)
    track.add(hand)
  }
  const clock = group(root, 0, center, 0)
  clock.rotation.y = -0.93
  clock.rotation.z = -0.57
  for (const [r, w] of [
    [1.04, 0.011],
    [1.064, 0.005],
  ])
    torus(clock, m.gold, r, w)
  for (let i = 0; i < 80; i++) {
    const a = (tau * i) / 80
    const degenerate = i % 5 !== 0
    const radius = degenerate ? 1.05 : 1.034
    box(
      clock,
      m.brass,
      degenerate ? 0.005 : 0.012,
      degenerate ? 0.022 : 0.068,
      0.007,
      -Math.sin(a) * radius,
      Math.cos(a) * radius,
      0,
    ).rotation.z = a
  }
  merge(clock)
  const light = new R.PointLight(0xff9a35, 2.1, 3.8, 1.6)
  light.position.set(0.03, center, 0.22)
  root.add(light)
  return {
    track: [clock, amber, ...motions.flatMap(([p]) => [p.track])],
    animate(time, orbit) {
      amber.rotation.y = 0.27 * orbit
      clock.rotation.y = -0.96 + Math.sin(orbit * 0.59) * 0.21
      light.intensity = 0.83 + 0.28 * Math.sin(time * 1.35)
      for (const [{ track, hand }, speed, start] of motions) {
        hand.rotation.y = orbit * speed + start
        track.rotation.y = 0.17 * Math.sin(orbit * 0.29 + start)
      }
    },
  }
}
