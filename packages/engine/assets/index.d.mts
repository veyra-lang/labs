export interface AssetPoint {
  x: number
  y: number
  z: number
  clone(): AssetPoint
  toArray(): number[]
  distanceTo(point: Pick<AssetPoint, 'x' | 'y' | 'z'>): number
}

export interface SceneAsset {
  id: string
  name: string
  kind: 'glb' | 'png'
  bytes: number
  data: string
}
export interface ClipInfo {
  readonly index: number
  readonly name: string
  readonly duration: number
  readonly channels: number
}
export interface ModelClip {
  /** Zero-based clip index in the embedded GLB. */
  index: number
  mode?: 'loop' | 'once' | 'pingpong' | 'pose'
  /** Playback multiplier, 0.1 through 4. */
  speed?: number
  /** Start offset or held time in seconds. */
  offset?: number
  /** Player-only alternatives for grounded motion or flight. */
  moving?: number
  airborne?: number
  /** Turn the player in the direction of travel. */
  face?: boolean
}
export interface ActorState {
  grounded?: boolean | number
  vx?: number
  vz?: number
}
export interface AssetInfo {
  readonly kind: SceneAsset['kind']
  readonly bytes: number
  readonly packedBytes: number
  readonly width: number
  readonly height: number
  readonly depth: number
  readonly pixels: number
  readonly images: number
  readonly vertices: number
  readonly triangles: number
  readonly parts: number
  readonly materials: number
  readonly geometryBytes: number
  readonly clips: readonly ClipInfo[]
  readonly skins: number
  readonly joints: number
  readonly poseNodes: number
  readonly poseBytes: number
}
export const assetLimits: Readonly<{
  files: number
  fileBytes: number
  sourceBytes: number
  packedBytes: number
  sceneBytes: number
  imageEdge: number
  pixels: number
  nodes: number
  views: number
  accessors: number
  materials: number
  primitives: number
  vertices: number
  triangles: number
  sceneVertices: number
  sceneTriangles: number
  draws: number
  clips: number
  clipSeconds: number
  tracks: number
  keyframes: number
  skins: number
  joints: number
  scenePoses: number
  poseVertices: number
  poseTriangles: number
  poseNodes: number
  poseTracks: number
}>
export class AssetError extends Error {
  constructor(message: string)
}
export function importAsset(
  input: ArrayBuffer | Uint8Array,
  options?: { id?: string; name?: string },
): SceneAsset
export function readAssets(
  input?: unknown,
  nodes?: ReadonlyArray<{ asset?: string; kind?: string; clip?: ModelClip }>,
): SceneAsset[]
export function assetBytes(input: SceneAsset): Uint8Array
export function assetInfo(input: SceneAsset): AssetInfo

export interface SpriteData {
  kind: 'png'
  width: number
  height: number
  depth: 0
  area: number
  pixels: Uint8Array
}
export interface MeshData {
  kind: 'glb'
  width: number
  height: number
  depth: number
  pixels: number
  images: number
  vertices: number
  triangles: number
  materials: number
  geometryBytes: number
  clips?: readonly ClipInfo[]
  skins?: number
  joints?: number
  poseNodes?: number
  poseBytes?: number
  bounds: { min: AssetPoint; max: AssetPoint }
  parts: Array<{
    attrs: Record<string, Float32Array>
    order: Uint16Array | Uint32Array
    colorSize: number
    paint: object
  }>
}
export function decodeAsset(input: SceneAsset): MeshData | SpriteData
export interface ModelPose {
  readonly parts: MeshData['parts']
  readonly bounds: MeshData['bounds']
  readonly index: number
  readonly seconds: number
  seek(index: number, seconds: number): boolean
  rest(): boolean
}
export interface ModelFrame {
  index: number
  seconds: number
  yaw: number
}
export function createPose(model: MeshData): ModelPose
export function remapClip(settings: ModelClip, before: AssetInfo, after: AssetInfo): ModelClip
export function modelFrame(
  info: AssetInfo,
  settings: ModelClip,
  tick: number,
  state?: ActorState,
): ModelFrame
export function frozenClip(
  info: AssetInfo,
  settings: ModelClip,
  tick: number,
  state?: ActorState,
): ModelClip
