// Right handed world, positive Y up. Only call sites that inspect individual
// objects need these utilities. The draw path evaluates the graph in space.vey.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
const linear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const encoded = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
const channel = c => Math.round(clamp(encoded(c), 0, 1) * 255)
const empty = () => {}
export class Vec2 {
  constructor(x = 0, y = 0) {
    this.set(x, y)
  }
  set(x, y) {
    this.x = x
    this.y = y
    return this
  }
  setScalar(v) {
    return this.set(v, v)
  }
  copy(v) {
    return this.set(v.x, v.y)
  }
  clone() {
    return new Vec2(this.x, this.y)
  }
  add(v) {
    return this.set(this.x + v.x, this.y + v.y)
  }
  sub(v) {
    return this.set(this.x - v.x, this.y - v.y)
  }
  multiplyScalar(v) {
    return this.set(this.x * v, this.y * v)
  }
  lengthSq() {
    return this.x * this.x + this.y * this.y
  }
  length() {
    return Math.sqrt(this.lengthSq())
  }
  normalize() {
    return this.multiplyScalar(1 / (this.length() || 1))
  }
  dot(v) {
    return this.x * v.x + this.y * v.y
  }
  lerp(b, t) {
    return this.set(this.x + (b.x - this.x) * t, this.y + (b.y - this.y) * t)
  }
  fromArray(a, i = 0) {
    return this.set(a[i], a[i + 1])
  }
  toArray(a = [], i = 0) {
    a[i] = this.x
    a[i + 1] = this.y
    return a
  }
  get width() {
    return this.x
  }
  set width(v) {
    this.x = v
  }
  get height() {
    return this.y
  }
  set height(v) {
    this.y = v
  }
}
export class Vec3 {
  constructor(x = 0, y = 0, z = 0) {
    this.set(x, y, z)
  }
  set(x, y, z) {
    this.x = x
    this.y = y
    this.z = z
    return this
  }
  copy(v) {
    return this.set(v.x, v.y, v.z)
  }
  clone() {
    return new Vec3(this.x, this.y, this.z)
  }
  setScalar(n) {
    return this.set(n, n, n)
  }
  setX(n) {
    this.x = n
    return this
  }
  setY(n) {
    this.y = n
    return this
  }
  setZ(n) {
    this.z = n
    return this
  }
  getComponent(i) {
    if (i === 0) return this.x
    if (i === 1) return this.y
    if (i === 2) return this.z
    throw RangeError('Axis must be 0, 1 or 2')
  }
  setComponent(i, n) {
    if (i === 0) return this.setX(n)
    if (i === 1) return this.setY(n)
    if (i === 2) return this.setZ(n)
    throw RangeError('Axis must be 0, 1 or 2')
  }
  fromArray(a, i = 0) {
    return this.set(a[i], a[i + 1], a[i + 2])
  }
  toArray(a = [], i = 0) {
    a[i] = this.x
    a[i + 1] = this.y
    a[i + 2] = this.z
    return a
  }
  fromBufferAttribute(a, i) {
    return this.set(a.getX(i), a.getY(i), a.getZ(i))
  }
  setFromMatrixPosition(m) {
    return this.fromArray(m.elements, 12)
  }
  setFromMatrixColumn(m, i) {
    return this.fromArray(m.elements, 4 * i)
  }
  setFromMatrixScale(m) {
    const e = m.elements
    return this.set(
      Math.hypot(e[0], e[1], e[2]),
      Math.hypot(e[4], e[5], e[6]),
      Math.hypot(e[8], e[9], e[10]),
    )
  }
  add(v) {
    return this.addVectors(this, v)
  }
  addScalar(k) {
    return this.set(this.x + k, this.y + k, this.z + k)
  }
  sub(v) {
    return this.subVectors(this, v)
  }
  multiply(v) {
    return this.set(this.x * v.x, this.y * v.y, this.z * v.z)
  }
  multiplyScalar(n) {
    return this.set(this.x * n, this.y * n, this.z * n)
  }
  divideScalar(n) {
    return this.multiplyScalar(1 / n)
  }
  addScaledVector(v, k) {
    return this.set(this.x + k * v.x, this.y + k * v.y, this.z + k * v.z)
  }
  addVectors(a, b) {
    return this.set(a.x + b.x, a.y + b.y, a.z + b.z)
  }
  subVectors(a, b) {
    return this.set(a.x - b.x, a.y - b.y, a.z - b.z)
  }
  min(v) {
    return this.set(Math.min(this.x, v.x), Math.min(this.y, v.y), Math.min(this.z, v.z))
  }
  max(v) {
    return this.set(Math.max(this.x, v.x), Math.max(this.y, v.y), Math.max(this.z, v.z))
  }
  clamp(a, b) {
    return this.min(b).max(a)
  }
  floor() {
    return this.set(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z))
  }
  negate() {
    return this.multiplyScalar(-1)
  }
  dot(v) {
    return this.x * v.x + this.y * v.y + this.z * v.z
  }
  cross(v) {
    return this.crossVectors(this, v)
  }
  crossVectors(a, b) {
    return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
  }
  lengthSq() {
    return this.dot(this)
  }
  length() {
    return Math.sqrt(this.lengthSq())
  }
  normalize() {
    return this.multiplyScalar(1 / (this.length() || 1))
  }
  setLength(n) {
    return this.normalize().multiplyScalar(n)
  }
  reflect(n) {
    return this.addScaledVector(n, -2 * this.dot(n))
  }
  distanceToSquared(v) {
    return (v.x - this.x) ** 2 + (v.y - this.y) ** 2 + (v.z - this.z) ** 2
  }
  distanceTo(v) {
    return Math.sqrt(this.distanceToSquared(v))
  }
  lerp(v, t) {
    return this.lerpVectors(this, v, t)
  }
  lerpVectors(a, b, t) {
    return this.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)
  }
  equals(v) {
    return this.x === v.x && this.y === v.y && this.z === v.z
  }
  applyQuaternion(q) {
    const u = 2 * (q.y * this.z - q.z * this.y),
      v = 2 * (q.z * this.x - q.x * this.z),
      w = 2 * (q.x * this.y - q.y * this.x)
    return this.set(
      this.x + q.w * u + q.y * w - q.z * v,
      this.y + q.w * v + q.z * u - q.x * w,
      this.z + q.w * w + q.x * v - q.y * u,
    )
  }
  applyAxisAngle(axis, angle) {
    return this.applyQuaternion(auxQuat.setFromAxisAngle(axis, angle))
  }
  applyEuler(angles) {
    return this.applyQuaternion(auxQuat.setFromEuler(angles))
  }
  applyMatrix4(m) {
    const { x, y, z } = this,
      a = m.elements
    const w = 1 / (a[3] * x + a[7] * y + a[11] * z + a[15])
    return this.set(
      (a[0] * x + a[4] * y + a[8] * z + a[12]) * w,
      (a[1] * x + a[5] * y + a[9] * z + a[13]) * w,
      (a[2] * x + a[6] * y + a[10] * z + a[14]) * w,
    )
  }
  applyMatrix3(m) {
    const { x, y, z } = this,
      a = m.elements
    return this.set(
      a[0] * x + a[3] * y + a[6] * z,
      a[1] * x + a[4] * y + a[7] * z,
      a[2] * x + a[5] * y + a[8] * z,
    )
  }
  transformDirection(m) {
    const { x, y, z } = this,
      a = m.elements
    return this.set(
      a[0] * x + a[4] * y + a[8] * z,
      a[1] * x + a[5] * y + a[9] * z,
      a[2] * x + a[6] * y + a[10] * z,
    ).normalize()
  }
  project(c) {
    return this.applyMatrix4(c.matrixWorldInverse).applyMatrix4(c.projectionMatrix)
  }
  unproject(c) {
    return this.applyMatrix4(c.projectionMatrixInverse).applyMatrix4(c.matrixWorld)
  }
}
export class Vec4 {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.set(x, y, z, w)
  }
  set(x, y, z, w) {
    this.x = x
    this.y = y
    this.z = z
    this.w = w
    return this
  }
  copy(a) {
    return this.set(a.x, a.y, a.z, a.w)
  }
  clone() {
    return new Vec4().copy(this)
  }
  dot(a) {
    return this.x * a.x + this.y * a.y + this.z * a.z + this.w * a.w
  }
  multiplyScalar(v) {
    return this.set(this.x * v, this.y * v, this.z * v, this.w * v)
  }
  toArray(a = [], i = 0) {
    a[i] = this.x
    a[i + 1] = this.y
    a[i + 2] = this.z
    a[i + 3] = this.w
    return a
  }
  fromArray(a, i = 0) {
    return this.set(a[i], a[i + 1], a[i + 2], a[i + 3])
  }
  applyMatrix4(m) {
    const { x, y, z, w } = this,
      a = m.elements
    return this.set(
      a[0] * x + a[4] * y + a[8] * z + a[12] * w,
      a[1] * x + a[5] * y + a[9] * z + a[13] * w,
      a[2] * x + a[6] * y + a[10] * z + a[14] * w,
      a[3] * x + a[7] * y + a[11] * z + a[15] * w,
    )
  }
}
export class RGB {
  constructor(r = 0xffffff, g, b) {
    this.set(r, g, b)
  }
  set(r, g, b) {
    if (g !== undefined) return this.setRGB(r, g, b)
    if (typeof r === 'string') return this.setStyle(r)
    if (typeof r === 'number') return this.setHex(r)
    return this.copy(r)
  }
  setRGB(r, g, b, space = 'linear') {
    this.r = r
    this.g = g
    this.b = b
    return space === 'srgb' ? this.convertSRGBToLinear() : this
  }
  setScalar(k) {
    return this.setRGB(k, k, k)
  }
  setHex(n, space = 'srgb') {
    return this.setRGB(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, space)
  }
  setStyle(style) {
    const literal = style.trim().toLowerCase()
    if (/^#[\da-f]{3}$/.test(literal))
      return this.setHex(parseInt(literal.slice(1).replace(/./g, '$&$&'), 16))
    if (/^#[\da-f]{6}$/.test(literal)) return this.setHex(parseInt(literal.slice(1), 16))
    const names = {
      white: 0xffffff,
      black: 0,
      red: 0xff0000,
      yellow: 0xffff00,
      blue: 0x0000ff,
      green: 0x008000,
      orange: 0xffa500,
      grey: 0x808080,
      gray: 0x808080,
    }
    if (Object.hasOwn(names, literal)) return this.setHex(names[literal])
    const match = literal.match(/^(rgb|hsl)\(\s*([\d.+-]+)[,\s]+([\d.]+)%?[,\s]+([\d.]+)%?\s*\)$/)
    if (match) {
      const [, fn, x, y, z] = match
      return fn === 'rgb'
        ? this.setRGB(x / 255, y / 255, z / 255, 'srgb')
        : this.setHSL(x / 360, y / 100, z / 100, 'srgb')
    }
    throw TypeError('Expected #rgb, #rrggbb, rgb() or hsl() for ' + style)
  }
  setHSL(h, s, l, space = 'linear') {
    const wrap = h - Math.floor(h),
      c = (1 - Math.abs(2 * l - 1)) * s
    const tone = k =>
      l + c * (0.5 - clamp(Math.min((k + 6 * wrap) % 6, 4 - ((k + 6 * wrap) % 6)), 0, 1))
    return this.setRGB(tone(5), tone(3), tone(1), space)
  }
  getHex() {
    return (channel(this.r) << 16) | (channel(this.g) << 8) | channel(this.b)
  }
  getHexString() {
    return this.getHex().toString(16).padStart(6, '0')
  }
  convertSRGBToLinear() {
    return this.setRGB(linear(this.r), linear(this.g), linear(this.b))
  }
  convertLinearToSRGB() {
    return this.setRGB(encoded(this.r), encoded(this.g), encoded(this.b))
  }
  copy(v) {
    return this.setRGB(v.r, v.g, v.b)
  }
  clone() {
    return new RGB(this.r, this.g, this.b)
  }
  add(a) {
    return this.setRGB(this.r + a.r, this.g + a.g, this.b + a.b)
  }
  multiply(a) {
    return this.setRGB(this.r * a.r, this.g * a.g, this.b * a.b)
  }
  multiplyScalar(k) {
    return this.setRGB(this.r * k, this.g * k, this.b * k)
  }
  lerp(b, t) {
    return this.setRGB(
      this.r + (b.r - this.r) * t,
      this.g + (b.g - this.g) * t,
      this.b + (b.b - this.b) * t,
    )
  }
  fromArray(a, i = 0) {
    return this.setRGB(a[i], a[i + 1], a[i + 2])
  }
  toArray(a = [], i = 0) {
    a[i] = this.r
    a[i + 1] = this.g
    a[i + 2] = this.b
    return a
  }
}

const axes = { X: 0, Y: 1, Z: 2 }
function validOrder(order) {
  if (!['XYZ', 'YZX', 'ZXY', 'ZYX', 'YXZ', 'XZY'].includes(order))
    throw TypeError('Invalid rotation order ' + order)
  return order
}
export class Euler {
  constructor(x = 0, y = 0, z = 0, order = 'XYZ') {
    this.change = empty
    this.set(x, y, z, order)
  }
  get x() {
    return this._x
  }
  set x(v) {
    this._x = v
    this.change()
  }
  get y() {
    return this._y
  }
  set y(v) {
    this._y = v
    this.change()
  }
  get z() {
    return this._z
  }
  set z(v) {
    this._z = v
    this.change()
  }
  get order() {
    return this._order
  }
  set order(v) {
    this._order = validOrder(v)
    this.change()
  }
  set(x, y, z, order = this.order, notify = true) {
    this._order = validOrder(order)
    this._x = x
    this._y = y
    this._z = z
    if (notify) this.change()
    return this
  }
  copy(v) {
    return this.set(v.x, v.y, v.z, v.order)
  }
  clone() {
    return new Euler().copy(this)
  }
  setFromRotationMatrix(m, order = this.order, notify = true) {
    const a = m.elements
    const i = axes[order[0]],
      j = axes[order[1]],
      k = axes[order[2]]
    const parity = (i + 1) % 3 === j ? 1 : -1
    const cos = Math.hypot(a[4 * i + i], a[4 * j + i])
    abc[j] = Math.atan2(parity * a[4 * k + i], cos)
    if (cos < 1e-6) {
      abc[i] = Math.atan2(parity * a[4 * j + k], a[4 * j + j])
      abc[k] = 0
    } else {
      abc[i] = Math.atan2(-parity * a[4 * k + j], a[4 * k + k])
      abc[k] = Math.atan2(-parity * a[4 * j + i], a[4 * i + i])
    }
    return this.set(abc[0], abc[1], abc[2], order, notify)
  }
  setFromQuaternion(q, order = this.order, notify = true) {
    return this.setFromRotationMatrix(rotation.makeRotationFromQuaternion(q), order, notify)
  }
  reorder(order) {
    return this.setFromQuaternion(auxQuat.setFromEuler(this), order)
  }
}
const abc = new Float64Array(3)
export class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.change = empty
    this.set(x, y, z, w)
  }
  get x() {
    return this._x
  }
  set x(v) {
    this._x = v
    this.change()
  }
  get y() {
    return this._y
  }
  set y(v) {
    this._y = v
    this.change()
  }
  get z() {
    return this._z
  }
  set z(v) {
    this._z = v
    this.change()
  }
  get w() {
    return this._w
  }
  set w(v) {
    this._w = v
    this.change()
  }
  set(x, y, z, w, notify = true) {
    this._x = x
    this._y = y
    this._z = z
    this._w = w
    if (notify) this.change()
    return this
  }
  toArray(a = [], i = 0) {
    a[i] = this.x
    a[i + 1] = this.y
    a[i + 2] = this.z
    a[i + 3] = this.w
    return a
  }
  fromArray(a, i = 0) {
    return this.set(a[i], a[i + 1], a[i + 2], a[i + 3])
  }
  clone() {
    return new Quat().copy(this)
  }
  copy(q) {
    return this.set(q.x, q.y, q.z, q.w)
  }
  identity() {
    return this.set(0, 0, 0, 1)
  }
  dot(b) {
    return this.x * b.x + this.y * b.y + this.z * b.z + this.w * b.w
  }
  normalize() {
    const mag = Math.sqrt(this.dot(this))
    return mag ? this.set(this.x / mag, this.y / mag, this.z / mag, this.w / mag) : this.identity()
  }
  conjugate() {
    return this.set(-this.x, -this.y, -this.z, this.w)
  }
  invert() {
    const m = this.dot(this)
    return m ? this.set(-this.x / m, -this.y / m, -this.z / m, this.w / m) : this.identity()
  }
  setFromAxisAngle(axis, theta) {
    const k = Math.sin(0.5 * theta)
    return this.set(k * axis.x, k * axis.y, k * axis.z, Math.cos(0.5 * theta))
  }
  setFromEuler(e, notify = true) {
    const x = e.x * 0.5,
      y = e.y * 0.5,
      z = e.z * 0.5
    const cx = Math.cos(x),
      cy = Math.cos(y),
      cz = Math.cos(z)
    const sx = Math.sin(x),
      sy = Math.sin(y),
      sz = Math.sin(z)
    const order = e.order
    const ix = order.indexOf('X'),
      iy = order.indexOf('Y'),
      iz = order.indexOf('Z')
    const even = (ix + 1) % 3 === iy
    return this.set(
      sx * cy * cz + (iy < iz ? 1 : -1) * cx * sy * sz,
      cx * sy * cz + (iz < ix ? 1 : -1) * sx * cy * sz,
      cx * cy * sz + (ix < iy ? 1 : -1) * sx * sy * cz,
      cx * cy * cz + (even ? -1 : 1) * sx * sy * sz,
      notify,
    )
  }
  setFromRotationMatrix(m) {
    // Find the component with the largest squared magnitude. Using it as
    // denominator also works at half turns and at the identity.
    const a = m.elements,
      sum = a[0] + a[5] + a[10]
    if (sum > 0) {
      const root = Math.sqrt(1 + sum),
        s = 0.5 / root
      return this.set(s * (a[6] - a[9]), s * (a[8] - a[2]), s * (a[1] - a[4]), 0.5 * root)
    }
    const i = a[0] >= a[5] && a[0] >= a[10] ? 0 : a[5] >= a[10] ? 1 : 2
    const j = (i + 1) % 3,
      k = (i + 2) % 3
    const root = Math.sqrt(1 + 2 * a[5 * i] - sum),
      s = 0.5 / root
    abc[i] = root * 0.5
    abc[j] = s * (a[4 * j + i] + a[4 * i + j])
    abc[k] = s * (a[4 * k + i] + a[4 * i + k])
    return this.set(abc[0], abc[1], abc[2], s * (a[4 * j + k] - a[4 * k + j]))
  }
  setFromUnitVectors(a, b) {
    const w = 1 + a.dot(b)
    if (w < 1e-8) {
      if (Math.abs(a.x) > 0.7) return this.set(-a.y, a.x, 0, 0, false).normalize()
      return this.set(0, -a.z, a.y, 0, false).normalize()
    }
    return this.set(
      a.y * b.z - a.z * b.y,
      a.z * b.x - a.x * b.z,
      a.x * b.y - a.y * b.x,
      w,
      false,
    ).normalize()
  }
  multiplyQuaternions(a, b) {
    return this.set(
      a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    )
  }
  multiply(q) {
    return this.multiplyQuaternions(this, q)
  }
  premultiply(q) {
    return this.multiplyQuaternions(q, this)
  }
  slerp(b, t) {
    return this.slerpQuaternions(this, b, t)
  }
  slerpQuaternions(a, b, t) {
    const dot = a.dot(b),
      d = Math.abs(dot)
    let u = 1 - t,
      v = t
    if (d < 0.99999) {
      const angle = Math.acos(d),
        denom = Math.sin(angle)
      u = Math.sin(u * angle) / denom
      v = Math.sin(t * angle) / denom
    }
    if (dot < 0) v = -v
    return this.set(
      u * a.x + v * b.x,
      u * a.y + v * b.y,
      u * a.z + v * b.z,
      u * a.w + v * b.w,
      false,
    ).normalize()
  }
  angleTo(q) {
    return 2 * Math.acos(Math.min(1, Math.abs(this.dot(q))))
  }
}
const auxQuat = new Quat()
const origin = new Vec3(),
  one = new Vec3(1, 1, 1)
const right = new Vec3(),
  up = new Vec3(),
  out = new Vec3()
const scratch = new Float64Array(32)
class Matrix {
  constructor(n) {
    this.size = n
    this.elements = new Float32Array(n * n)
    this.identity()
  }
  identity() {
    const n = this.size
    this.elements.fill(0)
    for (let i = 0; i < n; ++i) this.elements[i * n + i] = 1
    return this
  }
  set(...a) {
    const n = this.size
    for (let i = 0; i < n * n; ++i) this.elements[i] = a[(i % n) * n + Math.floor(i / n)]
    return this
  }
  fromArray(a, k = 0) {
    for (let i = 0; i < this.elements.length; ++i) this.elements[i] = a[i + k]
    return this
  }
  toArray(a = [], k = 0) {
    for (let i = 0; i < this.elements.length; ++i) a[i + k] = this.elements[i]
    return a
  }
  copy(m) {
    this.elements.set(m.elements)
    return this
  }
  clone() {
    return new this.constructor().copy(this)
  }
  transpose() {
    const n = this.size,
      a = this.elements
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const x = a[i * n + j]
        a[i * n + j] = a[j * n + i]
        a[j * n + i] = x
      }
    return this
  }
  multiplyMatrices(left, right) {
    const n = this.size,
      a = left.elements,
      b = right.elements
    for (let col = 0; col < n; col++)
      for (let row = 0; row < n; row++) {
        let total = 0
        for (let j = 0; j < n; j++) total += a[j * n + row] * b[col * n + j]
        scratch[col * n + row] = total
      }
    return this.fromArray(scratch)
  }
  multiply(q) {
    return this.multiplyMatrices(this, q)
  }
  premultiply(q) {
    return this.multiplyMatrices(q, this)
  }
  invert() {
    // Gauss-Jordan with partial pivoting on the transpose.
    const n = this.size,
      a = this.elements,
      w = n * 2
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        scratch[w * i + j] = a[n * i + j]
        scratch[w * i + n + j] = i === j ? 1 : 0
      }
    for (let col = 0; col < n; col++) {
      const row = col * w
      let best = row
      for (let i = row + w; i < w * n; i += w)
        if (Math.abs(scratch[i + col]) > Math.abs(scratch[best + col])) best = i
      if (!scratch[best + col]) {
        a.fill(0)
        return this
      }
      if (best !== row)
        for (let i = 0; i < w; i++) {
          const d = scratch[row + i]
          scratch[row + i] = scratch[best + i]
          scratch[best + i] = d
        }
      const scale = 1 / scratch[row + col]
      for (let j = col; j < w; j++) scratch[row + j] *= scale
      for (let i = 0; i < w * n; i += w)
        if (i !== row) {
          const d = scratch[i + col]
          if (d !== 0) for (let j = col; j < w; j++) scratch[i + j] -= scratch[row + j] * d
        }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) a[i * n + j] = scratch[i * w + n + j]
    return this
  }
}
export class Mat3 extends Matrix {
  constructor() {
    super(3)
  }
  setUvTransform(tx, ty, sx, sy, rotation, cx, cy) {
    const c = Math.cos(rotation),
      s = Math.sin(rotation)
    return this.set(
      sx * c,
      sx * s,
      tx + cx - sx * (c * cx + s * cy),
      -sy * s,
      sy * c,
      ty + cy - sy * (-s * cx + c * cy),
      0,
      0,
      1,
    )
  }
  setFromMatrix4(m) {
    const a = m.elements
    return this.set(a[0], a[4], a[8], a[1], a[5], a[9], a[2], a[6], a[10])
  }
  getNormalMatrix(m) {
    return this.setFromMatrix4(m).invert().transpose()
  }
}
export class Mat4 extends Matrix {
  constructor() {
    super(4)
  }
  setPosition(x, y, z) {
    const a = this.elements
    if (typeof x === 'object') {
      y = x.y
      z = x.z
      x = x.x
    }
    a[12] = x
    a[13] = y
    a[14] = z
    return this
  }
  makeTranslation(x, y, z) {
    return this.identity().setPosition(x, y, z)
  }
  makeScale(x, y, z) {
    this.identity()
    const a = this.elements
    a[0] = x
    a[5] = y
    a[10] = z
    return this
  }
  makeRotationAxis(axis, a) {
    return this.makeRotationFromQuaternion(auxQuat.setFromAxisAngle(axis, a))
  }
  makeRotationX(a) {
    const s = Math.sin(a),
      c = Math.cos(a)
    return this.set(1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1)
  }
  makeRotationY(a) {
    const s = Math.sin(a),
      c = Math.cos(a)
    return this.set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1)
  }
  makeRotationZ(a) {
    const s = Math.sin(a),
      c = Math.cos(a)
    return this.set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
  }
  makeRotationFromQuaternion(q) {
    return this.compose(origin, q, one)
  }
  makeRotationFromEuler(v) {
    return this.makeRotationFromQuaternion(auxQuat.setFromEuler(v))
  }
  compose(p, q, s) {
    const a = this.elements,
      { x, y, z, w } = q
    a[0] = (1 - 2 * (y * y + z * z)) * s.x
    a[4] = 2 * (x * y - z * w) * s.y
    a[8] = 2 * (x * z + y * w) * s.z
    a[1] = 2 * (x * y + z * w) * s.x
    a[5] = (1 - 2 * (x * x + z * z)) * s.y
    a[9] = 2 * (y * z - x * w) * s.z
    a[2] = 2 * (x * z - y * w) * s.x
    a[6] = 2 * (y * z + x * w) * s.y
    a[10] = (1 - 2 * (x * x + y * y)) * s.z
    a[3] = 0
    a[7] = 0
    a[11] = 0
    a[15] = 1
    return this.setPosition(p)
  }
  signedVolume() {
    const a = this.elements
    return (
      a[0] * (a[5] * a[10] - a[9] * a[6]) +
      a[1] * (a[8] * a[6] - a[4] * a[10]) +
      a[2] * (a[4] * a[9] - a[8] * a[5])
    )
  }
  decompose(p, q, s) {
    p.setFromMatrixPosition(this)
    s.setFromMatrixScale(this)
    if (this.signedVolume() < 0) s.x = -s.x
    basis.copy(this)
    if (!s.x || !s.y || !s.z) {
      q.identity()
      return this
    }
    for (let i = 0; i < 3; i++) {
      basis.elements[i] /= s.x
      basis.elements[4 + i] /= s.y
      basis.elements[8 + i] /= s.z
    }
    q.setFromRotationMatrix(basis)
    return this
  }
  extractRotation(m) {
    const a = this.elements,
      b = m.elements
    for (let i = 0; i < 12; i += 4) {
      const k = 1 / (Math.hypot(b[i], b[i + 1], b[i + 2]) || 1)
      a[i] = b[i] * k
      a[i + 1] = b[i + 1] * k
      a[i + 2] = b[i + 2] * k
      a[i + 3] = 0
    }
    a[12] = a[13] = a[14] = 0
    a[15] = 1
    return this
  }
  lookAt(eye, target, pole) {
    out.subVectors(eye, target).normalize()
    if (!out.lengthSq()) out.z = 1
    right.crossVectors(pole, out)
    if (right.lengthSq() < 1e-12) {
      if (Math.abs(out.y) > 0.999) right.set(1, 0, 0).addScaledVector(out, -out.x)
      else right.set(out.z, 0, -out.x)
    }
    right.normalize()
    up.crossVectors(out, right)
    return this.set(
      right.x,
      up.x,
      out.x,
      0,
      right.y,
      up.y,
      out.y,
      0,
      right.z,
      up.z,
      out.z,
      0,
      0,
      0,
      0,
      1,
    )
  }
  makePerspective(l, r, t, b, n, f) {
    const x = 1 / (r - l),
      y = 1 / (t - b),
      d = f === Infinity ? 0 : 1 / (f - n)
    return this.set(
      2 * n * x,
      0,
      (r + l) * x,
      0,
      0,
      2 * n * y,
      (t + b) * y,
      0,
      0,
      0,
      -1 - 2 * n * d,
      -2 * n * (1 + n * d),
      0,
      0,
      -1,
      0,
    )
  }
  makeOrthographic(l, r, t, b, n, f) {
    return this.set(
      2 / (r - l),
      0,
      0,
      -(r + l) / (r - l),
      0,
      2 / (t - b),
      0,
      -(t + b) / (t - b),
      0,
      0,
      -2 / (f - n),
      -(f + n) / (f - n),
      0,
      0,
      0,
      1,
    )
  }
}
const basis = new Mat4(),
  rotation = new Mat4()

export class Plane {
  constructor(normal = new Vec3(1, 0, 0), constant = 0) {
    this.normal = normal
    this.constant = constant
  }
  set(n, d) {
    this.normal.copy(n)
    this.constant = d
    return this
  }
  setFromNormalAndCoplanarPoint(n, p) {
    return this.set(n, -n.dot(p))
  }
  setComponents(x, y, z, d) {
    this.normal.set(x, y, z)
    this.constant = d
    return this
  }
  distanceToPoint(v) {
    return this.normal.dot(v) + this.constant
  }
  normalize() {
    const v = this.normal.length() || 1
    this.constant /= v
    this.normal.divideScalar(v)
    return this
  }
  applyMatrix4(m, n = new Mat3().getNormalMatrix(m)) {
    const point = out
      .copy(this.normal)
      .multiplyScalar(-this.constant / (this.normal.lengthSq() || 1))
      .applyMatrix4(m)
    return this.setFromNormalAndCoplanarPoint(this.normal.applyMatrix3(n).normalize(), point)
  }
}
export class Sphere {
  constructor(center = new Vec3(), radius = -1) {
    this.center = center
    this.radius = radius
  }
  set(c, r) {
    this.center.copy(c)
    this.radius = r
    return this
  }
  clone() {
    return new Sphere(this.center.clone(), this.radius)
  }
  containsPoint(p) {
    return this.radius >= 0 && this.center.distanceToSquared(p) <= this.radius * this.radius
  }
}
export class Box3 {
  constructor(min = new Vec3().setScalar(Infinity), max = new Vec3().setScalar(-Infinity)) {
    this.min = min
    this.max = max
  }
  set(min, max) {
    this.min.copy(min)
    this.max.copy(max)
    return this
  }
  makeEmpty() {
    this.min.setScalar(Infinity)
    this.max.setScalar(-Infinity)
    return this
  }
  isEmpty() {
    const a = this.min,
      b = this.max
    return a.x > b.x || a.y > b.y || a.z > b.z
  }
  copy(b) {
    return this.set(b.min, b.max)
  }
  clone() {
    return new Box3().copy(this)
  }
  setFromPoints(points) {
    this.makeEmpty()
    for (const p of points) this.expandByPoint(p)
    return this
  }
  setFromBufferAttribute(attr) {
    this.makeEmpty()
    for (let i = 0; i < attr.count; ++i) this.expandByPoint(out.fromBufferAttribute(attr, i))
    return this
  }
  expandByPoint(p) {
    this.min.min(p)
    this.max.max(p)
    return this
  }
  expandByScalar(s) {
    this.min.addScalar(-s)
    this.max.addScalar(s)
    return this
  }
  containsPoint(p) {
    const a = this.min,
      b = this.max
    return p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y && p.z >= a.z && p.z <= b.z
  }
  intersectsBox(b) {
    return (
      b.max.x >= this.min.x &&
      b.min.x <= this.max.x &&
      b.max.y >= this.min.y &&
      b.min.y <= this.max.y &&
      b.max.z >= this.min.z &&
      b.min.z <= this.max.z
    )
  }
  getCenter(p = new Vec3()) {
    return this.isEmpty() ? p.setScalar(0) : p.addVectors(this.min, this.max).multiplyScalar(0.5)
  }
  getSize(p = new Vec3()) {
    return this.isEmpty() ? p.setScalar(0) : p.subVectors(this.max, this.min)
  }
  getBoundingSphere(s = new Sphere()) {
    this.getCenter(s.center)
    s.radius = this.isEmpty() ? -1 : this.max.distanceTo(s.center)
    return s
  }
  union(b) {
    this.min.min(b.min)
    this.max.max(b.max)
    return this
  }
  applyMatrix4(m) {
    if (this.isEmpty()) return this
    const a = right.copy(this.min),
      b = up.copy(this.max)
    this.makeEmpty()
    for (let i = 0; i < 8; i++)
      this.expandByPoint(
        out.set(i & 1 ? a.x : b.x, i & 2 ? a.y : b.y, i & 4 ? a.z : b.z).applyMatrix4(m),
      )
    return this
  }
  setFromObject(root, precise = false) {
    this.makeEmpty()
    root.updateWorldMatrix(true, true)
    const part = new Box3(),
      matrix = new Mat4(),
      point = new Vec3()
    root.traverse(node => {
      const g = node.geometry,
        positions = g?.attributes?.position
      if (!positions) return
      if (!g.boundingBox) g.computeBoundingBox()
      const copies = node.instanceMatrix ? node.count : 1
      for (let i = 0; i < copies; i++) {
        if (node.instanceMatrix) {
          node.getMatrixAt(i, matrix)
          matrix.premultiply(node.matrixWorld)
        } else matrix.copy(node.matrixWorld)
        if (!precise) this.union(part.copy(g.boundingBox).applyMatrix4(matrix))
        else
          for (let j = 0; j < positions.count; j++)
            this.expandByPoint(point.fromBufferAttribute(positions, j).applyMatrix4(matrix))
      }
    })
    return this
  }
}
export class Frustum {
  constructor() {
    this.planes = Array.from({ length: 6 }, () => new Plane())
  }
  setFromProjectionMatrix(m) {
    const a = m.elements
    for (let i = 0; i < 6; i++) {
      const row = i >> 1,
        s = i % 2 ? -1 : 1
      this.planes[i]
        .setComponents(
          a[3] + s * a[row],
          a[7] + s * a[4 + row],
          a[11] + s * a[8 + row],
          a[15] + s * a[12 + row],
        )
        .normalize()
    }
    return this
  }
  containsPoint(p) {
    return this.planes.every(v => v.distanceToPoint(p) >= 0)
  }
  intersectsSphere(s) {
    return this.planes.every(p => p.distanceToPoint(s.center) >= -s.radius)
  }
  intersectsBox(b) {
    for (const p of this.planes) {
      const n = p.normal
      if (
        p.distanceToPoint(
          out.set(
            n.x >= 0 ? b.max.x : b.min.x,
            n.y >= 0 ? b.max.y : b.min.y,
            n.z >= 0 ? b.max.z : b.min.z,
          ),
        ) < 0
      )
        return false
    }
    return true
  }
}
export class Ray {
  constructor(origin = new Vec3(), direction = new Vec3(0, 0, -1)) {
    this.origin = origin
    this.direction = direction
  }
  set(p, d) {
    this.origin.copy(p)
    this.direction.copy(d)
    return this
  }
  copy(r) {
    return this.set(r.origin, r.direction)
  }
  at(t, p = new Vec3()) {
    return p.copy(this.origin).addScaledVector(this.direction, t)
  }
  applyMatrix4(m) {
    this.origin.applyMatrix4(m)
    this.direction.transformDirection(m)
    return this
  }
  intersectPlane(plane, p = new Vec3()) {
    const d = plane.normal.dot(this.direction),
      offset = plane.distanceToPoint(this.origin)
    if (d === 0) return offset === 0 ? p.copy(this.origin) : null
    const t = -offset / d
    return t < 0 ? null : this.at(t, p)
  }
  intersectBox(box, p = new Vec3()) {
    let first = -Infinity,
      last = Infinity
    for (let i = 0; i < 3; i++) {
      const a = box.min.getComponent(i),
        b = box.max.getComponent(i),
        origin = this.origin.getComponent(i),
        dir = this.direction.getComponent(i)
      if (!dir) {
        if (origin < a || origin > b) return null
        continue
      }
      const t = (a - origin) / dir,
        u = (b - origin) / dir
      first = Math.max(first, Math.min(t, u))
      last = Math.min(last, Math.max(t, u))
      if (first > last || last < 0) return null
    }
    return Number.isFinite(last) ? this.at(first < 0 ? last : first, p) : null
  }
  intersectTriangle(a, b, c, cull = false, point = new Vec3()) {
    const d = this.direction
    const e = side1.subVectors(b, a),
      f = side2.subVectors(c, a)
    const p = up.crossVectors(d, f),
      det = e.dot(p)
    if (cull ? det <= 0 : det === 0) return null
    const h = out.subVectors(this.origin, a),
      u = h.dot(p) / det
    if (u < 0 || u > 1) return null
    const q = right.crossVectors(h, e),
      v = d.dot(q) / det
    if (v < 0 || u + v > 1) return null
    const t = f.dot(q) / det
    return t < 0 ? null : this.at(t, point)
  }
}
const side1 = new Vec3(),
  side2 = new Vec3()
