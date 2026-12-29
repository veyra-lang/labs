/** Right-handed coordinates, metres, radians, column-major matrix storage. */
export type Numeric =
  | Float32Array
  | Uint8Array
  | Uint8ClampedArray
  | Uint16Array
  | Uint32Array
  | Int8Array
  | Int16Array
  | Int32Array
type Destination = Numeric | Float64Array | number[]
export interface XY {
  x: number
  y: number
}
export interface XYZ extends XY {
  z: number
}
export interface XYZW extends XYZ {
  w: number
}
export type Colour = RGB | string | number
export type ColourSpace = 'linear' | 'srgb'
export type Order = 'XYZ' | 'YZX' | 'ZXY' | 'ZYX' | 'XZY' | 'YXZ'
interface Components {
  fromArray(a: ArrayLike<number>, i?: number): this
  toArray(): number[]
  toArray<T extends Destination>(target: T, offset?: number): T
}
export class Vec2 {
  constructor(x?: number, y?: number)
  x: number
  y: number
  width: number
  height: number
  set(x: number, y: number): this
  setScalar(n: number): this
  copy(v: XY): this
  clone(): Vec2
  add(v: XY): this
  sub(v: XY): this
  multiplyScalar(k: number): this
  lengthSq(): number
  length(): number
  normalize(): this
  dot(v: XY): number
  lerp(v: XY, t: number): this
}
export interface Vec2 extends Components {}
export class Vec3 {
  constructor(x?: number, y?: number, z?: number)
  x: number
  y: number
  z: number
  set(x: number, y: number, z: number): this
  setScalar(k: number): this
  setX(x: number): this
  setY(y: number): this
  setZ(z: number): this
  getComponent(i: number): number
  setComponent(i: number, value: number): this
  copy(v: XYZ): this
  clone(): Vec3
  fromBufferAttribute(a: Attribute, i: number): this
  setFromMatrixPosition(m: Mat4): this
  setFromMatrixColumn(m: Mat4, i: number): this
  setFromMatrixScale(m: Mat4): this
  add(v: XYZ): this
  sub(v: XYZ): this
  multiply(v: XYZ): this
  addScalar(k: number): this
  multiplyScalar(k: number): this
  divideScalar(k: number): this
  addScaledVector(v: XYZ, n: number): this
  addVectors(a: XYZ, b: XYZ): this
  subVectors(a: XYZ, b: XYZ): this
  min(v: XYZ): this
  max(v: XYZ): this
  clamp(lo: XYZ, hi: XYZ): this
  floor(): this
  negate(): this
  dot(v: XYZ): number
  cross(v: XYZ): this
  crossVectors(a: XYZ, b: XYZ): this
  lengthSq(): number
  length(): number
  normalize(): this
  setLength(n: number): this
  reflect(normal: XYZ): this
  distanceToSquared(v: XYZ): number
  distanceTo(v: XYZ): number
  lerp(v: XYZ, t: number): this
  lerpVectors(a: XYZ, b: XYZ, t: number): this
  equals(v: XYZ): boolean
  applyQuaternion(q: Quat): this
  applyAxisAngle(a: XYZ, radians: number): this
  applyEuler(a: Euler): this
  applyMatrix4(m: Mat4): this
  applyMatrix3(m: Mat3): this
  transformDirection(m: Mat4): this
  project(c: Camera): this
  unproject(c: Camera): this
}
export interface Vec3 extends Components {}
export class Vec4 {
  constructor(x?: number, y?: number, z?: number, w?: number)
  x: number
  y: number
  z: number
  w: number
  set(x: number, y: number, z: number, w: number): this
  copy(v: XYZW): this
  clone(): Vec4
  dot(v: XYZW): number
  multiplyScalar(k: number): this
  applyMatrix4(m: Mat4): this
}
export interface Vec4 extends Components {}
export class RGB {
  constructor(value?: Colour)
  constructor(r: number, g: number, b: number)
  r: number
  g: number
  b: number
  set(value: Colour): this
  set(r: number, g: number, b: number): this
  setScalar(n: number): this
  setHex(value: number, space?: ColourSpace): this
  setStyle(value: string): this
  setRGB(r: number, g: number, b: number, space?: ColourSpace): this
  setHSL(h: number, s: number, l: number, space?: ColourSpace): this
  getHex(): number
  getHexString(): string
  convertSRGBToLinear(): this
  convertLinearToSRGB(): this
  copy(v: RGB): this
  clone(): RGB
  add(v: RGB): this
  multiply(v: RGB): this
  multiplyScalar(k: number): this
  lerp(v: RGB, t: number): this
}
export interface RGB extends Components {}
export class Euler {
  constructor(x?: number, y?: number, z?: number, order?: Order)
  x: number
  y: number
  z: number
  order: Order
  set(x: number, y: number, z: number, order?: Order): this
  copy(e: Euler): this
  clone(): Euler
  setFromRotationMatrix(m: Mat4, order?: Order): this
  setFromQuaternion(q: Quat, order?: Order): this
  reorder(order: Order): this
}
export class Quat {
  constructor(x?: number, y?: number, z?: number, w?: number)
  x: number
  y: number
  z: number
  w: number
  set(x: number, y: number, z: number, w: number): this
  copy(q: XYZW): this
  clone(): Quat
  dot(q: XYZW): number
  identity(): this
  normalize(): this
  conjugate(): this
  invert(): this
  setFromAxisAngle(axis: XYZ, angle: number): this
  setFromEuler(e: Euler): this
  setFromRotationMatrix(m: Mat4): this
  setFromUnitVectors(a: Vec3, b: Vec3): this
  multiplyQuaternions(a: Quat, b: Quat): this
  multiply(q: Quat): this
  premultiply(q: Quat): this
  slerp(to: Quat, t: number): this
  slerpQuaternions(a: Quat, b: Quat, t: number): this
  angleTo(q: Quat): number
}
export interface Quat extends Components {}
declare class Matrix {
  fromArray(a: ArrayLike<number>, i?: number): this
  toArray(): number[]
  toArray<T extends Destination>(target: T, offset?: number): T
  readonly elements: Float32Array
  readonly size: number
  identity(): this
  set(...values: number[]): this
  copy(m: this): this
  clone(): this
  transpose(): this
  invert(): this
  multiplyMatrices(a: this, b: this): this
  multiply(m: this): this
  premultiply(m: this): this
}

export class Mat3 extends Matrix {
  setUvTransform(
    tx: number,
    ty: number,
    sx: number,
    sy: number,
    radians: number,
    cx: number,
    cy: number,
  ): this
  setFromMatrix4(m: Mat4): this
  getNormalMatrix(m: Mat4): this
}
export class Mat4 extends Matrix {
  setPosition(x: number, y: number, z: number): this
  setPosition(p: XYZ): this
  makeTranslation(x: number, y: number, z: number): this
  makeTranslation(p: XYZ): this
  makeScale(x: number, y: number, z: number): this
  makeRotationX(r: number): this
  makeRotationY(r: number): this
  makeRotationZ(r: number): this
  makeRotationAxis(axis: XYZ, angle: number): this
  makeRotationFromQuaternion(q: Quat): this
  makeRotationFromEuler(e: Euler): this
  compose(position: XYZ, rotation: Quat, scale: XYZ): this
  decompose(position: Vec3, rotation: Quat, scale: Vec3): this
  signedVolume(): number
  extractRotation(m: Mat4): this
  lookAt(eye: XYZ, target: XYZ, up: XYZ): this
  makePerspective(l: number, r: number, t: number, b: number, n: number, f: number): this
  makeOrthographic(l: number, r: number, t: number, b: number, n: number, f: number): this
}
export class Plane {
  constructor(normal?: Vec3, constant?: number)
  normal: Vec3
  constant: number
  set(normal: Vec3, d: number): this
  setFromNormalAndCoplanarPoint(n: Vec3, p: Vec3): this
  setComponents(x: number, y: number, z: number, d: number): this
  distanceToPoint(v: XYZ): number
  normalize(): this
  applyMatrix4(m: Mat4, normal?: Mat3): this
}
export class Sphere {
  constructor(center?: Vec3, radius?: number)
  center: Vec3
  radius: number
  set(c: XYZ, r: number): this
  containsPoint(p: XYZ): boolean
  clone(): Sphere
}
export class Box3 {
  constructor(min?: Vec3, max?: Vec3)
  min: Vec3
  max: Vec3
  set(min: XYZ, max: XYZ): this
  makeEmpty(): this
  isEmpty(): boolean
  copy(b: Box3): this
  clone(): Box3
  setFromPoints(points: Iterable<XYZ>): this
  setFromBufferAttribute(data: Attribute): this
  setFromObject(node: Node, precise?: boolean): this
  expandByPoint(p: XYZ): this
  expandByScalar(v: number): this
  containsPoint(p: XYZ): boolean
  intersectsBox(b: Box3): boolean
  getCenter(result?: Vec3): Vec3
  getSize(result?: Vec3): Vec3
  getBoundingSphere(target?: Sphere): Sphere
  union(box: Box3): this
  applyMatrix4(m: Mat4): this
}
export class Frustum {
  planes: Plane[]
  setFromProjectionMatrix(m: Mat4): this
  containsPoint(p: XYZ): boolean
  intersectsSphere(s: Sphere): boolean
  intersectsBox(b: Box3): boolean
}
export class Ray {
  constructor(origin?: Vec3, direction?: Vec3)
  origin: Vec3
  direction: Vec3
  set(p: Vec3, d: Vec3): this
  copy(ray: Ray): this
  at(distance: number, target?: Vec3): Vec3
  applyMatrix4(m: Mat4): this
  intersectPlane(plane: Plane, out?: Vec3): Vec3 | null
  intersectBox(box: Box3, out?: Vec3): Vec3 | null
  intersectTriangle(a: Vec3, b: Vec3, c: Vec3, cull?: boolean, out?: Vec3): Vec3 | null
}

export const DynamicDrawUsage: number, StreamDrawUsage: number
export class Resource {
  readonly id: number
  readonly version: number
  set needsUpdate(value: boolean)
  listen(callback: (source: this) => void): this
  unlisten(callback: (source: this) => void): void
  dispose(): void
}
export class Attribute<T extends Numeric = Numeric> extends Resource {
  constructor(array: T, itemSize: number, normalized?: boolean)
  readonly count: number
  array: T
  itemSize: number
  normalized: boolean
  usage: number
  readonly stride: number
  readonly offset: number
  clearUpdateRanges(): this
  addUpdateRange(start: number, count: number): this
  setUsage(usage: number): this
  set(data: ArrayLike<number>, offset?: number): this
  getComponent(index: number, axis: number): number
  setComponent(index: number, axis: number, value: number): this
  getX(index: number): number
  getY(index: number): number
  getZ(index: number): number
  getW(index: number): number
  setX(index: number, x: number): this
  setY(index: number, y: number): this
  setZ(index: number, z: number): this
  setXY(index: number, x: number, y: number): this
  setXYZ(index: number, x: number, y: number, z: number): this
  setXYZW(index: number, x: number, y: number, z: number, w: number): this
  clone(): Attribute<T>
}
export class InstanceAttribute<T extends Numeric = Numeric> extends Attribute<T> {
  readonly divisor: 1
  clone(): InstanceAttribute<T>
}
export class InstanceBuffer<T extends Numeric = Numeric> extends Attribute<T> {
  constructor(array: T, stride?: number)
  field(size?: number, offset?: number, normalized?: boolean): InstanceAttribute<T>
  clone(): InstanceBuffer<T>
}
export class FloatAttribute extends Attribute<Float32Array> {
  constructor(array: ArrayLike<number>, itemSize: number, normalized?: boolean)
}
export type MeshData = {
  positions?: ArrayLike<number>
  normals?: ArrayLike<number>
  uv?: ArrayLike<number>
  colors?: ArrayLike<number>
  indices?: ArrayLike<number>
}
type IndexArray = Uint8Array | Uint16Array | Uint32Array
export interface DrawGroup {
  start: number
  count: number
  materialIndex: number
}
export class Geometry extends Resource {
  constructor(description?: MeshData)
  attributes: Record<string, Attribute>
  instanceCount?: number
  index: Attribute<IndexArray> | null
  groups: DrawGroup[]
  drawRange: { start: number; count: number }
  boundingBox: Box3 | null
  boundingSphere: Sphere | null
  userData: Record<string, unknown>
  addGroup(start: number, count: number, materialIndex?: number): this
  clearGroups(): this
  setDrawRange(start: number, count: number): this
  setAttribute(name: string, attr: Attribute): this
  getAttribute(name: string): Attribute | undefined
  hasAttribute(name: string): boolean
  deleteAttribute(name: string): this
  getIndex(): Attribute<IndexArray> | null
  setIndex(data: Iterable<number> | Attribute<IndexArray> | null): this
  setFromPoints(points: Array<XY | XYZ>): this
  computeBoundingBox(): Box3
  computeBoundingSphere(): Sphere
  computeVertexNormals(): this
  applyMatrix4(m: Mat4): this
  rotateX(a: number): this
  rotateY(a: number): this
  rotateZ(a: number): this
  translate(x: number, y: number, z: number): this
  scale(x: number, y: number, z: number): this
  center(): this
  clone(): Geometry
  toNonIndexed(): Geometry
}
export function plane(width?: number, height?: number, cols?: number, rows?: number): Geometry
export function box(
  w?: number,
  h?: number,
  d?: number,
  x?: number,
  y?: number,
  z?: number,
): Geometry
export function roundedBox(
  w?: number,
  h?: number,
  d?: number,
  segments?: number,
  radius?: number,
): Geometry
export function cylinder(
  top?: number,
  bottom?: number,
  height?: number,
  segments?: number,
  rows?: number,
  open?: boolean,
  start?: number,
  length?: number,
): Geometry
export function cone(
  radius?: number,
  height?: number,
  segments?: number,
  rows?: number,
  open?: boolean,
  start?: number,
  length?: number,
): Geometry
export function sphere(
  radius?: number,
  segments?: number,
  rings?: number,
  start?: number,
  length?: number,
  theta?: number,
  sweep?: number,
): Geometry
export function ring(
  inner?: number,
  outer?: number,
  segments?: number,
  bands?: number,
  start?: number,
  length?: number,
): Geometry
export function circle(
  radius?: number,
  segments?: number,
  start?: number,
  length?: number,
): Geometry
export function torus(
  radius?: number,
  tube?: number,
  radial?: number,
  tubular?: number,
  length?: number,
): Geometry
export function lathe(
  profile: Array<XY | [number, number]>,
  segments?: number,
  start?: number,
  length?: number,
): Geometry
export function tetrahedron(radius?: number, detail?: number): Geometry
export function octahedron(radius?: number, detail?: number): Geometry
export function icosahedron(radius?: number, detail?: number): Geometry
export function dodecahedron(radius?: number, detail?: number): Geometry
export function edges(geometry: Geometry | MeshData, threshold?: number): Geometry
export class Path2 {
  moveTo(x: number, y: number): this
  lineTo(x: number, y: number): this
  absarc(x: number, y: number, r: number, start: number, end: number, clockwise?: boolean): this
  closePath(): this
  getPoints(detail?: number): [number, number][]
}
export function extrude(
  path: Path2 | [number, number][],
  options?: {
    depth?: number
    bevelEnabled?: boolean
    bevelSize?: number
    bevelThickness?: number
    bevelSegments?: number
    curveSegments?: number
  },
): Geometry

type TextureType = 'float' | 'half' | 'byte' | 'uint'
type TextureFormat = 'red' | 'rg' | 'rgba' | 'depth'
type WrapMode = 'clamp' | 'repeat' | 'mirror'
type Filter =
  | 'linear'
  | 'nearest'
  | 'linear-mip-linear'
  | 'linear-mip-nearest'
  | 'nearest-mip-linear'
  | 'nearest-mip-nearest'
export class Texture extends Resource {
  constructor(
    data?: ArrayBufferView | null,
    width?: number,
    height?: number,
    format?: TextureFormat,
    type?: TextureType,
  )
  width: number
  height: number
  type: TextureType
  format: TextureFormat
  data: ArrayBufferView | null
  image: TexImageSource | null
  colorSpace: ColourSpace
  flipY: boolean
  premultiplyAlpha: boolean
  generateMipmaps: boolean
  minFilter: Filter
  magFilter: 'linear' | 'nearest'
  wrapS: WrapMode
  wrapT: WrapMode
  repeat: Vec2
  offset: Vec2
  center: Vec2
  rotation: number
  matrix: Mat3
  channel: number
  matrixAutoUpdate: boolean
  anisotropy: number
  layers: number
  owner: Target | null
  setSize(w: number, h: number): this
  updateMatrix(): this
  clone(): Texture
}
export class TextureArray extends Texture {
  constructor(
    data: ArrayBufferView,
    w: number,
    h: number,
    layers: number,
    format?: TextureFormat,
    type?: TextureType,
  )
}
export class Bitmap extends Texture {
  constructor(
    source: HTMLCanvasElement | OffscreenCanvas | HTMLVideoElement | HTMLImageElement | ImageBitmap,
  )
}
export class DepthTexture extends Texture {
  constructor(w: number, h: number, type?: 'uint' | 'float')
  compare: boolean
}
export class Target extends Resource {
  constructor(
    w: number,
    h: number,
    options?: Partial<
      Pick<
        Texture,
        | 'minFilter'
        | 'magFilter'
        | 'format'
        | 'type'
        | 'wrapS'
        | 'wrapT'
        | 'colorSpace'
        | 'generateMipmaps'
      >
    > & { depthBuffer?: boolean; depthTexture?: DepthTexture | null; samples?: number },
  )
  width: number
  height: number
  samples: number
  depthBuffer: boolean
  texture: Texture
  depthTexture: DepthTexture | null
  setSize(w: number, h: number): this
}
export type UniformValue =
  number | boolean | XY | XYZ | XYZW | RGB | Mat3 | Mat4 | Texture | number[] | Numeric
export type UniformMap = Record<string, UniformValue | { value: UniformValue | null }>
export interface Shader {
  vertex: string
  fragment: string
  uniforms: UniformMap
}
export interface PaintStyle {
  name: string
  side: 'both' | 'front' | 'back'
  shadowSide?: 'both' | 'front' | 'back'
  visible: boolean
  opacity: number
  transparent: boolean
  alphaTest: number
  depthTest: boolean
  depthWrite: boolean
  colorWrite: boolean
  blending: 'none' | 'alpha' | 'add' | 'multiply'
  fog: boolean
  flatShading: boolean
  vertexColors: boolean
  map: Texture | null
  roughnessMap?: Texture | null
  metalnessMap?: Texture | null
  aoMap?: Texture | null
  normalMap?: Texture | null
  emissiveMap?: Texture | null
  alphaMap?: Texture | null
  roughness: number
  metalness: number
  emissiveIntensity: number
  aoMapIntensity: number
  normalScale: Vec2
  polygonOffset?: boolean
  polygonOffsetUnits?: number
  polygonOffsetFactor?: number
  size: number
  sizeAttenuation: boolean
  rotation: number
  uniforms: UniformMap
  userData: Record<string, unknown>
  patch?: (shader: Shader) => Shader | void
}
export type PaintOptions = Partial<PaintStyle> & { color?: Colour; emissive?: Colour }
export interface Paint extends PaintStyle {}
export class Paint extends Resource {
  constructor(kind: string, options?: PaintOptions)
  readonly kind: string
  color: RGB
  emissive: RGB
  clone(): this
}
export class Flat extends Paint {
  constructor(options?: PaintOptions)
}
export class Diffuse extends Paint {
  constructor(options?: PaintOptions)
}
export class Standard extends Paint {
  constructor(options?: PaintOptions)
}
export class SpritePaint extends Paint {
  constructor(options?: PaintOptions)
}
export class LinePaint extends Paint {
  constructor(options?: PaintOptions)
}
export class PointPaint extends Paint {
  constructor(options?: PaintOptions)
}
export type ProgramOptions = PaintOptions & {
  vertexShader: string
  fragmentShader: string
  raw?: boolean
  defines?: Record<string, string | number>
}
export class Program extends Paint {
  constructor(options: ProgramOptions)
  vertexShader: string
  fragmentShader: string
  raw?: boolean
  defines?: Record<string, string | number>
}
export class Layers {
  mask: number
  set(i: number): void
  enable(i: number): void
  disable(i: number): void
  enableAll(): void
  disableAll(): void
  test(other: Layers): boolean
  isEnabled(i: number): boolean
}
export class Node extends Resource {
  name: string
  parent: Node | null
  children: Node[]
  position: Vec3
  scale: Vec3
  rotation: Euler
  quaternion: Quat
  up: Vec3
  matrix: Mat4
  matrixWorld: Mat4
  matrixAutoUpdate: boolean
  visible: boolean
  layers: Layers
  renderOrder: number
  userData: Record<string, unknown>
  castShadow: boolean
  receiveShadow: boolean
  frustumCulled: boolean
  add(...nodes: Node[]): this
  remove(...nodes: Node[]): this
  removeFromParent(): this
  clear(): this
  traverse(callback: (node: Node) => void): void
  traverseVisible(callback: (node: Node) => void): void
  getObjectByName(name: string): Node | undefined
  updateMatrix(): this
  updateMatrixWorld(): this
  updateWorldMatrix(parents: boolean, children: boolean): this
  getWorldPosition(out?: Vec3): Vec3
  getWorldQuaternion(out?: Quat): Quat
  getWorldDirection(out?: Vec3): Vec3
  localToWorld(point: Vec3): Vec3
  worldToLocal(point: Vec3): Vec3
  lookAt(point: XYZ): this
  lookAt(x: number, y: number, z: number): this
  setRotationFromMatrix(r: Mat4): this
  rotateOnAxis(axis: Vec3, radians: number): this
  rotateX(a: number): this
  rotateY(a: number): this
  rotateZ(a: number): this
  translateOnAxis(axis: Vec3, length: number): this
  translateX(x: number): this
  translateY(y: number): this
  translateZ(z: number): this
  applyMatrix4(change: Mat4): this
  copy(node: this, recursive?: boolean): this
  clone(recursive?: boolean): this
}
export class Group extends Node {}
export class Scene extends Group {
  background: RGB | null
  fog: Fog | FogExp2 | null
  overrideMaterial: Paint | null
}
declare class CameraBase extends Node {
  readonly isCamera: true
  zoom: number
  near: number
  far: number
  matrixWorldInverse: Mat4
  projectionMatrix: Mat4
  projectionMatrixInverse: Mat4
  setViewOffset(width: number, height: number, x: number, y: number, w: number, h: number): this
  clearViewOffset(): this
  updateProjectionMatrix(): this
}
export type Camera = Perspective | Orthographic
export class Perspective extends CameraBase {
  constructor(fov?: number, aspect?: number, near?: number, far?: number)
  readonly isPerspectiveCamera: true
  fov: number
  aspect: number
}
export class Orthographic extends CameraBase {
  constructor(
    left?: number,
    right?: number,
    top?: number,
    bottom?: number,
    near?: number,
    far?: number,
  )
  readonly isOrthographicCamera: true
  left: number
  right: number
  top: number
  bottom: number
}
type DrawHook = (
  renderer: Renderer,
  scene: Scene,
  camera: Camera,
  geometry: Geometry,
  material: Paint,
  group: DrawGroup | null,
) => void
export class Mesh<M extends Paint | Paint[] = Paint | Paint[]> extends Node {
  constructor(geometry: Geometry, material?: M)
  isMesh: boolean
  mode: number
  geometry: Geometry
  material: M
  modelViewMatrix: Mat4
  onBeforeRender?: DrawHook
  onAfterRender?: DrawHook
}
export class Instances<M extends Paint | Paint[] = Paint | Paint[]> extends Mesh<M> {
  constructor(geometry: Geometry, material: M, count: number)
  isInstancedMesh: true
  capacity: number
  count: number
  instanceMatrix: Attribute<Float32Array>
  instanceColor: Attribute<Float32Array> | null
  boundingSphere: Sphere | null
  computeBoundingSphere(): Sphere
  setMatrixAt(index: number, matrix: Mat4): this
  getMatrixAt(index: number, out: Mat4): Mat4
  setColorAt(index: number, color: RGB): this
  getColorAt(index: number, out: RGB): RGB
}
export class LineSegments extends Mesh {
  isLine: true
}
export class Lines extends LineSegments {}
export class Points extends Mesh {
  isPoints: true
}
export class Sprite extends Mesh<Paint> {
  constructor(material?: Paint)
  center: Vec2
  isSprite: true
}
declare class Light extends Node {
  color: RGB
  intensity: number
}
export class Ambient extends Light {
  constructor(colour?: Colour, intensity?: number)
}
export class Hemisphere extends Light {
  constructor(sky?: Colour, ground?: Colour, intensity?: number)
  groundColor: RGB
}
export class PointLight extends Light {
  constructor(color?: Colour, intensity?: number, distance?: number, decay?: number)
  distance: number
  decay: number
}
export interface Shadow {
  camera: Orthographic
  mapSize: Vec2
  bias: number
  normalBias: number
  radius: number
  matrix: Mat4
  map: Target | null
  autoUpdate: boolean
  needsUpdate: boolean
  dispose(): void
}
export class Sun extends Light {
  constructor(color?: Colour, intensity?: number)
  target: Node
  shadow: Shadow
}
export class Fog {
  constructor(color: Colour, near?: number, far?: number)
  color: RGB
  near: number
  far: number
  density: number
}
export class FogExp2 extends Fog {
  constructor(color: Colour, density?: number)
}
export type Hit = {
  distance: number
  point: Vec3
  object: Mesh
  instanceId?: number
  faceIndex: number
  face: { a: number; b: number; c: number; normal: Vec3; materialIndex: number }
  uv?: Vec2
  uv1?: Vec2
}
export class Raycaster {
  constructor(origin?: Vec3, direction?: Vec3, near?: number, far?: number)
  ray: Ray
  layers: Layers
  near: number
  far: number
  set(p: Vec3, d: Vec3): this
  setFromCamera(uv: XY, camera: Camera): this
  intersectObject(node: Node, recursive?: boolean, hits?: Hit[]): Hit[]
  intersectObjects(nodes: Node[], recursive?: boolean, hits?: Hit[]): Hit[]
}
export interface RendererOptions extends WebGLContextAttributes {
  canvas?: HTMLCanvasElement | OffscreenCanvas
  context?: WebGL2RenderingContext
  onLost?: (renderer: Renderer) => void
  onRestore?: (renderer: Renderer) => void
}
export interface FrameStatistics {
  calls: number
  triangles: number
  points: number
  lines: number
  shadowCalls: number
  shadowTriangles: number
  submitted: number
}
export class Renderer {
  constructor(options?: RendererOptions)
  readonly domElement: HTMLCanvasElement | OffscreenCanvas
  readonly lost: boolean
  autoClear: boolean
  autoClearColor: boolean
  autoClearDepth: boolean
  outputColorSpace: ColourSpace
  shadowMap: { enabled: boolean; autoUpdate: boolean; needsUpdate: boolean }
  info: {
    autoReset: boolean
    reset(): void
    memory: {
      buffers: number
      programs: number
      textures: number
      targets: number
      workspace: number
    }
    render: FrameStatistics
  }
  readonly capabilities: {
    maxTextureSize: number
    maxTextures: number
    maxSamples: number
    maxAnisotropy: number
    getMaxAnisotropy(): number
    halfFloat: boolean
    maxViewport: Int32Array
  }
  getContext(): WebGL2RenderingContext
  getSize(out?: Vec2): Vec2
  getDrawingBufferSize(out?: Vec2): Vec2
  setSize(w: number, h: number, updateStyle?: boolean): this
  getPixelRatio(): number
  setPixelRatio(value: number): this
  setClearColor(colour: Colour, alpha?: number): this
  getClearColor(out?: RGB): RGB
  setClearAlpha(alpha: number): this
  getClearAlpha(): number
  setRenderTarget(target?: Target | null): this
  getRenderTarget(): Target | null
  readRenderTargetPixels(
    target: Target | null,
    x: number,
    y: number,
    w: number,
    h: number,
    buffer: Uint8Array | Float32Array,
  ): void
  resetState(): void
  clear(colour?: boolean, depth?: boolean, stencil?: boolean): void
  clearDepth(): void
  render(scene: Scene, camera: Camera): void
  draw(scene: Scene, camera: Camera): void
  dispose(): void
  forceContextLoss(): void
  forceContextRestore(): void
}
export type DisplayMode = 'auto' | 'fast' | 'sharp' | 'capture'
export class DisplayQuality {
  constructor(options?: {
    gl?: WebGL2RenderingContext | null
    mode?: DisplayMode
    target?: number
    maxPixels?: number
    maxSide?: number
    minPixels?: number
  })
  readonly mode: DisplayMode
  readonly pressure: number
  readonly fps: number
  readonly shadows: 'full' | 'low' | 'off'
  readonly width: number
  readonly height: number
  readonly scale: number
  readonly dpr: number
  readonly cssWidth: number
  readonly cssHeight: number
  setMode(value: DisplayMode): this
  reset(): void
  pause(): void
  dispose(): void
  observe(intervalMs: number, drawMs: number, gpuMs?: number): number
  begin(nowMs: number, visible?: boolean): void
  end(): number
  resize(cssWidth: number, cssHeight: number, devicePixelRatio?: number): boolean
}

export * from './surface.mjs'
