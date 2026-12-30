// The few things of a 3D engine that the parts of a rover use, with real
// numbers but without a screen: a test can run whole frames on them.
class V {
  constructor(...v) {
    this.set(...v)
  }
  copy(o) {
    for (const k of this.keys) this[k] = o[k]
    return this
  }
  toArray(to = []) {
    this.keys.forEach((k, i) => (to[i] = this[k]))
    return to
  }
}
class V3 extends V {
  keys = ['x', 'y', 'z']
  set(x = 0, y = 0, z = 0) {
    Object.assign(this, { x, y, z })
    return this
  }
  sub(o) {
    return this.set(this.x - o.x, this.y - o.y, this.z - o.z)
  }
  length() {
    return Math.hypot(this.x, this.y, this.z)
  }
  normalize() {
    const l = this.length() || 1
    return this.set(this.x / l, this.y / l, this.z / l)
  }
  distanceTo(o) {
    return Math.hypot(this.x - o.x, this.y - o.y, this.z - o.z)
  }
  applyMatrix4({ elements: e }, w = 1) {
    const { x, y, z } = this
    return this.set(
      e[0] * x + e[4] * y + e[8] * z + e[12] * w,
      e[1] * x + e[5] * y + e[9] * z + e[13] * w,
      e[2] * x + e[6] * y + e[10] * z + e[14] * w,
    )
  }
  transformDirection(m) {
    return this.applyMatrix4(m, 0).normalize()
  }
}
class V2 extends V {
  keys = ['x', 'y']
  set(x = 0, y = 0) {
    Object.assign(this, { x, y })
    return this
  }
}
class V4 extends V {
  keys = ['x', 'y', 'z', 'w']
  set(x = 0, y = 0, z = 0, w = 1) {
    Object.assign(this, { x, y, z, w })
    return this
  }
}
class Matrix {
  elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  /** Turn x, then y, then z, and a place: enough for a body that leans. */
  place(p, r) {
    const [a, b, c] = [r.x, r.y, r.z].map(Math.cos)
    const [d, e, f] = [r.x, r.y, r.z].map(Math.sin)
    this.elements = [
      ...[b * c, a * f + d * e * c, d * f - a * e * c, 0],
      ...[-b * f, a * c - d * e * f, d * c + a * e * f, 0],
      ...[e, -d * b, a * b, 0],
      ...[p.x, p.y, p.z, 1],
    ]
    return this
  }
  times({ elements: a }, { elements: b }) {
    this.elements = b.map((_, k) => {
      const [col, row] = [k >> 2, k & 3]
      let sum = 0
      for (let i = 0; i < 4; i++) sum += a[row + i * 4] * b[col * 4 + i]
      return sum
    })
    return this
  }
}
export class Group {
  children = []
  parent = null
  visible = true
  position = new V3()
  rotation = new V3()
  local = new Matrix()
  matrixWorld = new Matrix()
  add(...all) {
    for (const o of all) {
      o.removeFromParent()
      o.parent = this
      this.children.push(o)
    }
    return this
  }
  remove(o) {
    if (o.parent === this) o.removeFromParent()
  }
  removeFromParent() {
    const list = this.parent?.children
    if (list) list.splice(list.indexOf(this), 1)
    this.parent = null
  }
  traverse(f) {
    f(this)
    for (const o of this.children) o.traverse(f)
  }
  updateWorldMatrix(up) {
    if (up) this.parent?.updateWorldMatrix(true)
    this.local.place(this.position, this.rotation)
    this.matrixWorld.times(this.parent?.matrixWorld ?? new Matrix(), this.local)
  }
  worldToLocal(v) {
    const e = this.matrixWorld.elements
    const d = [v.x - e[12], v.y - e[13], v.z - e[14]]
    const along = k => d[0] * e[k] + d[1] * e[k + 1] + d[2] * e[k + 2]
    return v.set(along(0), along(4), along(8))
  }
}
class Attribute {
  updateRanges = []
  constructor(array, itemSize) {
    Object.assign(this, { array, itemSize, count: array.length / itemSize })
  }
  set(k, ...v) {
    if (!(k >= 0 && k < this.count)) throw Error('Outside of the buffer: ' + k)
    if (!v.every(Number.isFinite)) throw Error('Not a number: ' + v)
    this.array.set(v, k * this.itemSize)
  }
  getY(k) {
    return this.array[k * this.itemSize + 1]
  }
  getZ(k) {
    return this.array[k * this.itemSize + 2]
  }
  setUsage() {}
  addUpdateRange(start, count) {
    this.updateRanges.push({ start, count })
  }
  clearUpdateRanges() {
    this.updateRanges = []
  }
}
for (const name of ['setXY', 'setXYZ', 'setXYZW'])
  Attribute.prototype[name] = Attribute.prototype.set
class Geometry {
  attributes = {}
  userData = {}
  gone = false
  setAttribute(name, a) {
    this.attributes[name] = a
  }
  setIndex(index) {
    this.index = index
  }
  setDrawRange(start, count) {
    this.drawRange = { start, count }
  }
  computeBoundingSphere() {}
  dispose() {
    this.gone = true
  }
}
class Mesh extends Group {
  constructor(geometry, material) {
    super()
    Object.assign(this, { geometry, material })
  }
  dispose() {}
}
class Instanced extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material)
    this.count = count
    this.instanceMatrix = new Attribute(new Float32Array(count * 16), 16)
  }
  setMatrixAt(k, m) {
    this.instanceMatrix.set(k, ...m.elements)
  }
}
class Shader {
  constructor(o) {
    Object.assign(this, o)
  }
  dispose() {}
}
/** The material of a rover. */
export class Paint {
  userData = {}
  onBeforeCompile() {}
  customProgramCacheKey() {
    return 'paint'
  }
  clone() {
    if (Object.keys(this.userData).length) throw Error('This copies pictures as text')
    return new Paint()
  }
  dispose() {
    this.gone = true
  }
}
class Data {
  constructor(data, width, height) {
    Object.assign(this, { data, width, height })
  }
}
export const T = {
  ...{ V2, V3, V4, Matrix, Group, Mesh, Instanced, Geometry, Attribute, Shader },
  InstancedAttribute: Attribute,
  Plane: Geometry,
}
export { Data }
