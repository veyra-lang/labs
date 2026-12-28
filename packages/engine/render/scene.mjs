import { Vec2, Vec3, Euler, Quat, Mat4, RGB, Sphere } from './math.mjs'
import { Resource, Attribute, plane } from './geometry.mjs'
import { Flat, SpritePaint, LinePaint, PointPaint } from './paint.mjs'

const m = new Mat4(),
  inv = new Mat4(),
  q = new Quat(),
  p = new Vec3(),
  point = new Vec3()
const ex = new Vec3(1, 0, 0),
  ey = new Vec3(0, 1, 0),
  ez = new Vec3(0, 0, 1)
export class Layers {
  constructor() {
    this.mask = 1
  }
  set(i) {
    this.mask = 1 << i
  }
  enable(i) {
    this.mask |= 1 << i
  }
  disable(i) {
    this.mask &= ~(1 << i)
  }
  enableAll() {
    this.mask = -1
  }
  disableAll() {
    this.mask = 0
  }
  test(other) {
    return Boolean(this.mask & other.mask)
  }
  isEnabled(i) {
    return Boolean(this.mask & (1 << i))
  }
}
export class Node extends Resource {
  constructor() {
    super()
    this.name = ''
    this.parent = null
    this.children = []
    this.position = new Vec3()
    this.scale = new Vec3(1, 1, 1)
    this.rotation = new Euler()
    this.quaternion = new Quat()
    this.rotation.change = () => this.quaternion.setFromEuler(this.rotation, false)
    this.quaternion.change = () =>
      this.rotation.setFromQuaternion(this.quaternion, this.rotation.order, false)
    this.up = ey.clone()
    this.matrix = new Mat4()
    this.matrixWorld = new Mat4()
    this.matrixAutoUpdate = true
    this.visible = true
    this.userData = {}
    this.renderOrder = 0
    this.layers = new Layers()
    this.castShadow = false
    this.receiveShadow = false
    this.frustumCulled = true
  }
  add(...nodes) {
    for (const node of nodes) {
      if (!(node instanceof Node)) throw TypeError('Expected a Veyra scene node')
      for (let p = this; p; p = p.parent)
        if (p === node) throw Error('A scene node cannot contain itself')
      node.removeFromParent()
      node.parent = this
      this.children.push(node)
    }
    return this
  }
  remove(...nodes) {
    for (const node of nodes) {
      const i = this.children.indexOf(node)
      if (i >= 0) {
        this.children.splice(i, 1)
        node.parent = null
      }
    }
    return this
  }
  removeFromParent() {
    this.parent?.remove(this)
    return this
  }
  clear() {
    for (const n of this.children) n.parent = null
    this.children.length = 0
    return this
  }
  traverse(fn) {
    fn(this)
    for (const n of this.children) n.traverse(fn)
  }
  traverseVisible(fn) {
    if (!this.visible) return
    fn(this)
    for (const n of this.children) n.traverseVisible(fn)
  }
  getObjectByName(name) {
    if (this.name === name) return this
    for (const child of this.children) {
      const found = child.getObjectByName(name)
      if (found) return found
    }
  }
  updateMatrix() {
    this.matrix.compose(this.position, this.quaternion, this.scale)
    return this
  }
  updateMatrixWorld() {
    return this.updateWorldMatrix(false, true)
  }
  updateWorldMatrix(parents, children) {
    if (parents && this.parent) this.parent.updateWorldMatrix(true, false)
    if (this.matrixAutoUpdate) this.updateMatrix()
    if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix)
    else this.matrixWorld.copy(this.matrix)
    if (this.isCamera) this.matrixWorldInverse.copy(this.matrixWorld).invert()
    if (children) for (const child of this.children) child.updateWorldMatrix(false, true)
    return this
  }
  getWorldPosition(out = new Vec3()) {
    return out.setFromMatrixPosition(this.updateWorldMatrix(true, false).matrixWorld)
  }
  getWorldQuaternion(out = new Quat()) {
    this.updateWorldMatrix(true, false)
    return out.setFromRotationMatrix(m.extractRotation(this.matrixWorld)).normalize()
  }
  getWorldDirection(out = new Vec3()) {
    this.updateWorldMatrix(true, false)
    return out.set(0, 0, this.isCamera || this.light ? -1 : 1).transformDirection(this.matrixWorld)
  }
  localToWorld(v) {
    return v.applyMatrix4(this.updateWorldMatrix(true, false).matrixWorld)
  }
  worldToLocal(v) {
    return v.applyMatrix4(inv.copy(this.updateWorldMatrix(true, false).matrixWorld).invert())
  }
  lookAt(x, y, z) {
    if (typeof x === 'object') point.copy(x)
    else point.set(x, y, z)
    this.getWorldPosition(p)
    if (this.isCamera || this.light) m.lookAt(p, point, this.up)
    else m.lookAt(point, p, this.up)
    this.quaternion.setFromRotationMatrix(m)
    if (this.parent)
      this.quaternion.premultiply(
        q.setFromRotationMatrix(m.extractRotation(this.parent.matrixWorld)).invert(),
      )
    return this
  }
  setRotationFromMatrix(r) {
    this.quaternion.setFromRotationMatrix(r)
    return this
  }
  rotateOnAxis(axis, r) {
    this.quaternion.multiply(q.setFromAxisAngle(axis, r))
    return this
  }
  rotateX(theta) {
    return this.rotateOnAxis(ex, theta)
  }
  rotateY(theta) {
    return this.rotateOnAxis(ey, theta)
  }
  rotateZ(theta) {
    return this.rotateOnAxis(ez, theta)
  }
  translateOnAxis(axis, d) {
    this.position.addScaledVector(p.copy(axis).applyQuaternion(this.quaternion), d)
    return this
  }
  translateX(n) {
    return this.translateOnAxis(ex, n)
  }
  translateY(n) {
    return this.translateOnAxis(ey, n)
  }
  translateZ(n) {
    return this.translateOnAxis(ez, n)
  }
  applyMatrix4(change) {
    if (this.matrixAutoUpdate) this.updateMatrix()
    this.matrix.premultiply(change).decompose(this.position, this.quaternion, this.scale)
    return this
  }
  copy(node, recursive = true) {
    for (const key of [
      'name',
      'visible',
      'matrixAutoUpdate',
      'renderOrder',
      'castShadow',
      'receiveShadow',
      'frustumCulled',
    ])
      this[key] = node[key]
    this.layers.mask = node.layers.mask
    this.userData = { ...node.userData }
    for (const key of [
      'position',
      'rotation',
      'quaternion',
      'scale',
      'up',
      'matrix',
      'matrixWorld',
    ])
      this[key].copy(node[key])
    if (recursive) for (const child of node.children) this.add(child.clone())
    return this
  }
  clone(recursive = true) {
    return new this.constructor().copy(this, recursive)
  }
}
export class Group extends Node {}
export class Scene extends Group {
  constructor() {
    super()
    this.background = null
    this.fog = null
    this.environment = null
    this.overrideMaterial = null
  }
}
class Camera extends Node {
  constructor(near, far) {
    super()
    this.isCamera = true
    this.zoom = 1
    this.near = near
    this.far = far
    this.view = null
    this.matrixWorldInverse = new Mat4()
    this.projectionMatrix = new Mat4()
    this.projectionMatrixInverse = new Mat4()
  }
  setViewOffset(width, height, x, y, w, h) {
    if (this.isPerspectiveCamera) this.aspect = width / height
    this.view = { width, height, x, y, w, h }
    return this.updateProjectionMatrix()
  }
  clearViewOffset() {
    this.view = null
    return this.updateProjectionMatrix()
  }
  frame(l, r, t, b) {
    const v = this.view
    if (v) {
      const dx = (r - l) / v.width,
        dy = (t - b) / v.height
      l += v.x * dx
      r = l + v.w * dx
      t -= v.y * dy
      b = t - v.h * dy
    }
    if (this.isPerspectiveCamera)
      this.projectionMatrix.makePerspective(l, r, t, b, this.near, this.far)
    else this.projectionMatrix.makeOrthographic(l, r, t, b, this.near, this.far)
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert()
    return this
  }
  copy(node, recursive = true) {
    super.copy(node, recursive)
    for (const prop of ['near', 'far', 'zoom', 'fov', 'aspect', 'left', 'right', 'top', 'bottom'])
      if (prop in node) this[prop] = node[prop]
    this.view = node.view ? { ...node.view } : null
    this.projectionMatrix.copy(node.projectionMatrix)
    this.projectionMatrixInverse.copy(node.projectionMatrixInverse)
    this.matrixWorldInverse.copy(node.matrixWorldInverse)
    return this
  }
}
export class Perspective extends Camera {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    super(near, far)
    this.isPerspectiveCamera = true
    this.fov = fov
    this.aspect = aspect
    this.updateProjectionMatrix()
  }
  updateProjectionMatrix() {
    const y = (Math.tan((this.fov * Math.PI) / 360) * this.near) / this.zoom,
      x = y * this.aspect
    return this.frame(-x, x, y, -y)
  }
}
export class Orthographic extends Camera {
  constructor(left = -1, right = 1, top = 1, bottom = -1, near = 0.1, far = 2000) {
    super(near, far)
    this.isOrthographicCamera = true
    Object.assign(this, { left, right, top, bottom })
    this.updateProjectionMatrix()
  }
  updateProjectionMatrix() {
    const x = (this.left + this.right) / 2,
      y = (this.top + this.bottom) / 2
    const dx = ((this.right - this.left) / this.zoom) * 0.5,
      dy = ((this.top - this.bottom) / this.zoom) * 0.5
    return this.frame(x - dx, x + dx, y + dy, y - dy)
  }
}
export class Mesh extends Node {
  constructor(geometry, material = new Flat()) {
    super()
    this.geometry = geometry
    this.material = material
    this.mode = 4
    this.isMesh = true
    this.modelViewMatrix = new Mat4()
  }
  copy(node, recursive = true) {
    super.copy(node, recursive)
    this.material = Array.isArray(node.material) ? node.material.slice() : node.material
    this.geometry = node.geometry
    this.mode = node.mode
    return this
  }
}
export class Instances extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material)
    if (!Number.isSafeInteger(count) || count < 0) throw RangeError('Expected an instance capacity')
    this.isInstancedMesh = true
    this.capacity = count
    this.count = count
    this.instanceMatrix = new Attribute(new Float32Array(count * 16), 16)
    for (let i = 0; i < count * 16; i += 16) {
      const a = this.instanceMatrix.array
      a[i] = a[i + 5] = a[i + 10] = a[i + 15] = 1
    }
    this.instanceColor = null
    this.boundingSphere = null
  }
  get count() {
    return this._count
  }
  set count(v) {
    if (v < 0 || !Number.isInteger(v) || v > this.capacity)
      throw RangeError('Invalid number of instances')
    this._count = v
  }
  check(i) {
    if (i < 0 || !Number.isInteger(i) || i >= this.capacity)
      throw RangeError('Instance outside buffer')
  }
  setMatrixAt(i, mat) {
    this.check(i)
    mat.toArray(this.instanceMatrix.array, i * 16)
    this.boundingSphere = null
    return this
  }
  getMatrixAt(i, mat) {
    this.check(i)
    return mat.fromArray(this.instanceMatrix.array, i * 16)
  }
  setColorAt(i, colour) {
    this.check(i)
    if (!this.instanceColor)
      this.instanceColor = new Attribute(new Float32Array(this.capacity * 3).fill(1), 3)
    colour.toArray(this.instanceColor.array, i * 3)
    return this
  }
  getColorAt(i, colour) {
    this.check(i)
    return this.instanceColor
      ? colour.fromArray(this.instanceColor.array, i * 3)
      : colour.set(0xffffff)
  }
  clone(recursive = true) {
    const b = new Instances(this.geometry, this.material, this.capacity).copy(this, recursive)
    b.count = this.count
    b.instanceMatrix.array.set(this.instanceMatrix.array)
    b.instanceColor = this.instanceColor?.clone() ?? null
    return b
  }
  computeBoundingSphere() {
    const source = this.geometry.boundingSphere ?? this.geometry.computeBoundingSphere()
    const ball = (this.boundingSphere ??= new Sphere()),
      mid = ball.center.setScalar(0)
    for (let i = 0; i < this.count; i++)
      mid.add(p.copy(source.center).applyMatrix4(this.getMatrixAt(i, m)))
    if (this.count) mid.divideScalar(this.count)
    ball.radius = 0
    for (let i = 0; i < this.count; i++) {
      this.getMatrixAt(i, m)
      const d = p.copy(source.center).applyMatrix4(m).distanceTo(mid)
      const scale = p.setFromMatrixScale(m)
      ball.radius = Math.max(ball.radius, d + source.radius * Math.max(scale.x, scale.y, scale.z))
    }
    return ball
  }
  dispose() {
    super.dispose()
    this.instanceMatrix.dispose()
    this.instanceColor?.dispose()
  }
}
export class LineSegments extends Mesh {
  constructor(g, m = new LinePaint()) {
    super(g, m)
    this.mode = 1
    this.isLine = true
    this.isMesh = false
  }
}
export class Lines extends LineSegments {
  constructor(g, m) {
    super(g, m)
    this.mode = 3
  }
}
export class Points extends Mesh {
  constructor(g, m = new PointPaint()) {
    super(g, m)
    this.mode = 0
    this.isPoints = true
    this.isMesh = false
  }
}
let billboard
export class Sprite extends Mesh {
  constructor(m = new SpritePaint()) {
    super((billboard ??= plane()), m)
    this.center = new Vec2(0.5, 0.5)
    this.isSprite = true
    this.isMesh = false
    this.frustumCulled = false
  }
  copy(node, recursive = true) {
    super.copy(node, recursive)
    this.center.copy(node.center)
    return this
  }
}
class Light extends Node {
  constructor(kind, color = 0xffffff, intensity = 1) {
    super()
    this.light = kind
    this.color = new RGB(color)
    this.intensity = intensity
  }
}
export class Hemisphere extends Light {
  constructor(sky, ground = 0xffffff, intensity) {
    super('hemisphere', sky, intensity)
    this.groundColor = new RGB(ground)
    this.position.set(0, 1, 0)
  }
}
export class Ambient extends Light {
  constructor(...args) {
    super('ambient', ...args)
  }
}
export class PointLight extends Light {
  constructor(color, intensity, distance = 0, decay = 2) {
    super('point', color, intensity)
    this.distance = distance
    this.decay = decay
  }
}
export class Sun extends Light {
  constructor(color, intensity) {
    super('sun', color, intensity)
    this.position.set(0, 1, 0)
    this.target = new Node()
    this.shadow = {
      camera: new Orthographic(-5, 5, 5, -5, 0.25, 500),
      mapSize: new Vec2(1024, 1024),
      bias: 0,
      normalBias: 0,
      radius: 1,
      matrix: new Mat4(),
      map: null,
      autoUpdate: true,
      needsUpdate: false,
      dispose() {
        this.map?.dispose()
        this.map = null
      },
    }
  }
}
export class Fog {
  constructor(color, near = 1, far = 1000) {
    this.color = new RGB(color)
    this.near = near
    this.far = far
    this.density = 0
  }
}
export class FogExp2 extends Fog {
  constructor(color, density = 0.00025) {
    super(color)
    this.density = density
    this.exponential = true
  }
}
