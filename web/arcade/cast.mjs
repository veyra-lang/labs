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
  teams,
  inks,
  flavors,
  shaded,
  dispose,
} from './blocks.mjs'

// A toy cast built voxel by voxel, including the small character portraits.
// The same articulated figures are in the lobby and the arena.
export const skins = [
  [0xe4a24e, 0xffd686, 0x985434, 0xff673a], // Churro, courier capybara
  [0xff91ba, 0xffd6c7, 0xd6468d, 0x964de4], // Bloop, axolotl
  [0x8995bc, 0xe9e1d3, 0x404365, 0x26c999], // Rubbish, raccoon
  [0x66ce61, 0xbce869, 0x288969, 0xff507c], // Prickly, cactus
  [0xaa7ae5, 0xffdaad, 0x503984, 0xf5ae31], // Vesper, owl
  [0x5ba9eb, 0xd1f3fc, 0x293968, 0x41e6fb], // Modem, pocket arcade
  [0xff8041, 0xffe6ae, 0x934032, 0xeee042], // Chilli, fox
  [0x71da85, 0xf2ee7e, 0x239783, 0x497cf8], // Croak, frog
  [0x379ce2, 0xe4f8ff, 0x2d5895, 0xe34968], // Sardine, little shark
  [0xf8d9b1, 0xfff7e0, 0xfe9b7c, 0x31cbb4], // Miso, noodle rabbit
]
function head(id, team) {
  const [fur, cream, shadow, trim] = skins[id]
  const h = new Batch(),
    b = (...v) => h.block(...v)
  // Chamfered silhouette and muzzle, with deliberate off-grid details.
  b(0, 0, 0, 12, 8, 8, fur)
  b(0, 0.35, 0, 10, 9.3, 9, fur)
  b(0, 0, 0, 10, 7, 10, fur)
  b(0, -3.5, 0, 9, 2, 7, cream)
  if (id === 1) {
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        b(s * 6.7, i * 2.7 - 2, 0, 2.4, 1.3, 2, shadow)
        b(s * 8, i * 3.35 - 2.65, 0, 1.15, 2.2, 1.7, 0xff5779)
        b(s * 8.6, i * 3.75 - 3.1, 0.15, 0.65, 1.2, 1, trim)
      }
    b(0, -1.7, 4.89, 8, 4, 1.1, cream)
    b(0, -1.64, 5.55, 3, 0.62, 0.48, black)
    b(0, -2.16, 5.56, 1.4, 0.74, 0.46, 0xf45a78)
  } else if (id === 3) {
    for (let i = 0; i < 5; i++) b(i * 2.1 - 4.2, 0.25, 4.88, 0.43, 6, 0.45, shadow)
    b(-3, 4.8, 1, 1.5, 2, 1.6, trim)
    b(-3, 6, 1, 3.8, 1.3, 1.5, trim)
    b(-3, 6.1, 1.9, 1, 1, 0.75, yellow)
    b(-3, 7, 1, 1.3, 1.2, 1.1, trim)
    b(3.75, 5.4, 0.1, 0.78, 2.4, 0.7, cream)
    b(0, -1.8, 5.1, 4, 1.7, 0.8, shadow)
    b(0.4, -1.9, 5.7, 1, 0.8, 0.55, white)
  } else if (id === 5) {
    b(0, 0.2, 4.9, 10.8, 7.3, 1.6, cream)
    b(0, 0.2, 5.8, 9.8, 6.3, 0.65, black)
    b(0, 6, 0, 0.7, 3.6, 0.7, dark)
    b(0, 8, 0, 2, 1.8, 1.8, orange)
    b(0, -1.35, 6.22, 2.5, 0.65, 0.5, cyan)
    for (const s of [-1, 1]) b(s * 6.4, 0, 0, 1.4, 4, 3.2, shadow)
  } else if (id === 7) {
    for (const s of [-1, 1]) {
      b(s * 3.38, 4, 2, 4.6, 4.8, 5, fur)
      b(s * 3.38, 4, 4.6, 3.5, 3.4, 1.3, white)
      b(s * 3.38, 4, 5.35, 1.65, 2.4, 0.55, black)
      b(s * 3.2, 4.55, 5.64, 0.52, 0.73, 0.3, white)
    }
    b(0, -1.7, 4.7, 10, 3.7, 1.2, cream)
    b(0, -0.8, 5.39, 7, 0.55, 0.3, black)
    b(-2, -1.35, 5.45, 1.7, 0.8, 0.5, 0xe76b76)
  } else if (id === 8) {
    b(0, 5.5, -1, 2.3, 2.6, 5, shadow)
    b(0, 7, -2.2, 1.8, 1.7, 3.6, shadow)
    b(0, -1.45, 4.9, 9, 4.2, 2, cream)
    b(0, -1.8, 6, 6.8, 1.9, 0.45, black)
    for (let i = 0; i < 4; i++) b(-2.6 + 1.65 * i, -1.45, 6.25, 0.85, 1.2, 0.4, white)
  } else {
    for (const s of [-1, 1]) {
      if (id === 9) {
        b(s * 3.3, 7.5, -1, 2.6, 7.1, 2.5, fur)
        b(s * 3.3, 8.2, 0.35, 1.25, 4.5, 0.42, shadow)
      } else {
        b(s * 4.4, 4.4, -1, 2.85, 3.1, 2.6, shadow)
        b(s * 4.4, 4.4, 0.42, 1.65, 1.7, 0.4, cream)
        if (id === 6 || id === 4) b(s * 4.75, 6.2, -1, 1.4, 1.7, 2.3, shadow)
      }
      if (id === 2) {
        b(s * 3.55, 0.65, 4.78, 4.87, 3.88, 1.0, shadow)
        b(s * 4.2, 1.72, 5.22, 2.5, 0.73, 0.5, black)
      }
      if (id === 4) b(s * 2.85, 0.45, 4.86, 5.1, 5, 1.2, cream)
      if (id === 6) b(s * 4.5, -1.9, 4.38, 2.6, 3.35, 0.86, cream)
    }
    if (id === 4) {
      b(0, -1.35, 5.75, 2.6, 1.86, 1.75, yellow)
      b(0, -2.6, 5.57, 1.35, 1, 1.4, orange)
    } else {
      b(0, -1.65, 5.7, id === 0 ? 7 : 5, 3.8, id === 0 ? 3.8 : 2.5, cream)
      const snout = id === 0 ? 7.68 : 7
      b(0, -0.42, snout, 3.3, 1.38, 0.83, black)
      b(0.8, -0.52, snout + 0.44, 0.74, 0.45, 0.16, 0x696080)
      b(0, -1.65, snout, 0.64, 1, 0.34, shadow)
      b(0, -2.22, snout, 4, 0.5, 0.5, shadow)
      b(-0.76, -2.94, snout + 0.04, 1.28, 1.15, 0.59, white)
      if (id === 0 || id === 9) b(0.71, -2.94, snout + 0.04, 1.28, 1.15, 0.59, white)
    }
  }
  for (const s of [-1, 1]) {
    if (id !== 7) {
      const x = s * (id === 0 ? 4.04 : 3.26),
        z = id === 5 ? 6.28 : id === 2 || id === 4 ? 5.7 : 5.25
      b(x, 0.81, z, id === 5 ? 1.38 : 1.55, 2.45, 0.65, id === 5 ? cyan : black)
      b(x - 0.22, 1.37, z + 0.38, 0.62, 0.69, 0.22, white)
      if (id !== 5) b(x + s * 0.43, -1.01, 5.2, 1.48, 0.65, 0.36, id === 4 ? trim : 0xf37c70)
    }
  }
  if (id === 0) {
    // A miniature lime on the helmet, plus a chunky mirrored visor.
    b(0, 3.35, 0, 12.72, 1.6, 8.1, dark)
    b(0, 3.63, 4.8, 11.1, 2.7, 1.6, black)
    for (const s of [-1, 1]) {
      b(s * 2.67, 3.63, 5.69, 4.17, 1.76, 0.55, 0x15769b)
      b(s * 2.78, 3.92, 6, 3.78, 0.76, 0.32, cyan)
      b(s * 2.78 - 1.13, 3.85, 6.2, 0.75, 1.28, 0.25, white)
    }
    b(-1.72, 5.53, -0.42, 3.2, 1.45, 2.8, 0x7bb624)
    b(-1.7, 6.42, -0.42, 2.45, 0.75, 1.86, 0xc0e44d)
    b(-0.72, 7.14, -0.28, 2.2, 0.73, 1.3, 0x458842)
  }
  if (id === 9) {
    b(0, 4.52, 2.95, 9, 1.5, 4, orange)
    b(0, 5.6, 3.3, 7, 1.2, 3, cream)
    b(1.7, 6.5, 3.3, 2, 1.1, 1.7, yellow)
    b(-2.13, 6.38, 3.3, 1.2, 1.2, 1.4, 0x5caf6d)
  }
  if (id === 2 || id === 4 || id === 6 || id === 8) b(0, 3.64, -0.42, 12.2, 1.3, 9.52, teams[team])
  return h.mesh()
}
export function blaster(kind, first = false, skin = 0) {
  const h = new Batch(),
    b = (...v) => h.block(...v),
    accent = flavors[kind]
  const l = new Batch(),
    length = [9, 7, 13, 7, 5, 10][kind]
  const grey = 0x5b6187,
    silver = 0x9ca9bd
  b(0, 0, 0, 5, 4, 10, dark)
  b(0, 0.35, -0.3, 5.5, 2.8, 8, accent)
  b(0, -1.9, -1.7, 2.6, 5, 3.9, black)
  b(0, -3.7, 2.65, 3, 5.4, 3.4, grey)
  b(0, -5.95, 2.65, 3.5, 1, 4, accent)
  b(0, 1.35, 1, 4.85, 1.65, 7, white)
  b(0, 1.1, -4.55, 5.25, 3, 2.3, grey)
  b(0, -0.72, -6, 4.5, 4.45, 3.45, dark)
  b(0, -0.6, -7.74, 4, 3.8, 1, accent)
  b(0, 0.1, -8.33, 2.9, 2.14, 0.36, black)
  l.block(0, 0.28, -8.57, 1.6, 0.78, 0.26, cyan)
  b(0, 0.51, 5.9, 4.2, 3.8, 4.2, grey)
  if (kind === 1 || kind === 5) {
    for (const k of [-1, 1]) {
      b(1.4 * k, 0.53, 5 + length / 2, 2.4, 2.65, length, black)
      b(1.4 * k, 0.53, 4 + length / 2, 2.65, 2.85, length - 2, accent)
      b(1.4 * k, 0.53, 4.9 + length, 2.85, 3.08, 0.88, silver)
      b(1.4 * k, 0.53, 5.48 + length, 1.83, 1.94, 0.45, black)
    }
  } else {
    const width = kind === 3 ? 5.8 : kind === 4 ? 4.5 : 2.66
    b(0, 0.55, 5 + length / 2, width, width, length, black)
    b(0, 0.55, 4 + length / 2, width + 0.51, width + 0.51, length - 2, accent)
    for (let i = 0; i < 3; i++) b(0, 0.55, 5.6 + i * 1.35, width + 0.86, width + 0.86, 0.57, grey)
    b(0, 0.55, 4.9 + length, width + 0.73, width + 0.73, 1.2, silver)
    b(0, 0.55, 5.63 + length, width - 0.22, width - 0.22, 0.45, black)
    l.block(0, 0.55, 5.9 + length, width * 0.45, width * 0.45, 0.09, accent)
  }
  b(0, 2.34, -1.18, 2.4, 0.53, 6.2, black)
  if (kind === 2) {
    b(0, 3.3, -1, 1.83, 2, 2, grey)
    b(0, 4.53, 0.1, 3.8, 3.9, 7, dark)
    b(0, 4.53, -3.5, 4.2, 4.2, 0.9, accent)
    b(0, 4.53, -4.04, 3.34, 3.34, 0.4, 0x15344a)
    l.block(-0.66, 5.12, -4.31, 1.1, 0.82, 0.22, cyan)
  } else {
    for (const s of [-1, 1]) {
      b(s * 1.2, 3.1, -3, 0.68, 1.67, 1, dark)
      l.block(s * 1.2, 3.71, -3.57, 0.54, 0.42, 0.3, yellow)
    }
    b(0, 2.42, 5.73, 0.63, 1.4, 0.72, dark)
    l.block(0, 3.03, 5.35, 0.43, 0.48, 0.23, orange)
  }
  // Side-mounted fizzy can, visible at the back from the first-person view.
  const canX = first ? 3.9 : -3.8
  b(canX, 0.2, -0.48, 2.85, 5.5, 3.32, accent)
  b(canX, -0.12, -0.48, 3.23, 2.39, 3.48, white)
  b(canX, 2.91, -0.48, 3.2, 0.6, 3.73, silver)
  b(canX, -2.44, -0.48, 3.1, 0.6, 3.6, dark)
  b(canX, 3.29, -0.48, 1.5, 0.28, 1.23, dark)
  b(canX, 3.5, -0.4, 0.9, 0.28, 0.8, silver)
  for (const s of [-1, 1]) {
    b(s * 2.81, 0.23, 0.55, 0.27, 1.42, 3.5, black)
    for (let i = 0; i < 3; i++)
      l.block(s * 2.99, 0.23, i * 1.2 - 0.66, 0.25, 0.7, 0.62, i === 2 ? yellow : cyan)
  }
  if (first) {
    const fur = skins[skin][0]
    b(0, -4, -1.65, 4, 3.55, 4.6, fur)
    b(0, -6.47, -2.1, 4.3, 2.1, 5.84, dark)
    b(0, -7.56, -3.8, 4.62, 1.8, 5.35, accent)
    b(2.6, -2.42, 6.1, 4.3, 3.72, 5.14, dark)
    b(2.6, -0.6, 6.17, 4.1, 1.55, 4.8, fur)
    for (let i = 0; i < 3; i++) b(3.43, -0.1, 4.63 + i * 1.59, 2.2, 2, 1.2, fur)
    b(3.65, -4.45, 4.68, 4.36, 2, 4.83, accent)
    b(5.1, -6.33, 2.99, 5.2, 3.18, 5.24, dark)
    b(6.76, -8.26, 1.96, 5.4, 3.44, 6.07, accent)
  }
  const group = new R.Group()
  group.add(h.mesh(), l.mesh(glow))
  group.userData.tip = 5.96 + length
  return group
}
export function character(id = 0, team = 0, gun = 0) {
  const root = new R.Group(),
    body = positioned(root),
    torso = new Batch(),
    [fur, cream, shadow, trim] = skins[id]
  const dye = teams[team],
    mid = inks[team],
    jacket = id === 0 ? orange : trim
  const headMesh = attach(body, head(id, team), 0, 18.55, 0)
  const legs = []
  for (const s of [-1, 1]) {
    const limb = new Batch()
    limb.block(0, -2.01, 0, 3.82, 4.1, 4.4, shaded(shadow, 0.7))
    limb.block(0, -4.12, 0.84, 4.36, 3.48, 5.82, dark)
    limb.block(0, -5.9, 0.78, 4.62, 1.08, 6.2, white)
    limb.block(0, -3.86, 3.21, 4.43, 1.23, 1.26, dye)
    legs.push(attach(root, limb.mesh(), s * 2.61, 6.43, 0))
    torso.block(s * 5.73, 11.95, 0.7, 3.55, 4.68, 5.41, jacket)
    torso.block(s * 5.73, 11.82, 3.43, 3.73, 3.98, 2.03, mid)
    torso.block(s * 5.73, 12.37, 4.48, 3.73, 1.16, 0.5, dye)
    torso.block(s * 5.52, 10.89, 5.78, 3.51, 3.7, 3.33, fur)
    torso.block(s * 5.48, 10.42, 7.4, 3.8, 3.05, 1.23, dark)
  }
  torso.block(0, 10.27, 0, 9.3, 8, 6.7, jacket)
  torso.block(0, 7.89, 0, 9.95, 1.68, 7.52, dark)
  torso.block(0, 7.89, 3.85, 2.94, 1.27, 0.64, yellow)
  torso.block(0, 10.95, 3.43, 6.5, 4.39, 0.75, dark)
  torso.block(0, 11.5, 3.91, 5, 2.69, 0.55, dye)
  torso.block(0, 11.5, 4.25, 0.87, 2.72, 0.46, white)
  torso.block(0, 13.95, 0, 10.6, 2.22, 8.6, dye)
  torso.block(-2.84, 12.91, -4.75, 2.41, 4.47, 1.07, dye)
  torso.block(0, 10.9, -4, 7.17, 6.59, 3.53, dark)
  torso.block(0, 11.15, -5.83, 6.58, 4.86, 0.97, dye)
  for (const v of [-1, 1]) torso.block(v * 1.5, 11.41, -6.42, 0.84, 2.2, 0.53, black)
  if (id === 2 || id === 6) {
    for (let i = 0; i < 5; i++)
      torso.block(3 + i, 7 + i, -5 - i, 3.93, 3.52, 3.64, i % 2 === 0 ? shadow : cream)
  }
  body.add(torso.mesh())
  const mount = positioned(body, -2.74, 11.17, 7.86)
  let arm
  const equip = k => {
    if (arm) dispose(arm)
    arm = blaster(k)
    arm.scale.setScalar(0.61)
    mount.add(arm)
    root.userData.gun = k
  }
  equip(gun)
  root.scale.setScalar(0.073)
  root.userData = { id, team, gun, head: headMesh, body, legs, mount, equip }
  return root
}
