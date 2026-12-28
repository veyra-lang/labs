// Miniature scenery from shared primitives. Static parts of an object become
// a single vertex-coloured mesh, so an orchard is not one draw per leaf.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const tau = Math.PI * 2
export function dice(seed) {
  let x = seed | 0
  return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function geometrySet() {
  const raw = {
    box: new T.BoxGeometry(),
    bevel: new RoundedBoxGeometry(1, 1, 1, 1, 0.1),
    rock: new T.DodecahedronGeometry(0.5, 0),
    crown: new T.IcosahedronGeometry(0.5, 1),
    cylinder: new T.CylinderGeometry(0.5, 0.5, 1, 10),
    cone: new T.ConeGeometry(0.5, 1, 8),
    spike: new T.ConeGeometry(0.5, 1, 4),
    ring: new T.TorusGeometry(0.44, 0.055, 7, 28),
    thin: new T.TorusGeometry(0.48, 0.015, 4, 36),
    kite: new T.OctahedronGeometry(0.5),
    pillar: new T.CylinderGeometry(0.48, 0.54, 1, 8),
  }
  const geo = {}
  for (const [name, g] of Object.entries(raw)) {
    geo[name] = g.index ? g.toNonIndexed() : g
    if (geo[name] !== g) g.dispose()
  }
  const v = new T.Vector3(),
    mat = new T.Matrix4(),
    rot = new T.Quaternion(),
    euler = new T.Euler(),
    tint = new T.Color(),
    size = new T.Vector3()
  function batch() {
    const coords = [],
      colors = []
    function add(shape, x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) {
      const attr = geo[shape].attributes.position
      tint.set(color)
      mat.compose(v.set(x, y, z), rot.setFromEuler(euler.set(rx, ry, rz)), size.set(w, h, d))
      for (let j = 0; j < attr.count; j++) {
        v.fromBufferAttribute(attr, j).applyMatrix4(mat)
        coords.push(v.x, v.y, v.z)
        colors.push(tint.r, tint.g, tint.b)
      }
    }
    function finish(parent, material, cast = true) {
      if (!coords.length) return null
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
      geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      geometry.computeVertexNormals()
      const mesh = new T.Mesh(geometry, material)
      mesh.castShadow = cast
      mesh.receiveShadow = true
      parent.add(mesh)
      return mesh
    }
    return { add, finish }
  }
  return { batch, dispose: () => Object.values(geo).forEach(g => g.dispose()) }
}

const ink = '#263749',
  wood = '#99583c',
  bark = '#79452e',
  straw = '#efba69',
  cream = '#fff0c7',
  navy = '#253c4a',
  metal = '#536673',
  orange = '#ef552b'
const shift = (c, n) => new T.Color(c).multiplyScalar(n)
function hill(add, w, h, d, c, random) {
  const grassH = Math.min(0.25, h * 0.25)
  const base = h - grassH
  add('box', 0, -grassH - base * 0.5, 0, w, base, d, '#9b795f')
  add('box', 0, -grassH * 0.5, 0, w + 0.022, grassH, d + 0.022, c)
  add('box', 0, -grassH - base * 0.16, 0, w + 0.04, base * 0.18, d + 0.043, '#bd8e67')
  const nx = Math.min(14, Math.ceil(w)),
    nz = Math.min(11, Math.ceil(d))
  for (let i = 0; i < 2 * (nx + nz); i++) {
    const along = i < nx * 2
    const j = along ? i : i - 2 * nx
    const count = along ? nx : nz
    const size = (along ? w : d) / count
    const pos = ((j % count) + 0.5 - count * 0.5) * size
    const sign = j < count ? 1 : -1
    const v = 0.86 + random() * 0.29
    const a = along ? pos : w * sign * 0.5,
      b = along ? d * sign * 0.5 : pos
    const color = ['#886d62', '#95765c', '#ae8265', '#886758'][i % 4]
    add(
      'pillar',
      a,
      -grassH - 0.55 * base,
      b,
      along ? size * 1.14 : 0.36,
      base * v,
      along ? 0.41 : size * 1.14,
      color,
      0,
      random() * 0.15,
    )
    if (i % 3 !== 0) {
      const hanging = 0.21 + random() * 0.9
      const leafX = along ? a : b === pos ? w * sign * 0.5 + sign * 0.16 : a
      const leafZ = along ? b + sign * 0.18 : b
      const hue = shift(c, 0.79)
      add(
        'cone',
        leafX,
        -hanging * 0.56,
        leafZ,
        0.25,
        hanging,
        0.22,
        hue,
        Math.PI,
        0,
        random() * 0.16,
      )
      for (let j = 0; j < 4; j++)
        add(
          'rock',
          leafX + Math.cos(j * 2.4) * 0.1,
          -0.135 - j * hanging * 0.23,
          leafZ,
          0.22,
          0.21,
          0.23,
          shift(c, random() * 0.35 + 0.75),
        )
    }
    add(
      'box',
      a,
      -0.04 - grassH * 0.45,
      b,
      along ? size * 0.92 : 0.18,
      grassH * (0.8 + random()),
      along ? 0.19 : size * 0.92,
      shift(c, v),
    )
  }
  for (let j = 0; j < Math.min(40, w * d); j++) {
    const x = (random() - 0.5) * w * 0.96,
      z = (random() - 0.5) * d * 0.96
    const s = 0.075 + random() * 0.25
    add(
      'cylinder',
      x,
      0.006,
      z,
      s,
      0.012,
      s * 0.64,
      shift(c, random() * 0.46 + 0.72),
      0,
      random() * 2,
    )
  }
  for (let j = 0; j < Math.min(24, w * d * 0.55); j++) {
    const x = (random() - 0.5) * w * 0.9,
      z = (random() - 0.5) * d * 0.9
    if (Math.abs(z) < 0.55) continue
    for (let k = 0; k < 3; k++) {
      const s = 0.08 + random() * 0.18
      add(
        'spike',
        x + (k - 1) * 0.056,
        s * 0.4,
        z,
        0.068,
        s,
        0.07,
        k === 1 ? '#96bf65' : '#639956',
        0,
        0.35,
        (1 - k) * 0.42,
      )
    }
    if (j % 3 === 0) add('rock', x, 0.18, z, 0.13, 0.115, 0.14, j % 2 ? '#ffcd42' : cream)
  }
}
function tree(add, w, h, d, c, rand) {
  add('pillar', 0, h * 0.32, 0, w * 0.135, h * 0.66, w * 0.135, wood, 0, 0.24)
  for (const s of [-1, 1])
    add(
      'cylinder',
      s * w * 0.11,
      h * 0.51,
      0,
      w * 0.07,
      h * 0.4,
      w * 0.07,
      bark,
      0.05,
      0,
      -s * 0.55,
    )
  if (h / w > 1.92) {
    for (let i = 0; i < 3; i++)
      add(
        'cone',
        0,
        h * (0.52 + i * 0.125),
        0,
        w * (1 - i * 0.22),
        h * 0.51,
        d * (1 - i * 0.22),
        shift(c, 0.75 + i * 0.22),
        0,
        i * 0.68,
      )
  } else {
    for (let i = 0; i < 5; i++) {
      const k = i === 0 ? 0 : 1,
        angle = i * 1.57
      add(
        'crown',
        k * w * 0.24 * Math.sin(angle),
        h * (k ? 0.64 + rand() * 0.1 : 0.85),
        k * d * 0.19 * Math.cos(angle),
        w * 0.67,
        h * (0.36 + rand() * 0.09),
        d * 0.68,
        shift(c, 0.68 + rand() * 0.35 + (1 - k) * 0.28),
        rand() * 0.5,
        angle,
      )
    }
    for (let i = 0; i < 9; i++) {
      const t = rand() * tau
      add(
        'rock',
        Math.cos(t) * w * 0.52,
        (0.63 + rand() * 0.17) * h,
        Math.sin(t) * d * 0.45,
        0.16,
        0.17,
        0.16,
        i % 2 ? '#fdac36' : '#fbda62',
      )
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * tau) / 4
    add('cone', Math.sin(a) * 0.11, 0.16, Math.cos(a) * 0.11, 0.17, 0.46, 0.21, wood, 0.5, a)
  }
}
function avatar(node, parts, registry, material) {
  const { color: c } = node
  const body = new T.Group()
  const b = registry.batch()
  b.add('bevel', 0, 0.45, 0, 0.48, 0.5, 0.36, c)
  b.add('box', 0, 0.5, -0.21, 0.38, 0.38, 0.2, '#9c6746')
  b.add('box', 0, 0.56, -0.27, 0.41, 0.075, 0.15, straw)
  for (const s of [-1, 1]) {
    b.add('cylinder', s * 0.265, 0.47, 0, 0.123, 0.36, 0.15, cream, 0, 0, s * 0.14)
    b.add('rock', s * 0.295, 0.318, 0.04, 0.16, 0.16, 0.16, navy)
  }
  b.add('bevel', 0, 0.69, 0, 0.55, 0.135, 0.43, '#e4542a')
  b.add('bevel', 0, 0.91, 0, 0.62, 0.49, 0.5, cream)
  b.add('bevel', 0, 0.908, 0.208, 0.6, 0.322, 0.155, navy)
  for (const s of [-1, 1]) {
    b.add('box', s * 0.116, 0.924, 0.294, 0.038, 0.102, 0.018, '#a1fbe8')
    b.add('cylinder', s * 0.32, 0.92, 0, 0.182, 0.06, 0.182, c, 0, 0, Math.PI * 0.5)
  }
  b.add('bevel', 0, 1.135, -0.015, 0.64, 0.14, 0.56, c)
  b.add('bevel', 0, 1.085, 0.25, 0.6, 0.04, 0.21, c)
  b.add('cylinder', -0.17, 1.26, -0.1, 0.035, 0.28, 0.035, ink, 0, 0, 0.12)
  b.add('rock', -0.19, 1.415, -0.1, 0.125, 0.125, 0.125, '#ffc949')
  b.finish(body, material)
  parts.group.add(body)
  parts.body = body
  parts.feet = []
  for (const sign of [-1, 1]) {
    const f = registry.batch()
    f.add('bevel', 0, 0, 0.018, 0.185, 0.21, 0.272, navy)
    f.add('bevel', 0, -0.078, 0.034, 0.195, 0.065, 0.285, '#593e36')
    const foot = f.finish(body, material)
    foot.position.set(0.13 * sign, 0.11, 0)
    parts.feet.push(foot)
  }
  const shawl = registry.batch()
  shawl.add('box', 0, 0.01, -0.2, 0.13, 0.048, 0.41, c)
  shawl.add('box', 0, 0.07, -0.49, 0.12, 0.038, 0.21, '#c73c1a', 0.57)
  parts.scarf = shawl.finish(body, material)
  parts.scarf.position.set(-0.16, 0.71, -0.19)
}
export function makeModel(entry, index, registry, material, lightMaterial) {
  const group = new T.Group()
  const item = { group }
  group.name = entry.id
  group.userData.index = index
  const { kind, width: w, height: h, depth: d, color: c } = entry
  const rand = dice(7382 + index * 139)
  const b = registry.batch(),
    a = b.add
  const rotor = registry.batch()
  switch (kind) {
    case 'player':
      avatar(entry, item, registry, material)
      break
    case 'floor':
      hill(a, w, h, d, c, rand)
      break
    case 'tree':
      tree(a, w, h, d, c, rand)
      break
    case 'grass':
      for (let j = 0; j < 12; j++) {
        const angle = rand() * tau
        a(
          'cone',
          Math.sin(angle) * w * 0.25,
          h * 0.27,
          Math.cos(angle) * d * 0.28,
          w * 0.21,
          h * (0.6 + rand() * 0.45),
          d * 0.19,
          shift(c, 0.62 + rand() * 0.6),
          0.42,
          angle,
        )
      }
      break
    case 'light': {
      a('ring', 0, 0, 0, w * 1.32, w * 1.32, w * 1.25, c)
      a('kite', 0, 0, 0, w * 0.72, Math.min(w, h) * 1.12, w * 0.72, '#fff37c')
      const shine = b.finish(group, lightMaterial)
      shine.position.y = h * 0.5
      item.light = shine
      return item
    }
    case 'portal': {
      const r = Math.min(w * 0.56, h * 0.455)
      for (const s of [-1, 1]) {
        a('bevel', s * r * 0.88, h * 0.45, 0, r * 0.3, h * 0.9, d * 0.44, c)
        a('box', s * r * 0.88, h * 0.82, 0, r * 0.4, h * 0.1, d * 0.52, straw)
        a('bevel', s * r * 0.88, h * 0.13, 0, r * 0.49, h * 0.27, d * 0.7, '#785644')
      }
      a('bevel', 0, h * 0.91, 0, w * 1.46, h * 0.13, d * 0.64, '#894933')
      a('bevel', 0, h, 0, w * 1.55, h * 0.09, d * 0.76, navy)
      a('bevel', 0, h * 0.79, 0, w * 1.14, h * 0.05, d * 0.46, wood)
      a('box', 0, 0.044, 0, w * 1.28, 0.088, d * 1.15, straw)
      rotor.add('ring', 0, 0, 0, r * 1.42, r * 1.42, r * 1.25, '#ffb945')
      rotor.add('kite', 0, 0, 0, r * 0.32, r * 0.75, r * 0.32, '#fff2b0')
      item.portal = rotor.finish(group, lightMaterial)
      item.portal.position.y = h * 0.5
      break
    }
    case 'hazard': {
      a('box', 0, h * 0.12, 0, w, h * 0.24, d, ink)
      const cols = Math.min(32, Math.ceil(w / 0.33)),
        rows = Math.min(12, Math.ceil(d / 0.52))
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++) {
          a(
            'spike',
            ((i + 0.5) * w) / cols - w * 0.5,
            h * 0.6,
            ((j + 0.5) * d) / rows - d * 0.5,
            w / cols,
            h * 0.8,
            d / rows,
            c,
            0,
            0.78,
          )
        }
      break
    }
    case 'flag':
      a('cylinder', 0, h * 0.5, 0, 0.07, h, 0.07, wood)
      a('rock', 0, h * 1.045, 0, 0.15, 0.15, 0.15, straw)
      a('bevel', 0, 0.08, 0, w * 0.42, 0.16, d * 0.42, navy)
      rotor.add('box', 0.39, 0, 0, 0.78, h * 0.32, 0.05, c)
      rotor.add('box', 0.58, 0, 0.04, 0.08, h * 0.32, 0.025, cream)
      item.flag = rotor.finish(group, material)
      item.flag.position.y = h * 0.82
      break
    case 'switch':
    case 'pad':
      a('bevel', 0, h * 0.46, 0, w, h * 0.86, d, metal)
      a('bevel', 0, h * 0.91, 0, w * 0.91, h * 0.41, d * 0.88, c)
      for (const s of [-1, 1])
        a('box', s * w * 0.13, h * 1.13, 0, w * 0.34, 0.02, d * 0.14, cream, 0, -s * 0.62)
      break
    case 'door':
    case 'wall': {
      a('bevel', 0, h * 0.5, 0, w, h, d, c)
      for (const y of [0.12, 0.87])
        a(
          'box',
          0,
          h * y,
          0,
          w + 0.04,
          h * 0.04,
          d + 0.04,
          kind === 'door' ? straw : shift(c, 0.78),
        )
      if (kind === 'door')
        for (const s of [-1, 1])
          a(
            'cylinder',
            s * w * 0.52,
            h * 0.5,
            0,
            h * 0.25,
            0.045,
            h * 0.25,
            orange,
            0,
            0,
            Math.PI / 2,
          )
      break
    }
    case 'decor':
      a('pillar', 0, h * 0.5, 0, 0.095, h, 0.095, wood)
      a('cylinder', 0, 0.065, 0, 0.36, 0.13, 0.36, navy)
      for (let i = 0; i < 4; i++) {
        const theta = i * Math.PI * 0.5
        rotor.add(
          'spike',
          Math.sin(theta) * w * 0.29,
          Math.cos(theta) * w * 0.29,
          0,
          w * 0.45,
          w * 0.6,
          w * 0.098,
          i % 2 ? cream : c,
          0.03,
          0.64,
          -theta,
        )
      }
      rotor.add('rock', 0, 0, 0.1, 0.143, 0.143, 0.12, straw)
      item.rotor = rotor.finish(group, material)
      item.rotor.position.set(0, h, 0.1)
      break
  }
  b.finish(group, material)
  return item
}

export function harbour(layer, registry, material, theme) {
  const rand = dice(1456)
  const shore = registry.batch()
  for (let i = 0; i < 38; i++) {
    const a = (i * tau) / 38
    const r = 21 + rand() * 19,
      x = Math.sin(a) * r,
      z = Math.cos(a) * r
    if (z > 0 && Math.abs(x) < 20) continue
    const height = 2.8 + rand() * 9
    const size = 4.5 + rand() * 6.5
    const stone = theme === 'morning' ? '#65957e' : '#58647c'
    shore.add(
      'cone',
      x,
      height * 0.48 - 3.8,
      z,
      size,
      height,
      size * 0.76,
      shift(stone, 0.6 + rand() * 0.65),
      0.04,
      rand() * 3,
    )
    if (i % 3 === 0)
      shore.add(
        'cone',
        x + 0.3,
        height * 0.82 - 3.8,
        z + 0.3,
        size * 0.36,
        height * 0.36,
        size * 0.27,
        '#f6ead3',
        0.04,
      )
  }
  for (let i = 0; i < 32; i++) {
    const q = rand() * tau
    const r = 12 + rand() * 8,
      x = Math.sin(q) * r,
      z = Math.cos(q) * r
    if (z > 3 && Math.abs(x) < 11) continue
    shore.add(
      'rock',
      x,
      -2.23,
      z,
      1.1 + rand() * 5,
      rand() * 2.2,
      1.7 + rand() * 1.2,
      '#587974',
      0.08,
      rand(),
    )
  }
  const stone = shore.finish(layer, material, false)
  stone.receiveShadow = false
  const sail = registry.batch()
  for (const [x, z, r] of [
    [-2, -10, 0.68],
    [-9, -6, 0.43],
    [8, 8, 0.55],
    [16, -6, 0.65],
    [-12, 6, 0.45],
  ]) {
    sail.add('bevel', x, -2.09, z, 2.1 * r, 0.42 * r, 0.84 * r, wood, 0, 0.25)
    sail.add('cylinder', x, -2.12 + r, z, 0.068 * r, r * 2.35, 0.068 * r, bark)
    sail.add(
      'spike',
      x + 0.34 * r,
      -2.12 + 1.23 * r,
      z,
      1.05 * r,
      1.84 * r,
      0.14 * r,
      cream,
      0,
      0.72,
      0.23,
    )
    sail.add(
      'spike',
      x - 0.39 * r,
      -2.12 + 0.82 * r,
      z,
      0.96 * r,
      r * 1.15,
      0.12 * r,
      orange,
      0,
      0.8,
      -0.25,
    )
  }
  return sail.finish(layer, material, false)
}
