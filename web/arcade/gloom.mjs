// The street after dark: three neon signs, the guests, their bursts and the
// lamps that light the walls. Everything is built from the same blocks.
import * as R from '../../packages/engine/render/index.mjs'
import {
  attach,
  positioned,
  Batch,
  glow,
  white,
  black,
  dark,
  orange,
  yellow,
  cyan,
  flavors,
  shaded,
  pixelTexture,
  dispose,
} from './blocks.mjs'
const tau = Math.PI * 2
const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
export const signTints = [0x35e6ff, 0xff5aa8, 0xffc935]
const signNames = ['FIZZ', 'POP!', 'GLOW']
const labels = [0xff5a4a, 0x2fc7ff, 0xc478fa, 0x71e05b]
const css = c => '#' + c.toString(16).padStart(6, '0')

function halo(color, size, opacity = 1) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d')
  c.width = c.height = 64
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255,255,255,1)')
  fade.addColorStop(0.35, 'rgba(255,255,255,.38)')
  fade.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = fade
  g.fillRect(0, 0, 64, 64)
  const map = new R.Bitmap(c)
  return new R.Mesh(
    R.plane(size, size),
    new R.Flat({
      map,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: 'add',
      side: 'both',
      fog: false,
    }),
  )
}
function lettering(text, tint, lit) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d')
  c.width = 128
  c.height = 48
  g.font = '34px Display,sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  if (lit) {
    g.shadowColor = css(tint)
    for (const blur of [14, 7]) {
      g.shadowBlur = blur
      g.lineWidth = 5
      g.strokeStyle = css(tint)
      g.strokeText(text, 64, 26)
    }
    g.shadowBlur = 0
    g.lineWidth = 2.4
    g.strokeStyle = '#ffffff'
    g.strokeText(text, 64, 26)
    g.fillStyle = css(shaded(tint, 0.34))
    g.fillText(text, 64, 26)
  } else {
    g.lineWidth = 4
    g.strokeStyle = '#4a4a78'
    g.strokeText(text, 64, 26)
    g.fillStyle = '#1c1b38'
    g.fillText(text, 64, 26)
  }
  return pixelTexture(c)
}
// A sign on two posts. Its tubes, pool and lamp follow the gas inside.
function neonSign(scene, x, y, z, k) {
  const tint = signTints[k],
    root = positioned(scene, x, y, z),
    top = positioned(root, 0, 3.5, 0),
    frame = new Batch()
  for (const s of [-1, 1]) {
    frame.block(s * 1.86, 1.95, 0, 0.16, 3.9, 0.16, 0x34345a)
    frame.block(s * 1.86, 0.12, 0, 0.5, 0.24, 0.5, dark)
  }
  frame.block(0, 3.5, 0, 3.9, 1.62, 0.18, 0x15142c)
  for (const s of [-1, 1]) frame.block(0, 3.5 + s * 0.84, 0, 4.06, 0.12, 0.26, 0x3b3b66)
  root.add(frame.mesh())
  const on = lettering(signNames[k], tint, true),
    off = lettering(signNames[k], tint, false)
  const faces = [0, 1].map(side => {
    const m = new R.Mesh(R.plane(3.62, 1.36), new R.Flat({ map: off, transparent: true }))
    m.rotation.y = side * Math.PI
    return attach(top, m, 0, 0, side ? -0.1 : 0.1)
  })
  const tubes = new Batch()
  for (const s of [-1, 1]) {
    tubes.block(0, 3.5 + s * 0.72, 0.13, 3.74, 0.055, 0.055, tint)
    tubes.block(0, 3.5 + s * 0.72, -0.13, 3.74, 0.055, 0.055, tint)
    for (const d of [-1, 1]) tubes.block(s * 1.84, 3.5, d * 0.13, 0.055, 1.49, 0.055, tint)
  }
  const wire = tubes.mesh(glow)
  root.add(wire)
  const shine = halo(tint, 9.5, 0.55)
  attach(root, shine, 0, 3.5, 0)
  const pool = halo(tint, 9.4, 0.5)
  pool.rotation.x = -Math.PI / 2
  attach(root, pool, 0, 0.05, 0)
  const edge = new R.Mesh(
    R.ring(3.02, 3.2, 40),
    new R.Flat({ color: tint, transparent: true, depthWrite: false }),
  )
  edge.rotation.x = -Math.PI / 2
  attach(root, edge, 0, 0.045, 0)
  const dial = new Batch(),
    pips = []
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * tau
    const pip = new Batch()
    pip.block(0, 0, 0, 0.34, 0.07, 0.16, tint)
    const m = pip.mesh(glow)
    m.position.set(Math.sin(a) * 2.76, 0.06, Math.cos(a) * 2.76)
    m.rotation.y = a
    pips.push(m)
    root.add(m)
  }
  const ray = new R.Mesh(
    R.cylinder(0.34, 0.9, 34, 12, 1, true),
    new R.Flat({
      color: tint,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      blending: 'add',
      side: 'both',
      fog: false,
    }),
  )
  attach(root, ray, 0, 21, 0)
  const lamp = attach(root, new R.PointLight(tint, 0, 17, 1), 0, 2.7, 0)
  let was = null,
    pop = 0
  return {
    root,
    top,
    update(t, dt, lit, gas, bitten, camera) {
      if (lit !== was) {
        for (const f of faces) f.material.map = lit ? on : off
        if (lit && was !== null) pop = 1
        was = lit
      }
      pop = Math.max(0, pop - dt * 1.6)
      // A sign that runs low stutters like a tired tube.
      const low = lit && gas < 0.25,
        stutter = low ? (Math.sin(t * 31 + k) + Math.sin(t * 47) > 0.5 ? 0.35 : 1) : 1
      const power = lit ? stutter * (0.94 + 0.06 * Math.sin(t * 9 + k)) + pop * 1.4 : 0
      wire.visible = lit && stutter > 0.5
      shine.visible = lit
      shine.material.opacity = 0.42 * power
      shine.quaternion.copy(camera.quaternion)
      pool.material.opacity = lit ? 0.4 * power : gas * 0.2
      ray.visible = lit
      ray.material.opacity = 0.1 * power
      edge.material.opacity = lit ? 0.9 : 0.35 + 0.2 * Math.sin(t * 4)
      lamp.intensity = lit ? 10.5 * power : gas * 3
      lamp.visible = lamp.intensity > 0.2
      const shake = bitten ? Math.sin(t * 70) * 0.07 : 0
      top.position.x = shake
      for (let i = 0; i < 24; i++) pips[i].visible = i < Math.ceil(gas * 24)
    },
  }
}

// The guests. Units are sixteenths, as in the cast.
const eyes = (l, y, z, w, h, gap, tint = 0xfff7c4) => {
  for (const s of [-1, 1]) l.block(s * gap, y, z, w, h, 0.5, tint)
}
function can(kind, n) {
  const root = new R.Group(),
    body = positioned(root),
    b = new Batch(),
    l = new Batch(),
    gold = kind === 3,
    tint = gold ? 0xffc72e : labels[n % 4],
    trim = gold ? 0xfff0a0 : 0xc6cee6
  for (const [w, d] of [
    [9.4, 6.4],
    [6.4, 9.4],
    [8.4, 8.4],
  ]) {
    b.block(0, 9.4, 0, w, 11, d, tint)
    b.block(0, 9.6, 0, w + 0.16, 3.2, d + 0.16, gold ? 0xfff3b0 : white)
    b.block(0, 15.2, 0, w - 0.9, 0.9, d - 0.9, trim)
    b.block(0, 3.6, 0, w - 0.9, 0.9, d - 0.9, trim)
  }
  b.block(0, 15.9, 0, 6.2, 0.5, 6.2, shaded(trim, 0.8))
  b.block(0.7, 16.5, 0.6, 2.2, 0.7, 3.6, dark)
  // A torn mouth, two angry eyes.
  b.block(0, 6.3, 4.72, 6.6, 2.9, 0.4, black)
  for (let i = 0; i < 4; i++) {
    b.block(-2.4 + i * 1.6, 7.3, 4.95, 0.85, 1.1, 0.35, white)
    b.block(-1.7 + i * 1.3, 5.3, 4.95, 0.75, 0.9, 0.35, white)
  }
  eyes(l, 11.2, 4.95, 2.1, 1.7, 2.2, gold ? 0xffffff : 0xfff17a)
  for (const s of [-1, 1]) {
    b.block(s * 2.2, 11.1, 5.2, 0.8, 1, 0.5, black)
    b.block(s * 2.7, 12.7, 5, 2.9, 0.9, 0.8, black)
    b.block(s * 1.5, 12.2, 5.05, 1.4, 0.8, 0.8, black)
  }
  body.add(b.mesh(), l.mesh(glow))
  const legs = [-1, 1].map(s => {
    const f = new Batch()
    f.block(0, -1.2, 0, 1.5, 2.6, 1.5, dark)
    f.block(0, -2.7, 0.7, 2.3, 1, 3.4, gold ? orange : shaded(tint, 0.6))
    return attach(root, f.mesh(), s * 2.3, 3.4, 0)
  })
  const arms = [-1, 1].map(s => {
    const f = new Batch()
    f.block(s * 0.7, -1.4, 0, 1.3, 3.6, 1.3, dark)
    f.block(s * 0.8, -3.4, 0.4, 2, 1.6, 2, shaded(tint, 0.75))
    return attach(body, f.mesh(), s * 4.9, 10, 0)
  })
  return { root, body, legs, arms, size: 0.072 }
}
function chomper() {
  const root = new R.Group(),
    body = positioned(root),
    b = new Batch(),
    l = new Batch()
  b.block(0, 14, -1.5, 15, 19, 11, 0x7c3fa0)
  b.block(0, 24, -1.5, 16, 1.6, 12, 0x3d2560)
  b.block(0, 4.6, -1.5, 16, 1.6, 12, 0x3d2560)
  for (const s of [-1, 1]) b.block(s * 7.6, 14, -1.5, 1.3, 19, 12, 0x54307c)
  // The plate in front: steel, rivets and hazard stripes.
  b.block(0, 13.4, 5.2, 17, 17.6, 1.8, 0x7f8bb0)
  b.block(0, 13.4, 6.2, 15, 15.2, 0.5, 0x9aa7c8)
  for (const s of [-1, 1])
    for (const v of [-1, 1]) b.block(s * 6.6, 13.4 + v * 6.4, 6.6, 1.2, 1.2, 0.5, 0x4d5678)
  for (let i = 0; i < 5; i++) b.block(-6 + i * 3, 6.4, 6.6, 1.7, 2.3, 0.4, i % 2 ? black : yellow)
  b.block(0, 13, 6.55, 10.8, 5.2, 0.4, black)
  for (let i = 0; i < 5; i++) {
    b.block(-4.2 + i * 2.1, 14.8, 6.9, 1.35, 1.9, 0.5, white)
    b.block(-3.2 + i * 1.6, 11.4, 6.9, 1.1, 1.6, 0.5, white)
  }
  eyes(l, 19.2, 6.7, 3, 2.1, 3.8, 0xff6a5c)
  for (const s of [-1, 1]) b.block(s * 3.9, 20.8, 6.8, 4.2, 1, 0.8, black)
  // The way in: a glowing tank on its back.
  b.block(0, 14, -7.6, 10.5, 12.5, 1.6, dark)
  l.block(0, 14, -8.6, 7.4, 9.4, 1.4, 0xff4f9a)
  l.block(0, 15.4, -9.4, 4.2, 4.6, 0.6, 0xffc4dc)
  body.add(b.mesh(), l.mesh(glow))
  const legs = [-1, 1].map(s => {
    const f = new Batch()
    f.block(0, -1.6, 0, 4, 3.6, 4.4, dark)
    f.block(0, -3.4, 0.8, 5, 1.3, 6.4, 0x54307c)
    return attach(root, f.mesh(), s * 4.4, 4.2, -1)
  })
  return { root, body, legs, arms: [], size: 0.072 }
}
function corker() {
  const root = new R.Group(),
    body = positioned(root),
    b = new Batch(),
    l = new Batch()
  for (const [w, d] of [
    [8, 5.4],
    [5.4, 8],
    [7, 7],
  ]) {
    b.block(0, 9.6, 0, w, 12, d, 0x1f9460)
    b.block(0, 16.6, 0, w * 0.72, 2.4, d * 0.72, 0x2bb673)
    b.block(0, 8.8, 0, w + 0.2, 4.2, d + 0.2, 0xfff0c4)
  }
  b.block(0, 20, 0, 3, 5, 3, 0x2bb673)
  b.block(0, 22.4, 0, 3.6, 0.9, 3.6, yellow)
  const stopper = new Batch()
  stopper.block(0, 0, 0, 2.7, 2.6, 2.7, 0xe3a668)
  stopper.block(0, 1.2, 0, 3.4, 1.2, 3.4, 0xc98a4c)
  const plug = attach(body, stopper.mesh(), 0, 23.8, 0)
  b.block(0, 13.3, 3.7, 5.2, 4, 0.5, black)
  l.block(0, 13.4, 4.1, 3, 2.4, 0.4, 0xb9ff6b)
  b.block(0, 13.4, 4.4, 1, 1.9, 0.3, black)
  b.block(0, 15.7, 4, 6, 1, 1, 0x0e5c3a)
  b.block(0, 8.8, 4.2, 3.6, 0.6, 0.4, black)
  body.add(b.mesh(), l.mesh(glow))
  const legs = [-1, 1].map(s => {
    const f = new Batch()
    f.block(0, -1.4, 0, 1.6, 3.2, 1.6, dark)
    f.block(0, -3, 0.6, 2.5, 1, 3.4, 0x0e5c3a)
    return attach(root, f.mesh(), s * 1.9, 3.6, 0)
  })
  return { root, body, legs, arms: [], plug, size: 0.073 }
}
function keg() {
  const root = new R.Group(),
    body = positioned(root),
    b = new Batch(),
    l = new Batch()
  for (const [w, d] of [
    [22, 14],
    [14, 22],
    [19, 19],
  ]) {
    b.block(0, 21, 0, w, 28, d, 0xb8552f)
    b.block(0, 21, 0, w + 2.4, 13, d + 2.4, 0xcf6a38)
    for (const y of [9, 15, 27, 33]) b.block(0, y, 0, w + 2.9, 1.7, d + 2.9, 0x5e6a92)
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * tau
    b.block(Math.sin(a) * 9.6, 37, Math.cos(a) * 9.6, 4, 3, 4, i % 2 ? yellow : 0xffa52e)
  }
  b.block(0, 38, 0, 18, 2.4, 18, yellow)
  b.block(0, 39.6, 0, 13, 1, 13, white)
  b.block(0, 17.6, 12.3, 14, 7, 0.7, black)
  for (let i = 0; i < 6; i++) {
    b.block(-5.5 + i * 2.2, 20.2, 12.8, 1.5, 2.2, 0.6, white)
    b.block(-4.4 + i * 1.8, 15.2, 12.8, 1.2, 1.9, 0.6, white)
  }
  eyes(l, 26, 12.6, 4.6, 3.6, 4.6, 0xff5a3c)
  for (const s of [-1, 1]) {
    b.block(s * 4.4, 26, 13, 1.6, 2, 0.6, black)
    b.block(s * 5.2, 29, 12.8, 6.4, 1.8, 1.4, black)
    b.block(s * 2.6, 27.9, 12.9, 2.6, 1.5, 1.4, black)
  }
  body.add(b.mesh(), l.mesh(glow))
  const legs = [-1, 1].map(s => {
    const f = new Batch()
    f.block(0, -2.6, 0, 5.4, 5.6, 5.4, dark)
    f.block(0, -5.4, 1, 7, 1.8, 9, 0x5e6a92)
    return attach(root, f.mesh(), s * 5.6, 6.4, 0)
  })
  const arms = [-1, 1].map(s => {
    const f = new Batch()
    f.block(s * 2, -4, 0, 4, 11, 4, dark)
    f.block(s * 2.2, -10.4, 0.8, 6.4, 6, 6.4, 0xcf6a38)
    f.block(s * 2.2, -10.4, 4.2, 6.8, 1.7, 1, 0x5e6a92)
    return attach(body, f.mesh(), s * 12, 26, 0)
  })
  return { root, body, legs, arms, size: 0.074 }
}
const makers = [n => can(0, n), chomper, corker, n => can(3, n), keg]

export function gloom(scene, vm, fx) {
  const { a, s, e } = vm,
    signs = [0, 1, 2].map(k =>
      neonSign(scene, a.site.x[k + 2], a.site.y[k + 2], a.site.z[k + 2], k),
    )
  const figures = [],
    root = new R.Group()
  scene.add(root)
  // Lamps: the player's lantern, one muzzle and two for bursts.
  const lantern = new R.PointLight(0xffe0b0, 2, 12, 0.9),
    muzzle = new R.PointLight(white, 0, 11, 1.6),
    flashes = [0, 1].map(() => new R.PointLight(0xff9a4a, 0, 13, 1.4))
  root.add(lantern, muzzle, ...flashes)
  const rings = Array.from({ length: 8 }, () => {
    const m = new R.Mesh(
      R.ring(0.82, 1, 40),
      new R.Flat({
        color: orange,
        transparent: true,
        depthWrite: false,
        blending: 'add',
        side: 'both',
      }),
    )
    const ball = halo(0xffb35c, 2, 1)
    m.visible = ball.visible = false
    root.add(m, ball)
    return { m, ball, left: 0, size: 3 }
  })
  const slam = new R.Mesh(
    R.ring(0.93, 1, 72),
    new R.Flat({ color: 0xff6a3c, transparent: true, side: 'both', depthWrite: false }),
  )
  slam.rotation.x = -Math.PI / 2
  root.add(slam)
  const corks = Array.from({ length: a.cork.age.length }, () => {
    const b = new Batch()
    b.block(0, 0, 0, 0.17, 0.17, 0.26, 0xffd08a)
    b.block(0, 0, 0.1, 0.23, 0.23, 0.1, 0xff8a4a)
    const m = b.mesh(glow),
      h = halo(0xffa04a, 0.95, 0.75)
    m.add(h)
    root.add(m)
    return { m, h }
  })
  let nextRing = 0,
    nextFlash = 0,
    muzzleLeft = 0
  function boom(x, y, z, size, tint = 0xffa04a) {
    const r = rings[nextRing++ % rings.length]
    r.left = 1
    r.size = size
    r.m.position.set(x, y, z)
    r.ball.position.set(x, y, z)
    r.m.material.color.set(tint)
    r.ball.material.color.set(tint)
    const f = flashes[nextFlash++ % 2]
    f.position.set(x, y + 0.5, z)
    f.color.set(tint)
    f.intensity = 38
  }
  function drop(i) {
    if (figures[i]) dispose(figures[i].root)
    figures[i] = null
  }
  function update(t, dt, camera, reduced) {
    const p = a.player,
      g = a.guest
    for (let k = 0; k < 3; k++)
      signs[k].update(
        reduced ? 1 : t,
        dt,
        !!a.neon.lit[k],
        a.neon.gas[k] / 3600,
        a.neon.bitten[k] > 0,
        camera,
      )
    for (let i = 1; i < 12; i++) {
      let f = figures[i]
      if (!p.alive[i]) {
        if (f) f.root.visible = false
        continue
      }
      const kind = g.kind[i]
      if (!f || f.kind !== kind || f.life !== p.sport[i]) {
        if (!f || f.kind !== kind) {
          drop(i)
          f = figures[i] = Object.assign(makers[kind](i), { kind })
          root.add(f.root)
        }
        f.life = p.sport[i]
        f.root.position.set(p.x[i], p.y[i], p.z[i])
        f.grow = 0
      }
      f.root.visible = true
      f.grow = Math.min(1, f.grow + dt * 3)
      const move = clamp(Math.hypot(p.vx[i], p.vz[i]) / 5, 0, 1),
        speed = kind === 4 ? 7 : kind === 1 ? 9 : 16,
        stride = Math.sin(t * speed + i) * move
      const fuse = g.fuse[i],
        hurt = p.hurt[i] / 8
      f.root.position.x += (p.x[i] - f.root.position.x) * (1 - Math.exp(-dt * 26))
      f.root.position.y += (p.y[i] - f.root.position.y) * (1 - Math.exp(-dt * 26))
      f.root.position.z += (p.z[i] - f.root.position.z) * (1 - Math.exp(-dt * 26))
      f.root.rotation.y = Math.PI - p.yaw[i]
      let fat = 1,
        high = 1
      if (kind === 0 && fuse > 0) {
        fat = 1.12 + 0.13 * Math.sin(t * 46)
        high = 1.1 + 0.06 * Math.sin(t * 46 + 1)
        if (!reduced) fx.puff(p.x[i], p.y[i] + 1.2, p.z[i], fuse % 8 < 4 ? white : orange, 2, 2.4)
      }
      if (hurt) {
        fat *= 1 + 0.1 * hurt
        high *= 1 - 0.12 * hurt
      }
      f.root.scale.set(f.size * fat * f.grow, f.size * high * f.grow, f.size * fat * f.grow)
      f.legs[0].rotation.x = stride * 0.75
      f.legs[1].rotation.x = -stride * 0.75
      f.body.position.y = Math.abs(stride) * (kind === 4 ? 1.4 : 0.9)
      f.body.rotation.z = stride * (kind === 1 ? 0.05 : 0.09)
      f.body.rotation.x = kind === 0 || kind === 3 ? 0.16 * move : 0
      const [left, right] = f.arms
      if (left) {
        const up = kind === 0 || kind === 3 ? -1.7 : fuse > 0 ? -2.7 : -0.3
        left.rotation.x = up + stride * 0.4
        right.rotation.x = up - stride * 0.4
      }
      if (kind === 4 && fuse > 0) f.body.rotation.x = fuse > 24 ? -0.22 : 0.18
      if (f.plug) {
        f.body.rotation.x = fuse > 0 ? 0.52 : 0
        f.plug.visible = g.rest[i] < 110 || fuse > 0
        f.plug.position.y = 23.8 + (fuse > 0 ? Math.sin(t * 60) * 0.5 : 0)
      }
      if (kind === 3 && !reduced && Math.random() < 0.35)
        fx.puff(p.x[i], p.y[i] + 0.8, p.z[i], yellow, 1, 1.6)
    }
    lantern.position.set(p.x[0], p.y[0] + 1.5, p.z[0])
    muzzleLeft = Math.max(0, muzzleLeft - dt * 9)
    muzzle.intensity = 13 * muzzleLeft
    muzzle.visible = muzzleLeft > 0
    for (const f of flashes) {
      f.intensity *= Math.exp(-dt * 7)
      f.visible = f.intensity > 0.2
    }
    for (const r of rings) {
      r.left = Math.max(0, r.left - dt * 2.9)
      r.m.visible = r.ball.visible = r.left > 0
      if (!r.left) continue
      const out = 1 - r.left * r.left
      r.m.scale.setScalar(0.4 + r.size * out)
      r.m.quaternion.copy(camera.quaternion)
      r.m.material.opacity = r.left * 0.9
      r.ball.scale.setScalar(r.size * (0.7 + out * 0.6))
      r.ball.quaternion.copy(camera.quaternion)
      r.ball.material.opacity = r.left * r.left
    }
    slam.visible = s.slamAge > 0
    if (slam.visible) {
      const n = e.slamRadius()
      slam.scale.set(n, n, 1)
      slam.position.set(s.slamX, s.slamY + 0.12, s.slamZ)
      slam.material.opacity = clamp(1.5 - n / 11, 0, 1)
      if (!reduced)
        for (let j = 0; j < 5; j++) {
          const q = Math.random() * tau
          fx.puff(
            s.slamX + Math.sin(q) * n,
            s.slamY + 0.2,
            s.slamZ + Math.cos(q) * n,
            j % 2 ? orange : yellow,
            1,
            2.4,
          )
        }
    }
    for (let k = 0; k < corks.length; k++) {
      const { m, h } = corks[k]
      m.visible = a.cork.age[k] > 0
      if (!m.visible) continue
      m.position.set(a.cork.x[k], a.cork.y[k], a.cork.z[k])
      m.rotation.y = Math.atan2(a.cork.vx[k], a.cork.vz[k])
      h.quaternion.copy(m.quaternion).invert().multiply(camera.quaternion)
      if (!reduced && Math.random() < 0.5)
        fx.puff(a.cork.x[k], a.cork.y[k], a.cork.z[k], orange, 1, 0.5)
    }
  }
  // The rules name an event. The street answers with light.
  function effect(kind, n, small) {
    const ev = a.event,
      x = ev.x[n],
      y = ev.y[n],
      z = ev.z[n],
      many = small ? 0.35 : 1
    if (kind === 1) {
      muzzle.position.set(x, y, z)
      muzzle.color.set(flavors[ev.value[n]] ?? yellow)
      muzzleLeft = 1
    }
    if (kind === 4) boom(x, y, z, ev.tx[n] || 4)
    if (kind === 20) {
      const type = ev.to[n],
        i = ev.from[n]
      const tint = [labels[i % 4], 0xc478fa, 0x3fe08a, yellow, orange][type]
      fx.puff(x, y, z, tint, Math.round([26, 44, 30, 60, 90][type] * many), type === 4 ? 9 : 6)
      fx.puff(x, y, z, white, Math.round(12 * many), 4)
      if (type !== 0) boom(x, y, z, type === 4 ? 6 : 2.4, tint)
    }
    if (kind === 21) boom(x, y, z, 7, signTints[ev.to[n]])
    if (kind === 22) fx.puff(x, y + 1.4, z, 0x6a6a9a, Math.round(30 * many), 4)
    if (kind === 26) fx.puff(x, y + 0.4, z, 0xcdd6f0, Math.round(5 * many), 3)
    if (kind === 27) boom(x, y, z, 8, 0x6ff0ff)
    if (kind === 23) fx.puff(x, y - 0.6, z, 0xc9a58a, Math.round(60 * many), 8)
  }
  return {
    update,
    effect,
    dispose() {
      for (let i = 0; i < 12; i++) drop(i)
    },
  }
}
