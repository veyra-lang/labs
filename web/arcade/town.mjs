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
  pixelTexture,
  generator,
  disc,
} from './blocks.mjs'
import { createArenaMesh } from '#arcade-mesh'
// After dark the same streets have a moon, a cold mist and no sun.
const midnight = {
  zenith: 0x060a24,
  horizon: 0x4a3f86,
  mid: 0x141c52,
  fog: 0x1b1f4c,
  cloud: 0x39417f,
  sun: 0xeaf3ff,
  lower: 0x141232,
  skyline: 0x14142f,
}
const airOf = (id, dusk) => (dusk ? { ...weather[id], ...midnight } : weather[id])
export const weather = [
  {
    zenith: 0x4654b2,
    horizon: 0xffae68,
    mid: 0xa27ed0,
    fog: 0xe9a18b,
    ground: 0x64617a,
    cloud: 0xffdf96,
    sun: 0xffeb9b,
    lower: 0x874978,
    skyline: 0x694465,
  },
  {
    zenith: 0x0472b9,
    horizon: 0xffebac,
    mid: 0x3bcadb,
    fog: 0x83ede7,
    ground: 0xe5b568,
    cloud: 0xfff9e3,
    sun: 0xfff899,
    lower: 0xb76f68,
    skyline: 0x4788a7,
  },
  {
    zenith: 0x131441,
    horizon: 0xd25996,
    mid: 0x342b82,
    fog: 0x624991,
    ground: 0x534273,
    cloud: 0x7867bc,
    sun: 0x7ff3f8,
    lower: 0x7c336e,
    skyline: 0x332a62,
  },
  {
    zenith: 0x344ab4,
    horizon: 0xffb875,
    mid: 0xf2759b,
    fog: 0xf9aa8a,
    ground: 0xe08560,
    cloud: 0xffcd95,
    sun: 0xffefb5,
    lower: 0x874759,
    skyline: 0x9d526b,
  },
  {
    zenith: 0x3d56aa,
    horizon: 0xffbb7d,
    mid: 0xc38bbc,
    fog: 0xe5907c,
    ground: 0x6a677f,
    cloud: 0xffcf96,
    sun: 0xffe399,
    lower: 0x775275,
    skyline: 0x684568,
  },
  {
    zenith: 0x191454,
    horizon: 0xfb93c4,
    mid: 0x7143c7,
    fog: 0x9b69b0,
    ground: 0x514b6f,
    cloud: 0xe1b4ff,
    sun: 0xffdb9c,
    lower: 0x633362,
    skyline: 0x3d3567,
  },
]
const palette = [
  [0x80768a, 0x867773, 0x828297, 0x91637a], // pavement
  [0xbf5b46, 0xca7851, 0x964852, 0xdb8959], // brick
  [0x4288a8, 0xda643d, 0x8e9da9, 0xf5a534], // ribbed metal
  [0xe8a04a, 0xb97844, 0xd78e58, 0xffdc78],
  [0x2388ac, 0xd4444e, 0x35b694, 0xfcac28],
  [0x767995, 0x666785, 0x92859a, 0x9357a3],
  [0xf74e64, 0x1ac3bd, 0x834bc9, 0xfb7343],
  [0xffe6aa, 0xffdfaf, 0xe78375, 0x61d4ba],
  [0xf97359, 0x29b9b5, 0xedc063, 0xeb656c],
  [0xcf894a, 0xd7a56f, 0xdd8a65, 0xaf7251],
  [0x857894, 0x63617e, 0x896e9c, 0x705272],
  [0x485183, 0x66387d, 0x485388, 0x6d427c],
  [0xff4598, 0x20f6ee, 0xff963c, 0xc794ff],
  [0xc25752, 0xef8753, 0xf38039, 0xb13968],
  [0xe99d48, 0xe9b961, 0xf19253, 0xa26b45],
  [0xf8a8d1, 0x77edb7, 0xfdf4c9, 0xb196ff],
]
function paint(kind) {
  const canvas = document.createElement('canvas'),
    g = canvas.getContext('2d')
  canvas.width = canvas.height = 64
  const rand = generator(88321 + kind * 43)
  function tone(level) {
    return 'rgb(' + level + ',' + level + ',' + level + ')'
  }
  function block(x, y, w, h, t) {
    g.fillStyle = tone(t)
    g.fillRect(x, y, w, h)
  }
  block(0, 0, 64, 64, 241)
  if (kind === 1 || kind === 13) {
    const h = kind === 1 ? 8 : 16
    for (let y = 0; y < 64; y += h)
      for (let x = -((y / h) % 2) * 8; x < 64; x += h * 2) {
        block(x, y, h * 2, h, 173)
        block(x + 1, y + 1, h * 2 - 1, h - 1, 211 + Math.floor(rand() * 37))
        block(x + 1, y + 1, h * 2 - 1, 1, 253)
        for (let j = 0; j < 3; j++)
          block(
            x + 2 + Math.floor(rand() * 10),
            y + 3 + Math.floor(rand() * (h - 4)),
            2,
            1,
            202 + Math.floor(rand() * 26),
          )
      }
  } else if (kind === 2 || kind === 4) {
    for (let i = 0; i < 64; i += 8) {
      block(i, 0, 8, 64, 234)
      block(i, 0, 2, 64, 177)
      block(i + 2, 0, 1, 64, 151)
      block(i + 6, 0, 1, 64, 255)
      block(i + 2, 29, 6, 1, 192)
      block(i + 2, 30, 6, 1, 250)
      block(i + 4, 27, 1, 1, 132)
      block(i + 4, 33, 1, 1, 132)
    }
  } else if (kind === 5 || kind === 11 || kind === 0) {
    const step = kind === 5 ? 16 : kind === 11 ? 8 : 32
    for (let y = 0; y < 64; y += step)
      for (let x = 0; x < 64; x += step) {
        block(x, y, step, step, 175)
        block(x + 1, y + 1, step - 1, step - 1, 216 + Math.floor(rand() * 29))
        block(x + 1, y + 1, step - 2, 1, 253)
        if (kind === 5) for (let k = 0; k < 4; k++) block(x + 4, y + k * 3 + 3, 8, 1, 161)
      }
  } else if (kind === 14) {
    for (let i = 0; i < 64; i += 8)
      for (let j = 0; j < 64; j += 8) {
        block(i, j, 7, 7, 186)
        block(i + 1, j + 1, 6, 6, 217)
        block(i, j + 7, 8, 1, 255)
      }
  } else if (kind === 6) {
    for (let i = 0; i < 64; i += 16) block(i, 0, 8, 64, 155)
  } else if (kind === 3 || kind === 9) {
    for (let y = 0; y < 64; y += 8) {
      block(0, y, 64, 8, 204 + Math.floor(rand() * 42))
      block(0, y, 64, 1, 145)
      block(0, y + 1, 64, 1, 255)
      block(Math.floor(rand() * 64), y + 2, 1, 5, 170)
      block(3, y + 3, 1, 1, 120)
      block(60, y + 3, 1, 1, 120)
      for (let j = 0; j < 5; j++)
        block(
          Math.floor(rand() * 55),
          y + 3 + Math.floor(rand() * 5),
          2 + Math.floor(rand() * 8),
          1,
          201,
        )
    }
  }
  for (let k = 0; k < 170; k++) {
    const x = Math.floor(rand() * 64),
      y = Math.floor(rand() * 64)
    g.fillStyle = rand() < 0.5 ? 'rgba(0,0,0,.065)' : 'rgba(255,255,255,.15)'
    g.fillRect(x, y, 1 + Math.floor(rand() * 3), 1 + Math.floor(rand() * 2))
  }
  const texture = pixelTexture(canvas, true)
  return new R.Diffuse({ vertexColors: true, map: texture })
}
const sunVector = new R.Vec3(-0.42, 0.62, 0.8).normalize()
function sky(scene, id, dusk) {
  const info = airOf(id, dusk),
    rand = generator(id * 449 + 182)
  const c = document.createElement('canvas'),
    g = c.getContext('2d')
  c.width = 1536
  c.height = 768
  const hex = color => '#' + color.toString(16).padStart(6, '0')
  const grad = g.createLinearGradient(0, 0, 0, 440)
  for (const [stop, color] of [
    [0, info.zenith],
    [0.4, info.zenith],
    [0.69, info.mid],
    [0.88, info.horizon],
    [1, info.lower],
  ])
    grad.addColorStop(stop, hex(color))
  g.fillStyle = grad
  g.fillRect(0, 0, c.width, c.height)
  if (id === 2 || id === 5 || dusk)
    for (let n = 0; n < 680; n++) {
      const x = Math.floor(rand() * c.width),
        y = Math.floor(rand() * 353)
      g.fillStyle = n % 4 === 0 ? '#ffcd85' : '#b0d7ff'
      g.fillRect(x, y, n % 5 ? 1 : 2, 1)
      if (n % 7 === 0) g.fillRect(x, y - 1, 1, 3)
    }
  for (let n = 0; n < 120; n++) {
    let x = Math.floor(rand() * c.width),
      y = Math.floor(180 + rand() * 204)
    const size = Math.floor(7 + rand() * 21)
    for (let q = 0; q < 7; q++) {
      let h = Math.floor(2 + rand() * size * 0.6),
        w = Math.floor(9 + rand() * size * 2)
      g.fillStyle = hex(info.cloud) + (id === 2 || dusk ? '39' : n % 3 === 0 ? 'ba' : '67')
      g.fillRect(x + q * 7, y - h, w, h)
      g.fillStyle = hex(info.cloud) + (dusk ? '59' : 'd5')
      g.fillRect(x + q * 8, y, Math.floor(w * 1.2), 2)
    }
  }
  const tex = pixelTexture(c)
  tex.wrapS = 'repeat'
  const group = positioned(scene)
  const skyMesh = new R.Mesh(
    R.sphere(290, 48, 30),
    new R.Flat({ map: tex, side: 'back', fog: false, depthWrite: false }),
  )
  skyMesh.renderOrder = -111
  group.add(skyMesh)
  const sun = new Batch()
  for (let n = -13; n <= 13; n++) {
    const w = 2 * Math.floor(Math.sqrt(184 - n * n))
    if (!dusk && n < -3 && n % 4 === 0) continue
    sun.block(0, n * 1.7, 0, w * 1.7, 1.72, 0.1, info.sun)
  }
  const disk = sun.mesh(new R.Flat({ vertexColors: true, fog: false, depthWrite: false }))
  disk.position.copy(sunVector).multiplyScalar(180)
  disk.lookAt(0, 0, 0)
  disk.renderOrder = -110
  group.add(disk)
  if (dusk) {
    const seas = new Batch()
    for (const [x, y, w, h] of [
      [-7, 6, 10, 7],
      [6, 9, 6, 4],
      [3, -5, 12, 8],
      [-11, -8, 5, 5],
      [12, 1, 4, 5],
    ])
      seas.block(x, y, 0.4, w, h, 0.1, 0xb9c9ee)
    disk.add(seas.mesh(disk.material))
  }
  return group
}
export function lighting(scene, id, shadows = true, dusk = false) {
  const info = airOf(id, dusk)
  scene.background = new R.RGB(info.horizon)
  scene.fog = new R.Fog(info.fog, id >= 4 ? 30 : 15, id === 2 || dusk ? 65 : id >= 4 ? 135 : 88)
  const sk = sky(scene, id, dusk)
  const sun = dusk
    ? new R.Sun(0x8fb2ff, 1.25)
    : new R.Sun(id === 2 ? 0xa9d9ff : 0xfff1cc, id === 2 ? 1.4 : 2.2)
  sun.position.copy(sunVector).multiplyScalar(87)
  if (id >= 4) {
    sun.position.z -= 20
    sun.target.position.z = -20
  }
  sun.castShadow = shadows
  const span = id >= 4 ? 68 : 40
  Object.assign(sun.shadow.camera, {
    left: -span,
    right: span,
    top: span,
    bottom: -span,
    near: 1,
    far: 180,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1536, 1536)
  sun.shadow.bias = -0.00015
  sun.shadow.normalBias = 0.027
  const fill = dusk
    ? new R.Hemisphere(0x7f8cf0, 0x54428c, 0.9)
    : new R.Hemisphere(
        id === 2 ? 0xb5b3ff : 0xe5f1ff,
        id === 2 ? 0xf776ae : 0xffb6b0,
        id === 2 ? 2.36 : 2.25,
      )
  scene.add(sun, sun.target, fill)
  return { sky: sk, sun, fill }
}
function display(
  group,
  text,
  x,
  y,
  z,
  w,
  h,
  angle,
  color = '#ffda47',
  fontSize = 14,
  bg = '#222041',
) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d')
  c.width = 144
  c.height = 32
  g.fillStyle = '#191932'
  g.fillRect(0, 0, 144, 32)
  g.fillStyle = color
  g.fillRect(1, 1, 142, 30)
  g.fillStyle = bg
  g.fillRect(2, 2, 140, 28)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = color
  g.font = fontSize + 'px Pixel,monospace'
  g.fillText(text, 72, 17, 135)
  for (let n of [4, 138]) for (let s of [4, 26]) g.fillRect(n, s, 2, 2)
  const face = new R.Mesh(R.plane(w, h), new R.Flat({ map: pixelTexture(c), side: 'both' }))
  face.rotation.y = angle
  return attach(group, face, x, y, z)
}
function soda(h, x, y, z, size, tint) {
  const shade = tint % 2 ? orange : cyan
  const block = (cx, cy, w, b, d, c) =>
    h.block(x + cx * size, y + cy * size, z, w * size, b * size, d * size, c)
  block(0, 1.35, 1.75, 2.4, 1.44, shade)
  block(0, 1.35, 1.38, 2.4, 1.75, shade)
  block(0, 1.06, 1.8, 0.54, 1.49, white)
  block(0, 1.06, 1.45, 0.54, 1.8, white)
  block(0, 2.64, 1.45, 0.19, 1.45, 0xa3aec7)
  block(0, 0.1, 1.5, 0.19, 1.5, dark)
  block(0.19, 2.78, 0.53, 0.15, 0.37, white)
  block(-0.62, 1.85, 0.13, 0.86, 1.75, white)
}
function plant(h, x, y, z, r, desert) {
  const b = (a, d, c, w, t, u, color) =>
    h.block(x + a * r, y + d * r, z + c * r, w * r, t * r, u * r, color)
  if (desert) {
    b(0, 1.95, 0, 0.77, 3.9, 0.78, 0x519445)
    for (const s of [-1, 1]) {
      b(s * 0.62, 1.84 + s * 0.42, 0, 1.4, 0.62, 0.66, 0x7bb945)
      b(s * 1.02, 2.45 + s * 0.42, 0, 0.65, 1.55, 0.65, 0x75b54d)
    }
    b(0, 4, 0.0, 0.62, 0.41, 0.62, 0xff638e)
    b(0.21, 4.23, 0, 0.4, 0.32, 0.4, yellow)
    return
  }
  for (let i = 0; i < 9; i++)
    b(i * 0.052, 0.3 + i * 0.55, 0, 0.55, 0.65, 0.56, i % 2 ? 0x93492e : 0xc98549)
  for (let j = 0; j < 7; j++) {
    const angle = (Math.PI * 2 * j) / 7
    for (let k = 0; k < 5; k++)
      b(
        0.45 + Math.sin(angle) * (0.35 + k * 0.52),
        5.24 + Math.sin((k / 5) * 3.1) * 0.71 - k * 0.22,
        Math.cos(angle) * (0.35 + k * 0.52),
        k < 3 ? 1.11 : 0.74,
        0.38,
        k < 3 ? 1.01 : 0.69,
        [0x238456, 0x65b449, 0x36a865][j % 3],
      )
  }
  b(0.42, 4.74, 0.34, 0.62, 0.7, 0.5, 0xbe6633)
  b(0.1, 4.56, -0.1, 0.5, 0.5, 0.5, 0x773f3e)
}
function props(vm, group, h, hot) {
  const { a, s } = vm,
    p = a.art
  for (let i = 0; i < s.decorCount; i++) {
    const x = p.x[i],
      y = p.y[i],
      z = p.z[i],
      kind = p.kind[i],
      r = p.scale[i],
      t = p.tint[i],
      yaw = p.yaw[i]
    const b = (xx, yy, zz, w, height, d, color, batch = h) =>
      batch.block(x + xx * r, y + yy * r, z + zz * r, w * r, height * r, d * r, color)
    if (kind === 0) {
      const label = ['FIZZ CO.', 'DEPOT 96', 'POP!', 'NOODLES', 'HOT!', 'WAFFLE'][t]
      display(group, label, x, y, z, 5.6 * r, 1.3 * r, yaw, t % 2 ? '#ffb65f' : '#65ffdc')
    } else if (kind === 1) {
      b(0, 0.4, 0, 0.14, 0.8, 0.14, dark)
      b(0, 0, 0, 1.8, 0.18, 0.47, dark)
      b(0, -0.12, 0, 1.67, 0.09, 0.38, 0xffec94, hot)
    } else if (kind === 2) soda(h, x, y, z, r, t)
    else if (kind === 3 || kind === 7) plant(h, x, y, z, r, kind === 7)
    else if (kind === 4) {
      b(0, 1.36, 0, 1.74, 2.72, 1.18, dark)
      b(0, 1.65, 0, 1.77, 1.45, 1.21, 0x342853)
      b(0, 2.5, 0, 1.81, 0.31, 1.24, teams[t], hot)
      for (let j = 0; j < 3; j++)
        for (let v = 0; v < 4; v++)
          b(-0.55 + v * 0.35, 1 + j * 0.45, 0, 0.23, 0.32, 1.28, flavors[(j + v) % 6], hot)
    } else if (kind === 5) {
      b(0, 0.46, 0, 2.25, 0.84, 2.3, dark)
      b(0, 0.98, 0, 3.35, 0.82, 3.34, orange)
      b(0, 1.51, 0, 3.74, 0.43, 3.69, white)
      b(0, 1.86, 0, 3.23, 0.52, 3.32, yellow)
      for (let k = 0; k < 2; k++) {
        b(0.31 + k * 0.66, 3.25, 0.6, 0.19, 3.4, 0.16, 0xff8f53)
        b(-0.95 + k * 1.76, 2.14, -0.38, 0.69, 0.32, 1.22, 0x68af4c)
      }
      b(-0.44, 2.15, 0.42, 1.54, 0.21, 1.26, white)
      b(-0.41, 2.35, 0.42, 0.66, 0.28, 0.7, orange)
    } else if (kind === 6) {
      b(0, 1.25, 0, 0.16, 2.5, 0.16, 0x793f5b)
      for (let k = 0; k < 5; k++)
        b(
          0,
          2.24 + 0.19 * k,
          0,
          4.8 - 0.9 * k,
          0.23,
          4.8 - 0.9 * k,
          k % 2 ? white : t ? 0x22b3a5 : orange,
        )
    } else if (kind === 8) {
      for (let j = 0; j < 28; j++) {
        const a = (Math.PI * 2 * j) / 28,
          xx = 1.54 * Math.cos(a),
          yy = 1.54 * Math.sin(a)
        b(
          xx * Math.cos(yaw),
          yy,
          xx * Math.sin(yaw),
          0.88,
          0.94,
          0.87,
          j % 5 === 1 ? yellow : t ? 0x5be7be : 0xff86ba,
        )
      }
    } else if (kind === 9) {
      for (let j = 0; j < 3; j++) {
        b(1.05 * j, 1.82, 0, 0.79, 3.7, 0.79, 0x738399)
        b(1.05 * j, 3.56, 0, 0.91, 0.28, 0.91, 0x383454)
        b(1.05 * j, 1.93, 0, 0.88, 0.33, 0.88, yellow)
      }
    } else if (kind === 11) {
      for (let k = -6; k <= 6; k++) {
        const hh = y + Math.abs(k) * 0.14
        h.block(x + k * r, hh, z, 1.08 * r, 0.052, 0.04, dark)
        hot.block(x + k * r, hh - 0.26, z, 0.48, 0.51, 0.28, flavors[(k + 6) % 6])
      }
    }
  }
}
function horizon(id, h, hot, group, dusk) {
  const r = generator(41533 + id),
    theme = airOf(id, dusk)
  for (let j = 0; j < 69; j++) {
    const dir = j * 2.39996,
      dist = 39 + r() * 29,
      x = Math.sin(dir) * dist,
      z = Math.cos(dir) * dist
    const high = 4 + r() * 17
    const width = 5 + r() * 9
    if (id === 1) {
      if (j % 2) continue
      const yy = high * 0.42
      h.block(x, -5 + yy * 0.5, z, width, yy + 7, width * 0.8, 0x239898)
      h.block(x, yy - 1.6, z, width * 0.81, 0.38, width * 0.71, 0x6abe67)
      plant(h, x, yy - 1.43, z, 0.8, false)
    } else if (id === 3) {
      h.block(x, -3 + high * 0.5, z, width, high + 6, width, 0xaf4b55)
      h.block(x, high - 0.7, z, width * 1.12, 1.8, width * 1.08, 0xff9a73)
      h.block(x, high + 0.33, z, width * 1.07, 0.42, width, 0xffdd9d)
      if (j % 3 === 0) plant(h, x, high + 0.54, z, 1.1, true)
    } else {
      const ww = width * 0.69
      const ht = high * (id === 2 ? 1.5 : 0.66)
      h.block(x, ht * 0.5 - 2, z, ww, ht + 5, ww, shaded(theme.skyline, 0.87 + r() * 0.33))
      h.block(x, ht + 1, z, ww + 1, 0.7, ww + 1, 0x483454)
      h.block(x, ht + 2, z, ww * 0.6, 2.5, ww * 0.6, theme.skyline)
      if (j % 3 === 0) {
        h.block(x, ht + 4, z, 0.15, 6, 0.15, black)
        hot.block(x, ht + 7, z, 0.35, 0.45, 0.35, orange)
      }
      if (id === 2 || dusk) {
        for (let row = 0; row < Math.min(11, ht / 2); row++)
          for (let col = -1; col <= 1; col++) {
            if (r() > (dusk ? 0.22 : 0.46)) continue
            hot.block(
              x + col * 1.4,
              ht - 0.9 - row * 1.85,
              z,
              1,
              0.65,
              ww + 0.1,
              dusk ? 0xffc271 : j % 2 ? 0x59d0fc : 0xf9a166,
            )
            hot.block(
              x,
              ht - 0.9 - row * 1.85,
              z + col * 1.4,
              ww + 0.1,
              0.65,
              0.87,
              dusk ? 0xe79a5a : j % 2 ? 0xd263ff : 0xff7984,
            )
          }
      }
    }
  }
  if (id === 1) h.block(0, -1.34, 0, 160, 0.43, 160, 0x269dd0)
  if (id === 0) {
    for (let dir of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const x = dir * (12 + 5 * j),
          z = dir * 29
        for (let n = 0; n < 10; n++)
          h.block(
            x,
            1 + n * 2.16,
            z,
            3.2 - 0.15 * n,
            2.16,
            3.2 - 0.15 * n,
            n % 2 ? 0x9e3952 : 0xffc798,
          )
        h.block(x, 21.14, z, 2.3, 0.77, 2.3, dark)
      }
  }
}
export async function town(vm, arena, dusk = false) {
  const root = new R.Group(),
    { a, s } = vm,
    id = s.area
  if (id >= 4) {
    root.add(await createArenaMesh(arena[id] ?? arena))
    return root
  }
  const w = airOf(id, dusk),
    h = new Batch(),
    hot = new Batch(),
    surfaces = new Map()
  const mat = k => {
    if (!surfaces.has(k)) surfaces.set(k, new Batch())
    return surfaces.get(k)
  }
  mat(id === 1 ? 9 : id === 3 ? 13 : 0).block(0, -0.26, 0, s.nx, 0.52, s.nz, w.ground, 4)
  const m = a.solid
  for (let i = 0; i < s.boxCount; i++) {
    const kind = m.surface[i],
      t = m.tint[i],
      sx = m.w[i],
      sy = m.h[i],
      sz = m.d[i]
    const x = m.x[i] + sx * 0.5,
      y = m.y[i] + sy * 0.5,
      z = m.z[i] + sz * 0.5
    const col = palette[kind][t % 4]
    const edge = shaded(col, 0.5)
    const roof = m.y[i] + sy
    const b = kind === 12 ? hot : mat(kind)
    b.block(x, y, z, sx, sy, sz, col, kind === 11 ? 3 : 4, 0.71)
    if (kind === 3 || kind === 4) {
      const metal = kind === 4 ? edge : 0x874635
      for (const side of [-1, 1]) {
        for (const third of [-1, 1])
          h.block(
            x + side * (sx / 2 - 0.055),
            y,
            z + third * (sz / 2 - 0.055),
            0.21,
            sy + 0.06,
            0.21,
            metal,
          )
        h.block(x, y + side * (sy / 2 - 0.072), z, sx + 0.05, 0.15, sz + 0.05, metal)
      }
      if (kind === 3) {
        for (let q = 0; q < 10; q++)
          h.block(
            x - 0.83 + q * 0.18,
            y - 0.4 * sy + q * 0.085 * sy,
            z,
            0.22,
            sy * 0.17,
            sz + 0.066,
            0xbf773d,
          )
        h.block(x, y, z, 0.48, 0.41, sz + 0.09, white)
        h.block(x, y, z, 0.28, 0.15, sz + 0.12, orange)
      } else {
        for (let j = 0; j < 4; j++)
          h.block(x + sx * 0.3 - 0.25 * j, y, z, 0.16, 1.45, sz + 0.09, white)
        h.block(x, roof - 0.42, z, sx + 0.093, 0.14, sz + 0.1, col)
      }
    } else if (sy > 1.3) {
      h.block(x, roof - 0.1, z, sx + 0.09, 0.22, sz + 0.09, edge)
      h.block(x, m.y[i] + 0.16, z, sx + 0.07, 0.32, sz + 0.07, edge)
      if (kind === 1 || kind === 11 || kind === 7) {
        h.block(
          x,
          m.y[i] + sy * 0.58,
          z,
          sx + 0.073,
          0.25,
          sz + 0.073,
          kind === 11 ? 0xc478fa : kind === 1 ? 0xfba842 : 0x53bfb6,
        )
        if (sx >= 4 && sx <= 20 && sy >= 2.6) {
          for (let j = 0; j < Math.floor(sx / 2); j++) {
            const xx = x - sx * 0.5 + 1 + j * 2
            h.block(xx, roof - 1.12, z, 1.45, 1.17, sz + 0.07, dark)
            // At night some rooms still have a lamp on.
            const room = dusk && (i * 7 + j * 5) % 11 < 4
            const panes = kind === 11 || room ? hot : h
            panes.block(
              xx,
              roof - 1.07,
              z,
              1.2,
              0.86,
              sz + 0.1,
              kind === 11 ? (t ? 0xff7faf : cyan) : room ? 0xffc46e : dusk ? 0x24406e : 0x60b5c3,
            )
            h.block(xx, roof - 1.07, z, 0.12, 0.87, sz + 0.13, edge)
          }
        }
      }
    } else if (kind === 5)
      h.block(x, roof - 0.092, z, sx + 0.025, 0.112, sz + 0.025, i % 2 ? 0xdd932f : 0x34304c)
  }
  if ((id === 0 || id === 2) && !vm.e.bottler()) {
    for (const side of [-1, 1]) {
      for (let j = 0; j < 16; j++)
        h.block(side * 20, 0.011, -22 + j * 2.9, 0.13, 0.022, 1.42, id === 2 ? 0x35bbd4 : 0xffb94d)
      for (let j = 0; j < 16; j++)
        h.block(-23 + j * 3, 0.014, side * 20, 1.33, 0.025, 0.13, id === 2 ? 0xe659ab : 0xffbd63)
      for (const j of [-2, -1, 0, 1, 2])
        h.block(side * 22 + 0.3, 0.018, j * 1.4, 4.5, 0.035, 0.15, teams[side > 0 ? 1 : 0])
      display(
        root,
        side === 1 ? 'MANGO' : 'MINT',
        side * 26.9,
        2,
        0,
        5.3,
        1.27,
        (-side * Math.PI) / 2,
        side > 0 ? '#ff8864' : '#63ecff',
      )
    }
  }
  for (const side of [-1, 1]) {
    if (vm.e.bottler() && side < 0) continue
    const cash = vm.s.orderId && Math.sign(a.booth.z[5]) === side
    const tag = vm.s.orderId
      ? cash
        ? 'CASH OUT'
        : 'COUNTER RUN'
      : vm.e.bottler()
        ? 'LAST CALL'
        : ['FIZZ RIOT', 'LIME BAY', 'HOT POP', 'WAFFLE'][id]
    display(
      root,
      tag,
      cash ? a.booth.x[5] : 0,
      cash ? 7.34 : id === 1 ? 3.5 : 5.52,
      side * (vm.e.bottler() ? 14.87 : 22.87),
      10,
      2.53,
      side > 0 ? Math.PI : 0,
      id === 2 ? '#ff8fa9' : '#ffe66e',
      14,
    )
    for (const j of [-1, 1])
      h.block(
        4 * j + (cash ? a.booth.x[5] : 0),
        cash ? 3.5 : 2.64,
        side * (vm.e.bottler() ? 15.12 : 23.12),
        0.22,
        cash ? 7.6 : 5.7,
        0.32,
        dark,
      )
  }
  props(vm, root, h, hot)
  horizon(id, h, hot, root, dusk)
  root.add(h.mesh(), hot.mesh(glow))
  for (const [k, geo] of surfaces) root.add(geo.mesh(paint(k)))
  return root
}
