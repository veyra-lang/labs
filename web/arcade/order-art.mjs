import {
  Batch,
  positioned,
  glow,
  white,
  black,
  dark,
  orange,
  yellow,
  cyan,
  flavors,
} from './blocks.mjs'
// Shopfront reliefs. Each step is its own row of lit signs above the
// physical counter. A single bright three-dimensional marker follows play.
const tau = 2 * Math.PI
const sides = [-1, 1]
const palettes = [
  [yellow, 0xff842a, 0xffcc66, 0xff5264],
  [0x4fecc5, 0x0981bf, 0x83fdff, 0xfb5945],
  [0xff5353, 0xa02655, 0xffd96d, 0x62fbea],
  [0xffac45, 0xaa4324, 0xffecbd, 0x67e89b],
  [0xff6fa2, 0x633bdd, 0xc0a1ff, 0x4efcff],
]
function face(body, light, t, x, y, z, h = 1) {
  for (const side of sides) {
    body.block(x + side * 1.04 * h, y + 0.14 * h, z, 0.48 * h, 0.89 * h, 0.16, black)
    light.block(x + side * 1.04 * h, y + 0.37 * h, z + 0.09, 0.21 * h, 0.24 * h, 0.064, white)
    light.block(x + side * 1.52 * h, y - 0.34 * h, z, 0.6 * h, 0.21 * h, 0.13, t[3])
    body.block(x + side * 0.38 * h, y - 0.66 * h, z, 0.39 * h, 0.31 * h, 0.19, dark)
  }
  body.block(x, y - 0.88 * h, z, 0.47 * h, 0.27 * h, 0.18, dark)
}
function sign(b, l, x, y, z, n, j) {
  const c = palettes[n]
  const h = (dx, dy, w, high, depth, paint, off = 0) =>
    b.block(x + dx, y + dy, z + off, w, high, depth, paint)
  if (n === 0) {
    // The fizzy lemon above Canary Yard.
    for (let i = -4; i <= 4; i++)
      h(0, i * 0.53, 5.63 - 0.23 * i * i, 0.55, 2.14, c[i <= -3 ? 1 : 0])
    h(0, 2.67, 0.57, 0.99, 1, dark)
    for (let i = 0; i < 4; i++)
      h(0.57 + i * 0.49, 2.72 + i * 0.24, 0.67, 0.91 - i * 0.12, 0.91, i < 2 ? 0x36d38f : 0x5df68f)
    h(-1.94, 0.97, 0.92, 0.44, 0.28, white, 1.08)
    h(-1.39, 1.38, 0.54, 0.42, 0.28, white, 1.08)
    face(b, l, c, x, y - 0.22, z + 1.16)
  } else if (n === 1) {
    // Night market pufferfish with folded fins.
    for (let i = -3; i <= 3; i++) h(0, i * 0.62, 6.11 - 0.35 * i * i, 0.64, 2.5, c[i < 0 ? 2 : 0])
    for (const d of sides) {
      for (let k = 0; k < 4; k++)
        h(d * (2.89 + 0.31 * k), 0.25 * k, 0.53, 1.4 - 0.26 * k, 0.66, c[3])
      h(d * 1.6, 2.21, 0.48, 0.88, 0.86, c[1])
    }
    for (let k = 0; k < 3; k++)
      l.block(x + 2.9 + 0.62 * k, y + 2.01 + k * 1.01, z, 0.44, 0.44, 0.44, k % 2 ? white : c[2])
    face(b, l, c, x, y, z + 1.31)
  } else if (n === 2) {
    // A giant bowl of broth. Pixel steam trails mark both chopsticks.
    for (let i = 0; i < 6; i++)
      h(0, i * 0.48 - 2.17, 3.8 + 0.65 * i, 0.5, 2.38, i === 4 ? white : c[i % 2])
    for (let i = 0; i < 3; i++) {
      h(i * 1.28 - 1.42, 0.84, 0.96, 0.93, 0.97, i === 2 ? c[3] : white)
      h(i * 1.28 - 1.42, 0.84, 0.45, 0.48, 0.16, yellow, 0.56)
    }
    for (let i = 0; i < 9; i++) {
      for (const d of sides) h(1.33 + i * 0.17 + d * 0.44, 0.58 + i * 0.46, 0.26, 0.56, 0.52, c[2])
      if (i % 2 === 0)
        l.block(x - 2 + Math.cos(i) * 0.27, y + 1.54 + i * 0.32, z, 0.29, 0.45, 0.4, white)
    }
    face(b, l, c, x, y - 0.64, z + 1.25)
  } else if (n === 3) {
    // Waffle dials and butter. Strips on the face are raised geometry.
    h(0, 0, 5.32, 5.32, 1.86, c[1])
    for (let q = -2; q <= 2; q++)
      for (let r = -2; r <= 2; r++) h(q * 1.02, r * 1.02, 0.92, 0.92, 0.55, c[0], 0.99)
    h(0.78, 2.92, 1.89, 0.51, 1.77, c[2])
    h(-1.96, 2.69, 1.22, 0.31, 1.92, orange)
    face(b, l, c, x, y, z + 1.36)
  } else {
    // A neon crown with two off-centre pods.
    for (let i = -3; i <= 3; i++) h(0, i * 0.68, 5.7 - 0.25 * i * i, 0.68, 2.38, c[Math.abs(i) % 2])
    for (const d of sides) {
      for (let k = 0; k < 3; k++)
        l.block(x + d * (2.68 + k * 0.49), y + k * 0.33, z, 0.7, 0.53, 0.73, c[3])
      for (let k = 0; k < 2; k++) h(d * (1.71 + k * 0.16), 2.3 + k * 0.68, 0.66, 0.82, 0.87, yellow)
    }
    h(0, 2.72, 0.87, 2.42, 1, yellow)
    l.block(x, y + 3.99, z, 0.47, 0.47, 0.62, c[3])
    face(b, l, c, x, y, z + 1.29)
  }
}
function district(root, vm) {
  const b = new Batch(),
    lit = new Batch(),
    n = vm.e.orderDistrict(),
    c = palettes[n]
  const stops = vm.a.booth
  const ring = n >= 2 && vm.s.orderId !== 50
  for (let k = 0; k < 6; k++) {
    const x = stops.x[k],
      z = stops.z[k],
      task = stops.duty[k]
    const oldX = k ? stops.x[k - 1] : vm.a.site.x[0]
    const oldZ = k ? stops.z[k - 1] : vm.a.site.z[0]
    for (let i = 1; i <= 8; i++) {
      const a = i / 9
      const u = oldX * (1 - a) + x * a,
        v = oldZ * (1 - a) + z * a
      b.block(u, 0.014, v, 0.38, 0.032, 0.31, i % 2 ? 0x363857 : c[2])
    }
    const y = task === 2 ? 1.06 : 0
    for (const side of sides) {
      b.block(x + side * 1.37, y + 0.048, z, 0.095, 0.073, 1.56, black)
      for (let u = -2; u <= 2; u++)
        b.block(x + side * 1.37, y + 0.096, z + u * 0.32, 0.12, 0.038, 0.24, c[2])
      if (task === 3) {
        const dx = stops.dx[k],
          dz = stops.dz[k]
        const sx = x - side * 2.83 * dz,
          sz = z + side * 2.83 * dx
        b.block(sx, 0.51, sz, dz ? 0.29 : 1.92, 1.04, dz ? 1.92 : 0.29, ink)
        for (let i = 0; i < 4; i++)
          lit.block(
            sx - dx * 0.97,
            0.23 * i + 0.18,
            sz - dz * 0.97,
            dz ? 0.32 : 0.076,
            0.13,
            dz ? 0.076 : 0.32,
            c[2],
          )
      }
      if (ring) continue
      const tx = side * 14.5
      const roof = 5.64 + (stops.paint[k] % 3) * 0.51
      b.block(tx, 2.9, z + 3.5, 0.22, 5.83, 0.24, dark)
      b.block(tx, 5.54, z + 3, 1.98, 0.11, 0.44, ink)
      b.block(tx, 5.58, z + 3.3, 0.27, 0.12, 1.5, dark)
      // Side marquees and a strip of semaphore lanterns.
      const bar = side * (8.92 + Math.abs(x) * 0.39)
      b.block((bar + tx) / 2, roof, z + 3.34, Math.abs(tx - bar) + 0.18, 0.18, 0.52, dark)
      b.block(tx, roof - 0.58, z + 3.36, 0.1, 1.25, 0.25, dark)
      for (let i = 0; i < 6; i++) {
        const t = i / 5,
          at = tx + (bar - tx) * t
        const high = roof - 0.54 - 0.16 * (i % 2)
        lit.block(at, high, z + 3.33, 0.39, 0.61, 0.41, i % 3 ? c[3] : c[2])
        b.block(at, high - 0.37, z + 3.33, 0.41, 0.13, 0.43, ink)
      }
    }
    if (k % 2 === 0 && !ring) {
      const vx = (k === 2 ? -1 : 1) * 12
      const high = 8.91 + (k === 2 ? 0.71 : 0)
      b.block(vx, high * 0.5, z - 0.23, 0.48, high, 0.47, dark)
      sign(b, lit, vx, high, z, n, k)
    }
  }
  if (ring) {
    const signX = vm.a.site.x[0] < 0 ? -1 : 1
    if (n === 2) {
      for (const side of sides) {
        sign(b, lit, side * 12, 7.23, -21, n, 0)
        b.block(side * 12, 3.55, -21.5, 0.51, 7.2, 0.51, ink)
        for (let d = -14; d <= 13; d += 3) {
          const xx = side * 20.78
          b.block(xx, 3.84, d, 0.17, 7.64, 0.17, ink)
          b.block(xx, 7.66, d, 2.4, 0.15, 0.22, ink)
          for (const j of sides)
            lit.block(xx + j * 0.9, 6.99, d, 0.66, 1.29, 0.62, j > 0 ? orange : yellow)
        }
      }
    } else if (n === 3) {
      for (const side of sides) {
        sign(b, lit, side * 7, 10.48, 1, n, 0)
        b.block(side * 7, 8.13, 0, 0.37, 4.87, 0.37, dark)
        for (let t = 0; t < 6; t++) {
          const x = side * 21.3,
            h = 2.21 + (t % 3)
          b.block(x, h * 0.5, t * 5.58 - 14, 0.41, h, 0.41, 0x854041)
          lit.block(x, h, t * 5.58 - 14, 0.59, 0.65, 0.59, c[2])
        }
      }
    } else {
      sign(b, lit, signX * 15, 9.3, 0.32, n, 0)
      b.block(signX * 15, 6, 0.22, 0.33, 6, 0.35, ink)
      for (let k = 0; k < 34; k++) {
        const x = -22.44 + k * 1.36
        const y = 8.24 + 1.67 * Math.cos(0.41 * k)
        b.block(x, y, -17, 1.39, 0.12, 0.12, ink)
        lit.block(x, y - 0.33, -17, 0.26, 0.48, 0.26, flavors[k % 6])
      }
    }
  }
  // The last counter is an unmistakable chequered gate.
  const lastX = stops.x[5],
    lastZ = stops.z[5]
  for (let j = 0; j < 20; j++) {
    const x = lastX + (j - 9.5) * 0.44
    for (let i = 0; i < 3; i++)
      lit.block(x, 4.63 + 0.44 * i, lastZ, 0.44, 0.44, 0.39, (i + j) % 2 ? white : ink)
  }
  for (const s of sides) {
    b.block(lastX + 4.29 * s, 2.26, lastZ, 0.53, 4.52, 0.62, ink)
    lit.block(lastX + 4.29 * s, 2.29, lastZ - stops.dz[5] * 0.33, 0.23, 4.47, 0.05, c[3])
  }
  root.add(b.mesh(), lit.mesh(glow))
}
const ink = 0x211c43
function symbol(j, c) {
  const main = new Batch(),
    lit = new Batch()
  if (j === 0) {
    main.block(0, 0, 0, 0.64, 0.9, 0.61, orange)
    for (const y of [-0.47, 0.47]) main.block(0, y, 0, 0.63, 0.1, 0.61, white)
    lit.block(0, 0.1, 0.315, 0.45, 0.27, 0.023, yellow)
    lit.block(0.21, 0, 0.321, 0.11, 0.26, 0.033, white)
    lit.block(-0.19, 0, 0.321, 0.11, 0.26, 0.033, white)
    main.block(0, -0.17, 0.321, 0.28, 0.087, 0.07, black)
  } else {
    for (let k = -2; k <= 2; k++) {
      main.block(k * 0.16, Math.abs(k) * 0.135, 0, 0.24, 0.31, 0.31, black)
      lit.block(k * 0.16, Math.abs(k) * 0.135, 0, 0.18, 0.19, 0.35, c)
    }
  }
  return [main.mesh(), lit.mesh(glow)]
}
function marker(root, task) {
  const c =
    task === 1 || task === 9 ? cyan : task === 3 ? flavors[2] : task === 12 ? flavors[4] : yellow
  const base = positioned(root),
    coin = positioned(base),
    rim = new Batch()
  for (let k = 0; k < 32; k++) {
    const a = (k * tau) / 32
    rim.block(
      Math.sin(a) * 1.32,
      0.1,
      Math.cos(a) * 1.32,
      0.27,
      0.09,
      0.26,
      k % 4 === 0 ? white : c,
    )
    if (k % 8 === 0) rim.block(Math.sin(a) * 1.31, 0.29, Math.cos(a) * 1.31, 0.16, 0.37, 0.16, c)
  }
  const hoop = rim.mesh(glow)
  base.add(hoop)
  coin.add(...symbol(task, c))
  return { base, coin, hoop }
}
export function shiftStreet(root, vm) {
  district(root, vm)
  const { a, s, e } = vm
  const flags = Array.from(a.booth.duty, task => marker(root, task))
  const halos = [1, 2].map(() => {
    const group = positioned(root)
    const light = new Batch()
    for (let k = 0; k < 12; k++) {
      const a = (tau * k) / 12
      light.block(0.73 * Math.cos(a), 0, 0.73 * Math.sin(a), 0.27, 0.064, 0.23, cyan)
    }
    group.add(light.mesh(glow))
    return group
  })
  return (tick, reduced) => {
    const step = e.orderStep(),
      time = reduced ? 0 : tick / 60
    for (const [j, { base, coin, hoop }] of flags.entries()) {
      base.visible = j === step && s.result === -2
      if (!base.visible) continue
      const task = e.orderJob(),
        enemy = e.orderOpponents() > 0
      const y = task === 2 ? e.orderHeight() : 0
      base.position.set(e.orderX(), y, e.orderZ())
      coin.visible = !enemy && e.orderDistance() > 1.68
      coin.position.y = (task === 5 ? 2.36 : task === 3 ? 0.43 : 1.04) + 0.091 * Math.sin(time * 3)
      coin.rotation.y =
        Math.atan2(-a.booth.dx[step], -a.booth.dz[step]) +
        (task === 0 ? 0.49 * Math.sin(time * 1.9) : 0)
      hoop.rotation.y = time * 0.48
    }
    for (let k = 0; k < 2; k++) {
      const glow = halos[k],
        i = k + 1,
        p = a.player
      glow.visible = !!(p.alive[i] && e.orderUse())
      if (glow.visible) {
        glow.position.set(p.x[i], p.y[i] + 1 + 0.67 * Math.sin(time * 3), p.z[i])
        glow.rotation.y = time * 2
      }
    }
  }
}
