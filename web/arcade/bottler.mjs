// The crown, bottle, pistons and cap are built from the same bevelled pixel
// palette as the blasters. Only moving parts need separate draw batches.
import {
  Batch,
  attach,
  positioned,
  glow,
  cyan,
  dark,
  black,
  white,
  yellow,
  orange,
  shaded,
} from './blocks.mjs'

const ink = 0x251936,
  steel = 0x535382,
  silver = 0x9ca7ce,
  rose = 0xe42f63,
  red = 0x9a1f55,
  peach = 0xff8054,
  lime = 0x95fb53,
  teal = 0x13b4be,
  gold = 0xff9229,
  grape = 0xbc67ff
const sides = [-1, 1]
const tau = Math.PI * 2

function shell(parent) {
  const b = new Batch(),
    neon = new Batch()
  // Rows are stepped in the plane of the facade. The thickness at the
  // shoulder makes the bottle read as a solid object when seen from the wing.
  function row(y, w, h, d, c) {
    b.block(0, y, -8.5, w, h, d, c)
    for (const side of sides) {
      b.block((w * 0.5 - 0.25) * side, y, -8.45, 0.52, h, d + 0.52, shaded(c, 0.66))
      b.block((w * 0.5 - 0.6) * side, y, -8.35, 0.24, h, d + 0.45, shaded(c, 1.14))
    }
  }
  row(1.14, 8.48, 2.24, 4.52, ink)
  row(1.12, 8.25, 1.63, 4.68, red)
  row(2.85, 8.32, 2.52, 4.76, rose)
  row(3.92, 8.12, 0.28, 4.92, white)
  row(5.23, 7.77, 2.71, 4.75, peach)
  row(6.76, 7.16, 0.52, 4.31, rose)
  row(7.21, 6.35, 0.4, 4.05, rose)
  row(7.62, 5.1, 0.42, 3.8, red)
  row(8.13, 4.18, 0.74, 3.4, teal)
  const top = new Batch()
  top.block(0, 0.1, 0, 5.7, 0.75, 4.26, ink)
  top.block(0, 0.5, 0, 5.47, 0.56, 4.06, yellow)
  for (let n = -5; n <= 5; n++) {
    const x = n * 0.5
    top.block(x, 0.11, 2.22, 0.34, 0.64, 0.41, n % 2 ? gold : yellow)
    top.block(x, 0.61, 2.18, 0.42, 0.13, 0.38, white)
  }
  b.block(0, 5.65, -6.02, 6.76, 2.24, 0.5, red)
  b.block(0, 5.6, -5.85, 6.39, 1.97, 0.41, ink)
  b.block(0, 5.54, -5.76, 6.65, 1.5, 0.4, ink)
  b.block(0, 5.3, -5.55, 0.29, 0.8, 0.36, peach)
  for (const sign of sides) {
    const x = sign * 1.52
    neon.block(x, 5.46, -5.548, 2.07, 0.95, 0.16, white)
    neon.block(x + sign * 0.14, 5.88, -5.55, 1.76, 0.49, 0.15, white)
    neon.block(x - sign * 0.04, 5.03, -5.55, 1.71, 0.31, 0.15, white)
    // The eyebrows form one readable silhouette even at phone scale.
    for (let i = 0; i < 6; i++)
      b.block(sign * (0.32 + i * 0.49), 5.87 + i * 0.137, -5.34, 0.53, 0.44, 0.28, ink)
    b.block(sign * 3, 4.4, -5.69, 0.75, 0.22, 0.21, rose)
    b.block(sign * 3.23, 4.67, -5.66, 0.25, 0.25, 0.2, white)
    b.block(sign * 3.81, 5.48, -7.12, 0.65, 1.92, 1.75, steel)
    b.block(sign * 3.99, 5.49, -7.32, 0.98, 1.09, 1.14, dark)
    b.block(sign * 4.38, 5.46, -8.1, 0.57, 0.97, 2.26, yellow)
    b.block(sign * 4.57, 5.45, -8.1, 0.36, 0.78, 2.53, red)
    // Braided return pipes run from the tanks into the back of the cap.
    for (let j = 0; j < 3; j++) {
      const radius = 0.49 - j * 0.07,
        l = 10 + j
      const color = [gold, teal, rose][j]
      b.block(sign * l, 4.12, -9 - j * 0.42, radius, 6.55, radius, color)
      b.block(
        sign * (l + 2.42) * 0.5,
        7.26 + j * 0.47,
        -9 - j * 0.42,
        l - 2.1,
        radius,
        radius,
        color,
      )
      b.block(sign * l, 7.12 + j * 0.23, -9 - j * 0.42, radius, 0.9 + j * 0.46, radius, color)
      for (let t = 0; t < 3; t++)
        b.block(
          sign * (l - 1 - t * 2.35),
          7.26 + j * 0.47,
          -9 - j * 0.42,
          0.23,
          radius + 0.18,
          radius + 0.18,
          steel,
        )
    }
    const tank = sign * 9.24
    b.block(tank, 3.46, -8.6, 2.8, 5.53, 3.3, steel)
    b.block(tank, 6.43, -8.57, 2.23, 0.57, 2.92, dark)
    b.block(tank, 6.9, -8.74, 1.45, 0.53, 1.7, yellow)
    b.block(tank, 4.34, -6.85, 2.05, 3.24, 0.35, ink)
    for (let j = 0; j < 8; j++)
      neon.block(
        tank,
        3.05 + j * 0.378,
        -6.61,
        1.58,
        0.22,
        0.21,
        j < 5 ? cyan : j < 7 ? yellow : rose,
      )
    b.block(tank, 3.63, -8.64, 3.14, 0.36, 3.23, ink)
    b.block(tank, 5.95, -8.63, 3.12, 0.34, 3.41, ink)
    b.block(tank, 5.86, -8.52, 3.16, 0.13, 3.36, white)
    for (let j = 0; j < 4; j++) {
      const px = sign * (3.46 - 0.18 * (j % 2))
      b.block(px, 1.39 + j * 0.54, -5.92, 0.68, 0.28, 0.37, ink)
      neon.block(px, 1.39 + j * 0.54, -5.706, 0.46, 0.106, 0.08, j === 3 ? white : peach)
    }
  }
  parent.add(b.mesh(), neon.mesh(glow))
  const eyes = new Batch()
  for (const side of sides) {
    eyes.block(side * 1.27, 5.43, -5.435, 0.65, 1.05, 0.17, ink)
    eyes.block(side * 1.27 - 0.13, 5.68, -5.3, 0.24, 0.25, 0.15, white)
  }
  const crown = attach(parent, top.mesh(), 0, 8.64, -8.5)
  const seals = []
  for (let i = 0; i < 3; i++) {
    const led = new Batch(),
      x = (i - 1) * 0.86
    led.block(x, 0, 0, 0.62, 0.22, 0.11, lime)
    led.block(x, 0, 0.02, 0.28, 0.47, 0.12, lime)
    seals.push(attach(parent, led.mesh(glow), 0, 7.15, -6.31))
  }
  return { eyes: attach(parent, eyes.mesh(glow)), crown, seals }
}

function piston(parent, side) {
  const arm = positioned(parent, side * 4.16, 4.72, -8.15)
  const b = new Batch()
  for (let i = 0; i < 6; i++) {
    const color = i % 2 ? silver : steel
    b.block(
      side * (0.21 + i * 0.33),
      -0.16 * i,
      0.1 * i,
      0.42,
      1.26 - i * 0.08,
      1.41 - i * 0.08,
      color,
    )
  }
  const fist = side * 2.36
  b.block(fist, -1, 0.86, 1.97, 2.82, 1.97, ink)
  b.block(fist, -1.1, 1, 1.62, 2.38, 2.02, teal)
  b.block(fist, -1.05, 1.83, 1.73, 1.71, 0.65, yellow)
  b.block(fist, -1.05, 2.13, 1.26, 1.34, 0.52, ink)
  for (let i = 0; i < 4; i++) b.block(fist, -1.46 + i * 0.295, 2.5, 1.05, 0.11, 0.21, orange)
  b.block(fist, 0.16, 0.99, 2.35, 0.58, 2.31, rose)
  b.block(fist, 0.54, 0.99, 1.87, 0.29, 1.95, peach)
  for (const s of sides) b.block(fist + s * 0.63, -2.14, 1.4, 0.51, 0.73, 1.16, gold)
  arm.add(b.mesh())
  return arm
}

function aperture(parent, e) {
  const root = positioned(parent, 0, e.capY(), e.capZ())
  const back = new Batch(),
    lock = new Batch(),
    valve = new Batch()
  // All points on the exposed hub use the simulation's actual hit radius.
  const r = e.capRadius()
  function disc(b, radius, z, thickness, color) {
    for (let i = -6; i <= 6; i++) {
      const h = radius / 6.5
      const w = Math.sqrt(1 - (i / 6.5) ** 2) * radius * 2
      b.block(0, h * i, z, w, h, thickness, color)
    }
  }
  disc(back, r + 0.41, -0.49, 0.74, black)
  disc(back, r + 0.28, -0.35, 0.77, steel)
  disc(back, r + 0.12, -0.17, 0.54, ink)
  for (let i = 0; i < 12; i++) {
    const x = Math.sin((tau * i) / 12) * (r + 0.185),
      y = Math.cos((tau * i) / 12) * (r + 0.185)
    back.block(x, y, 0.045, 0.143, 0.143, 0.16, silver)
  }
  disc(lock, r, 0.025, 0.17, red)
  for (let j = -3; j <= 3; j++)
    for (const side of sides)
      lock.block(j * 0.193, j * 0.193 * side, 0.138, 0.26, 0.26, 0.14, 0xff89a4)
  disc(valve, r, 0.031, 0.18, gold)
  disc(valve, r * 0.82, 0.045, 0.2, yellow)
  disc(valve, r * 0.52, 0.085, 0.23, 0xff7036)
  disc(valve, r * 0.3, 0.125, 0.25, white)
  for (let i = 0; i < 8; i++) {
    const x = Math.sin((tau * i) / 8) * r * 0.78,
      y = Math.cos((tau * i) / 8) * r * 0.78
    valve.block(x, y, 0.22, 0.239, 0.23, 0.17, white)
  }
  const closed = lock.mesh(glow),
    open = valve.mesh(glow)
  root.add(back.mesh(), closed, open)
  return { root, closed, open }
}

function channels(parent, vm) {
  const g = new Batch(),
    hot = new Batch(),
    { a } = vm,
    plates = []
  for (const side of sides) {
    for (let i = 0; i < 10; i++) {
      g.block(side * 6.43, 0.013, -4.5 + 2 * i, 0.115, 0.025, 1.4, yellow)
      g.block(side * 6.75, 0.015, -4.5 + 2 * i, 0.092, 0.03, 1.95, dark)
    }
    for (let j = 0; j < 20; j++) {
      g.block(side * (0.36 + j * 0.71), 0.038, -4.43, 0.42, 0.07, 0.45, j % 2 ? dark : gold)
    }
    for (let j = 0; j < 3; j++) {
      const x = side * 11.88,
        z = -3 + j * 8.14
      g.block(x, 1.15, z, 0.17, 2.31, 0.45, black)
      hot.block(x - side * 0.085, 1.23, z, 0.12, 1.92, 0.23, cyan)
    }
  }
  for (const n of [2, 3, 4]) {
    const x = a.site.x[n],
      z = a.site.z[n]
    const b = new Batch()
    for (let j = 0; j < 16; j++) {
      const q = (tau * j) / 16,
        dx = Math.sin(q),
        dz = Math.cos(q)
      g.block(x + dx * 1.72, 0.037, z + dz * 1.72, 0.61, 0.065, 0.61, ink)
      b.block(dx * 1.72, 0.09, dz * 1.72, 0.47, 0.055, 0.47, cyan)
    }
    for (let j = 0; j < 3; j++)
      for (const dir of sides) {
        for (let r = 0; r < 3; r++) {
          const d = 0.23 * r
          b.block(dir * d, 0.056, -0.78 + j * 0.57 + d * 0.62, 0.226, 0.069, 0.235, white)
        }
      }
    g.block(x, 0.036, z, 2.6, 0.062, 2.6, steel)
    for (let j = -4; j <= 4; j++) g.block(x + j * 0.254, 0.069, z, 0.11, 0.02, 2.16, dark)
    const plate = attach(parent, b.mesh(glow), x, 0, z)
    plates.push(plate)
  }
  parent.add(g.mesh(), hot.mesh(glow))
  return plates
}

function ribbons(parent, high) {
  const b = new Batch(),
    color = high ? grape : orange
  b.block(0, 0, 0, 30, 0.19, 0.27, color)
  for (let i = 0; i < 88; i++) {
    const x = (i - 43.5) * 0.341
    b.block(
      x,
      ((i % 3) - 1) * 0.04,
      0.134,
      0.3,
      0.108,
      0.13,
      i % 3 === 0 ? white : high ? 0xf9b2ff : yellow,
    )
  }
  for (let i = -5; i <= 5; i++) {
    for (let j = 0; j < 4; j++)
      for (const s of sides)
        b.block(
          i * 2.8 + j * 0.14 * s,
          (high ? -1 : 1) * (0.18 - j * 0.081),
          0.2,
          0.15,
          0.102,
          0.1,
          white,
        )
  }
  const mesh = attach(parent, b.mesh(glow))
  return mesh
}

export function pressRoom(scene, vm) {
  const { s, e } = vm
  const root = positioned(scene)
  const { eyes, crown, seals } = shell(root),
    arms = sides.map(side => piston(root, side))
  const valve = aperture(root, e),
    pads = channels(root, vm)
  const waves = [ribbons(root, false), ribbons(root, true)]
  const sparks = new Batch()
  for (let k = 0; k < 31; k++) {
    const z = k * 0.6,
      x = Math.sin(k * 237) * 2.34
    sparks.block(x, 0, z, 0.16 + 0.08 * (k % 3), 0.19, 0.24, k % 2 ? white : cyan)
  }
  const spray = attach(root, sparks.mesh(glow))
  spray.scale.z = 0.12
  const pieces = new Batch()
  for (let i = 0; i < 58; i++) {
    const angle = i * 2.399963,
      reach = 2.3 + (i % 13) * 0.38
    pieces.block(
      Math.sin(angle) * reach,
      Math.cos(angle) * reach * 0.78,
      (i % 7) * 0.4,
      i % 3 ? 0.14 : 0.23,
      i % 2 ? 0.28 : 0.12,
      0.12,
      [cyan, white, lime, yellow, peach, grape][i % 6],
    )
  }
  const burst = attach(root, pieces.mesh(glow))
  function pose(clock, reduced = false, show = false) {
    const t = clock / 60,
      turn = reduced ? 0 : t
    const celebrating = s.active === 3
    const unlocked = s.active === 1 || celebrating
    const crossing = s.nextWave >= e.sweepStart() && !celebrating
    const ready = !crossing && s.nextWave > e.sweepStart() - 54 && !celebrating
    const push = ready ? (s.nextWave - e.sweepStart() + 54) / 54 : 0
    const pop = celebrating ? e.releasePose() : 0
    const motion = reduced ? 0 : pop
    crown.position.y = 8.64 + motion * (10 - 5 * motion)
    crown.rotation.z = motion * 1.35
    crown.position.x = motion * 1.85
    for (let i = 0; i < seals.length; i++) seals[i].visible = i >= s.scoreA
    burst.visible = celebrating && !reduced
    if (burst.visible) {
      burst.position.set(e.capX(), e.capY() + pop * (10 - 9 * pop), e.capZ())
      burst.rotation.z = 0.87 * pop
      burst.scale.setScalar(Math.min(1, 0.12 + pop * 1.4))
    }
    eyes.position.x = celebrating ? 0 : 0.24 * Math.sin(turn * 0.9)
    eyes.position.y = -pop * 0.34
    for (const [i, arm] of arms.entries()) {
      arm.rotation.z = sides[i] * (0.08 * Math.sin(turn * 2 + i) - 0.41 * push + pop * 0.76)
      arm.position.y =
        4.72 + push * 0.8 + (reduced ? 0 : 0.16 * Math.cos(turn * 2.06 + i)) - 0.62 * pop
    }
    valve.root.position.x = e.capX()
    valve.closed.visible = !unlocked
    valve.open.visible = unlocked
    valve.open.rotation.z = turn * 2.3
    valve.open.scale.setScalar(1 + motion * 0.27)
    valve.open.position.set(motion * 2.5, motion * (7 - 12 * motion), motion * 2.4)
    for (const [i, pad] of pads.entries()) pad.visible = i === s.scoreA
    for (const [i, m] of waves.entries()) {
      m.visible = !show && (crossing || ready) && +e.sweepHigh() === i
      if (m.visible) {
        m.position.y = i ? 1.19 : 0.28
        m.position.z = crossing ? e.sweepZ() : -4.7
        m.scale.y = crossing ? 1 : 0.32 + push * 0.32
      }
    }
    spray.visible = (celebrating || unlocked) && !reduced
    if (spray.visible) {
      spray.position.set(
        0.9 * Math.sin(turn * 2),
        9.74 + Math.sin(turn * 8) * 0.16 + pop * 4.2,
        -8.53,
      )
      spray.rotation.z = turn * 1.8
      spray.scale.x = celebrating ? 1.5 : 0.45
    }
  }
  return pose
}
