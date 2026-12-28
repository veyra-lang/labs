import * as T from 'three'
export const dark = 0x20203a,
  black = 0x16152d,
  white = 0xfff5dc,
  cyan = 0x2fe9fb,
  orange = 0xff7048,
  yellow = 0xffdf43
export const teams = [0x29ddf6, 0xff653e]
export const inks = [0x0096b8, 0xda333e]
export const flavors = [0x17cef4, 0xff6549, 0xc478fa, 0xffc631, 0x71e05b, 0xff649d]
const rgb = new T.Color()
const colors = new Map()
function source(c) {
  if (!colors.has(c)) {
    rgb.set(c)
    colors.set(c, [rgb.r, rgb.g, rgb.b])
  }
  return colors.get(c)
}
export function attach(root, node, x = 0, y = 0, z = 0) {
  node.position.set(x, y, z)
  root.add(node)
  return node
}
export function positioned(root, x = 0, y = 0, z = 0) {
  return attach(root, new T.Group(), x, y, z)
}
export function shaded(hex, n) {
  rgb.set(hex).multiplyScalar(n)
  return rgb.getHex()
}
export function generator(seed = 729) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
export const matte = new T.MeshLambertMaterial({ vertexColors: true })
export const glow = new T.MeshBasicMaterial({ vertexColors: true })
// Baked block geometry. One indexed mesh per material, even for thousands
// of small details. Faces share a tile scale to keep the pixel grid visible.
export class Batch {
  constructor() {
    this.xyz = []
    this.uv = []
    this.colors = []
    this.norm = []
    this.idx = []
  }
  face(a, b, c, d, normal, color, shade, w, h, bias = 0.95) {
    const start = this.xyz.length / 3,
      [r, g, q] = source(color)
    this.xyz.push(...a, ...b, ...c, ...d)
    for (let j = 0; j < 4; j++) {
      const s = shade * (j < 2 ? bias : 1)
      this.colors.push(r * s, g * s, q * s)
      this.norm.push(...normal)
    }
    this.uv.push(0, 0, w, 0, w, h, 0, h)
    this.idx.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  block(x, y, z, w, h, d, color, tile = 1, bias = 0.94) {
    const a = x - w * 0.5,
      b = x + w * 0.5,
      c = y - h * 0.5,
      e = y + h * 0.5,
      f = z - d * 0.5,
      g = z + d * 0.5
    this.face(
      [a, c, g],
      [b, c, g],
      [b, e, g],
      [a, e, g],
      [0, 0, 1],
      color,
      1,
      w / tile,
      h / tile,
      bias,
    )
    this.face(
      [b, c, f],
      [a, c, f],
      [a, e, f],
      [b, e, f],
      [0, 0, -1],
      color,
      0.92,
      w / tile,
      h / tile,
      bias,
    )
    this.face(
      [b, c, g],
      [b, c, f],
      [b, e, f],
      [b, e, g],
      [1, 0, 0],
      color,
      0.9,
      d / tile,
      h / tile,
      bias,
    )
    this.face(
      [a, c, f],
      [a, c, g],
      [a, e, g],
      [a, e, f],
      [-1, 0, 0],
      color,
      0.94,
      d / tile,
      h / tile,
      bias,
    )
    this.face(
      [a, e, g],
      [b, e, g],
      [b, e, f],
      [a, e, f],
      [0, 1, 0],
      color,
      1,
      w / tile,
      d / tile,
      1,
    )
    this.face(
      [a, c, f],
      [b, c, f],
      [b, c, g],
      [a, c, g],
      [0, -1, 0],
      color,
      0.8,
      w / tile,
      d / tile,
      1,
    )
    return this
  }
  mesh(material = matte) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.norm, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.setIndex(this.idx)
    const obj = new T.Mesh(geo, material)
    obj.castShadow = material !== glow
    obj.receiveShadow = material !== glow
    return obj
  }
}
export function pixelTexture(canvas, tile = false) {
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.magFilter = T.NearestFilter
  t.minFilter = tile ? T.NearestMipmapLinearFilter : T.NearestFilter
  t.generateMipmaps = tile
  if (tile) t.wrapS = t.wrapT = T.RepeatWrapping
  return t
}
export function dispose(root) {
  const materials = new Set(),
    meshes = new Set()
  root.traverse(n => {
    if (n.geometry) meshes.add(n.geometry)
    if (n.material)
      for (const m of Array.isArray(n.material) ? n.material : [n.material]) materials.add(m)
  })
  for (const g of meshes) g.dispose()
  for (const m of materials)
    if (m !== matte && m !== glow) {
      for (const key of ['map', 'lightMap', 'alphaMap']) m[key]?.dispose()
      m.dispose()
    }
  root.removeFromParent()
}
export function disc(group, x, y, z, width, height, opacity = 0.28) {
  const mesh = new T.Mesh(
    new T.CircleGeometry(1, 16),
    new T.MeshBasicMaterial({
      color: 0x160f35,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  mesh.scale.set(width, height, 1)
  mesh.rotation.x = -Math.PI * 0.5
  mesh.receiveShadow = false
  return attach(group, mesh, x, y, z)
}
