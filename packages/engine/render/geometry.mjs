import { Vec3, Box3, Sphere, Mat3, Mat4 } from './math.mjs'
import * as shape from './shapes.mjs'

export const DynamicDrawUsage = 35048,
  StreamDrawUsage = 35040
let serial = 0
// Resources can be shared by multiple canvases. Devices register independent
// disposers and their own last-uploaded version.
export class Resource {
  constructor() {
    this.id = ++serial
    this.version = 0
    this.listeners = null
  }
  set needsUpdate(value) {
    if (value) this.version++
  }
  listen(callback) {
    ;(this.listeners ??= new Set()).add(callback)
    return this
  }
  unlisten(callback) {
    this.listeners?.delete(callback)
  }
  dispose() {
    if (!this.listeners) return
    const queue = this.listeners
    this.listeners = null
    for (const fn of queue) fn(this)
  }
}
export class Attribute extends Resource {
  constructor(array, itemSize, normalized = false) {
    super()
    if (
      !ArrayBuffer.isView(array) ||
      !Number.isInteger(array.length) ||
      !Number.isInteger(itemSize) ||
      itemSize < 1 ||
      itemSize > 16 ||
      array.length % itemSize
    )
      throw RangeError('Expected a typed array of complete vertex attributes')
    this.array = array
    this.itemSize = itemSize
    this.normalized = normalized
    this.usage = 35044
    this.stride = itemSize
    this.offset = 0
    this.updateRanges = []
  }
  get count() {
    return this.array.length / this.stride
  }
  setUsage(mode) {
    this.usage = mode
    return this
  }
  clearUpdateRanges() {
    this.updateRanges.length = 0
    return this
  }
  addUpdateRange(start, count) {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(count) ||
      start < 0 ||
      count < 0 ||
      count > this.array.length - start
    )
      throw RangeError('Outside attribute storage')
    if (!count) return this
    // Keep sorted, disjoint component intervals. Adjacent writes share one transfer.
    const ranges = this.updateRanges
    let end = start + count,
      i = 0
    while (i < ranges.length && ranges[i + 1] < start) i += 2
    let j = i
    while (j < ranges.length && ranges[j] <= end) {
      start = Math.min(start, ranges[j])
      end = Math.max(end, ranges[j + 1])
      j += 2
    }
    if (i === ranges.length) ranges.push(start, end)
    else if (i + 2 === j) {
      ranges[i] = start
      ranges[i + 1] = end
    } else ranges.splice(i, j - i, start, end)
    return this
  }
  getComponent(i, j) {
    return this.array[i * this.stride + this.offset + j]
  }
  setComponent(i, j, v) {
    this.array[i * this.stride + this.offset + j] = v
    return this
  }
  getX(i) {
    return this.array[i * this.stride + this.offset]
  }
  getY(i) {
    return this.array[i * this.stride + this.offset + 1]
  }
  getZ(i) {
    return this.array[i * this.stride + this.offset + 2]
  }
  getW(i) {
    return this.array[i * this.stride + this.offset + 3]
  }
  setX(i, n) {
    this.array[i * this.stride + this.offset] = n
    return this
  }
  setY(i, n) {
    this.array[i * this.stride + this.offset + 1] = n
    return this
  }
  setZ(i, n) {
    this.array[i * this.stride + this.offset + 2] = n
    return this
  }
  setXY(i, x, y) {
    const k = i * this.stride + this.offset
    this.array[k] = x
    this.array[k + 1] = y
    return this
  }
  setXYZ(i, x, y, z) {
    const k = i * this.stride + this.offset
    this.array[k] = x
    this.array[k + 1] = y
    this.array[k + 2] = z
    return this
  }
  setXYZW(i, x, y, z, w) {
    this.setXYZ(i, x, y, z)
    this.array[i * this.stride + this.offset + 3] = w
    return this
  }
  set(array, offset = 0) {
    this.array.set(array, offset)
    return this
  }
  clone() {
    return new Attribute(this.array.slice(), this.itemSize, this.normalized).setUsage(this.usage)
  }
}
// An instanced attribute advances once per draw instance, with no matrix requirement.
// An interleaved buffer can expose several fields backed by one GPU allocation.
export class InstanceAttribute extends Attribute {
  constructor(array, itemSize, normalized = false) {
    super(array, itemSize, normalized)
    this.divisor = 1
  }
  clone() {
    return new InstanceAttribute(this.array.slice(), this.itemSize, this.normalized).setUsage(
      this.usage,
    )
  }
}
export class InstanceBuffer extends Attribute {
  constructor(array, stride = 8) {
    super(array, stride)
  }
  field(size = 4, offset = 0, normalized = false) {
    if (
      !Number.isInteger(size) ||
      size < 1 ||
      size > 4 ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      size + offset > this.stride
    )
      throw RangeError('Expected a complete instance field')
    return new InstanceField(this, size, offset, normalized)
  }
  clone() {
    return new InstanceBuffer(this.array.slice(), this.stride).setUsage(this.usage)
  }
}
class InstanceField extends InstanceAttribute {
  constructor(source, size, offset, normalized) {
    super(source.array, source.stride, normalized)
    this.data = source
    this.itemSize = size
    this.offset = offset
  }
  setUsage(mode) {
    this.data.setUsage(mode)
    return this
  }
  set needsUpdate(value) {
    this.data.needsUpdate = value
  }
  clearUpdateRanges() {
    this.data.clearUpdateRanges()
    return this
  }
  addUpdateRange(start, count) {
    // Component positions on a field refer to its shared interleaved buffer.
    this.data.addUpdateRange(start, count)
    return this
  }
  set(values, offset = 0) {
    if (
      !Number.isInteger(offset) ||
      offset < 0 ||
      values.length > this.count * this.itemSize - offset
    )
      throw RangeError('Outside instance field')
    for (let i = 0; i < values.length; i++) {
      const n = i + offset
      this.setComponent(Math.floor(n / this.itemSize), n % this.itemSize, values[i])
    }
    return this
  }
  clone(shared) {
    let copy = shared?.get(this.data)
    if (!copy) {
      copy = this.data.clone()
      shared?.set(this.data, copy)
    }
    return copy.field(this.itemSize, this.offset, this.normalized)
  }
}
export class FloatAttribute extends Attribute {
  constructor(data, size, normalized = false) {
    super(data instanceof Float32Array ? data : new Float32Array(data), size, normalized)
  }
}
function chooseIndex(data) {
  if (data instanceof Uint16Array || data instanceof Uint8Array || data instanceof Uint32Array)
    return data
  let max = 0
  for (const i of data) {
    if (!Number.isInteger(i) || i < 0 || i > 0xffffffff) throw RangeError('Invalid vertex index')
    if (i > max) max = i
  }
  return max < 65536 ? new Uint16Array(data) : new Uint32Array(data)
}

export class Geometry extends Resource {
  constructor({ positions, normals, uv, colors, indices } = {}) {
    super()
    this.attributes = Object.create(null)
    this.index = null
    this.instanceCount = undefined
    this.groups = []
    this.drawRange = { start: 0, count: Infinity }
    this.boundingBox = null
    this.boundingSphere = null
    this.userData = {}
    if (positions) this.setAttribute('position', new FloatAttribute(positions, 3))
    if (normals) this.setAttribute('normal', new FloatAttribute(normals, 3))
    if (uv) this.setAttribute('uv', new FloatAttribute(uv, 2))
    if (colors) this.setAttribute('color', new FloatAttribute(colors, 3))
    if (indices) this.setIndex(indices)
  }
  addGroup(start, count, materialIndex = 0) {
    this.groups.push({ start, count, materialIndex })
    return this
  }
  clearGroups() {
    this.groups.length = 0
    return this
  }
  setDrawRange(start, count) {
    this.drawRange.start = start
    this.drawRange.count = count
    return this
  }
  setAttribute(name, a) {
    if (!(a instanceof Attribute)) throw TypeError('Expected a vertex attribute for ' + name)
    if (name === 'position') {
      this.boundingBox = this.boundingSphere = null
    }
    this.attributes[name] = a
    this.version++
    return this
  }
  getAttribute(name) {
    return this.attributes[name]
  }
  hasAttribute(name) {
    return !!this.attributes[name]
  }
  deleteAttribute(name) {
    delete this.attributes[name]
    this.version++
    return this
  }
  getIndex() {
    return this.index
  }
  setIndex(data) {
    this.index =
      data == null ? null : data instanceof Attribute ? data : new Attribute(chooseIndex(data), 1)
    this.version++
    return this
  }
  setFromPoints(points) {
    const pos = new Float32Array(points.length * 3)
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      pos[3 * i] = p.x
      pos[3 * i + 1] = p.y
      pos[3 * i + 2] = p.z ?? 0
    }
    return this.setAttribute('position', new Attribute(pos, 3))
  }
  computeBoundingBox() {
    const b = (this.boundingBox ??= new Box3())
    if (!this.attributes.position) return b.makeEmpty()
    return b.setFromBufferAttribute(this.attributes.position)
  }
  computeBoundingSphere() {
    const ball = (this.boundingSphere ??= new Sphere()),
      v = new Vec3(),
      a = this.attributes.position
    const b = this.boundingBox ?? this.computeBoundingBox()
    b.getCenter(ball.center)
    let d = 0
    if (a)
      for (let i = 0; i < a.count; i++)
        d = Math.max(d, v.fromBufferAttribute(a, i).distanceToSquared(ball.center))
    ball.radius = Math.sqrt(d)
    return ball
  }
  applyMatrix4(m) {
    const v = new Vec3(),
      p = this.attributes.position,
      n = this.attributes.normal
    if (p) {
      for (let i = 0; i < p.count; i++)
        v.fromBufferAttribute(p, i)
          .applyMatrix4(m)
          .toArray(p.array, i * p.itemSize)
      p.needsUpdate = true
    }
    if (n) {
      const norm = new Mat3().getNormalMatrix(m)
      for (let i = 0; i < n.count; i++)
        v.fromBufferAttribute(n, i)
          .applyMatrix3(norm)
          .normalize()
          .toArray(n.array, i * n.itemSize)
      n.needsUpdate = true
    }
    this.boundingBox = this.boundingSphere = null
    return this
  }
  rotateX(theta) {
    return this.applyMatrix4(change.makeRotationX(theta))
  }
  rotateY(theta) {
    return this.applyMatrix4(change.makeRotationY(theta))
  }
  rotateZ(theta) {
    return this.applyMatrix4(change.makeRotationZ(theta))
  }
  translate(x, y, z) {
    return this.applyMatrix4(change.makeTranslation(x, y, z))
  }
  scale(x, y, z) {
    return this.applyMatrix4(change.makeScale(x, y, z))
  }
  center() {
    const c = this.computeBoundingBox().getCenter()
    return this.translate(-c.x, -c.y, -c.z)
  }
  computeVertexNormals() {
    const p = this.attributes.position,
      ids = this.index?.array
    if (!p) return this
    let n = this.attributes.normal
    if (!n || n.count !== p.count) n = new Attribute(new Float32Array(3 * p.count), 3)
    n.array.fill(0)
    const a = new Vec3(),
      b = new Vec3(),
      c = new Vec3()
    const count = ids?.length ?? p.count
    function accumulate(i) {
      const k = 3 * i
      n.array[k] += b.x
      n.array[k + 1] += b.y
      n.array[k + 2] += b.z
    }
    for (let j = 0; j + 2 < count; j += 3) {
      const u = ids ? ids[j] : j,
        v = ids ? ids[j + 1] : j + 1,
        w = ids ? ids[j + 2] : j + 2
      a.fromBufferAttribute(p, u)
      b.fromBufferAttribute(p, v).sub(a)
      c.fromBufferAttribute(p, w).sub(a)
      b.cross(c)
      accumulate(u)
      accumulate(v)
      accumulate(w)
    }
    for (let j = 0; j < p.count; j++)
      a.fromBufferAttribute(n, j)
        .normalize()
        .toArray(n.array, 3 * j)
    n.needsUpdate = true
    if (n !== this.attributes.normal) this.setAttribute('normal', n)
    return this
  }
  clone() {
    const g = new Geometry()
    g.instanceCount = this.instanceCount
    const shared = new Map()
    for (const [name, v] of Object.entries(this.attributes)) g.setAttribute(name, v.clone(shared))
    if (this.index) g.setIndex(this.index.clone())
    g.drawRange = { ...this.drawRange }
    g.groups = this.groups.map(row => ({ ...row }))
    g.userData = { ...this.userData }
    return g
  }
  toNonIndexed() {
    if (!this.index) return this.clone()
    const g = new Geometry()
    g.instanceCount = this.instanceCount
    const shared = new Map()
    for (const [name, v] of Object.entries(this.attributes)) {
      if (v.divisor) {
        g.setAttribute(name, v.clone(shared))
        continue
      }
      const size = v.itemSize,
        a = new v.array.constructor(this.index.count * size)
      for (let i = 0; i < this.index.count; i++) {
        const offset = this.index.array[i] * size
        for (let j = 0; j < size; j++) a[i * size + j] = v.array[offset + j]
      }
      g.setAttribute(name, new Attribute(a, size, v.normalized))
    }
    g.groups = this.groups.map(group => ({ ...group }))
    return g
  }
}

const change = new Mat4()
const primitive =
  create =>
  (...args) =>
    new Geometry(create(...args))
export const plane = primitive(shape.plane),
  box = primitive(shape.box),
  roundedBox = primitive(shape.roundedBox),
  cylinder = primitive(shape.cylinder),
  cone = primitive(shape.cone),
  sphere = primitive(shape.sphere),
  ring = primitive(shape.ring),
  circle = primitive(shape.circle),
  torus = primitive(shape.torus),
  lathe = primitive(shape.lathe),
  tetrahedron = primitive(shape.tetrahedron),
  octahedron = primitive(shape.octahedron),
  icosahedron = primitive(shape.icosahedron),
  dodecahedron = primitive(shape.dodecahedron),
  extrude = primitive(shape.extrude)
export const Path2 = shape.Path2
export function edges(g, threshold = 1) {
  const source =
    g instanceof Geometry ? { positions: g.attributes.position.array, indices: g.index?.array } : g
  return new Geometry(shape.edges(source, threshold))
}
