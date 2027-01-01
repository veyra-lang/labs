export type Kind =
  | 'group'
  | 'player'
  | 'floor'
  | 'light'
  | 'portal'
  | 'hazard'
  | 'pad'
  | 'flag'
  | 'switch'
  | 'door'
  | 'tree'
  | 'grass'
  | 'wall'
  | 'decor'
export type StageEvent =
  | 'JUMPED'
  | 'LANDED'
  | 'COLLECTED'
  | 'RESPAWNED'
  | 'LAUNCHED'
  | 'SAVED'
  | 'OPENED'
  | 'FINISHED'
  | 'LOCKED'
export interface Position {
  x: number
  y: number
  z: number
}
/** Degrees and positive scale in parent space. Scale first, then rotate about Z, Y, X. */
export interface NodeTransform {
  rotationX?: number
  rotationY?: number
  rotationZ?: number
  /** Uniform shorthand for scaleX, scaleY, scaleZ. */
  scale?: number
  scaleX?: number
  scaleY?: number
  scaleZ?: number
}
export interface SceneNode extends Position {
  transform?: NodeTransform
  /** Artwork fitting is independent of the node and its children. */
  asset?: string
  clip?: import('./assets/index.mjs').ModelClip
  rotationX?: number
  rotationY?: number
  rotationZ?: number
  scale?: number
  track?: import('./motion.mjs').MotionTrack
  kind: Kind
  id: string
  name: string
  parent: string | null
  width: number
  height: number
  depth: number
  color: string
  channel: number
  axis: 'none' | 'x' | 'y' | 'z'
  travel: number
  duration: number
  phase: number
  force: number
}
export interface EventRule {
  when: StageEvent
  source?: string | null
  do: 'award' | 'open' | 'launch' | 'speed' | 'gravity' | 'enable' | 'disable'
  value?: number
  target?: string | null
}
export interface CameraShot extends Position {
  mode: 'follow' | 'fixed'
  /** Degrees. Yaw from -180 to 180 and pitch from 8 to 85. */
  yaw: number
  pitch: number
  zoom: number
}
export interface Appearance {
  backdrop: 'classic' | 'plain' | 'transparent' | 'city' | 'draft'
  sky?: string
  horizon?: string
  sun?: string
  shade?: string
  surface?: string
  accent?: string
}
export interface Scene {
  shot?: CameraShot
  appearance?: Appearance
  format: 'veyra.scene.1'
  name: string
  mode: '3d' | '2d'
  /** Preserve depth motion in the document while running in the XY plane. */
  projection?: 'xy'
  theme: 'morning' | 'dusk' | 'midnight'
  fall: number
  speed: number
  jump: number
  gravity: number
  camera: number
  nodes: SceneNode[]
  assets?: import('./assets/index.mjs').SceneAsset[]
  script: string
  actions: EventRule[]
  sounds?: import('./audio.mjs').Sounds<StageEvent>
}
export const types: readonly Kind[]
/** Most nodes in one scene. */
export const limit: 4096
/** Bytes that the simulation of a scene may declare: 1 MiB, or 4 MiB above 512 nodes. */
export function sceneMemory(level: Scene): number
export const events: readonly (StageEvent | '')[]
export const controls: Readonly<{ left: 1; right: 2; up: 4; down: 8; jump: 16 }>
export const defaultRules: string
export const schema: 'veyra.scene.1'
export const stepRate: 120
export function node(kind: Kind, data?: Partial<Omit<SceneNode, 'kind'>>): SceneNode
export function readScene(input: unknown): Scene
export function withStageView(input: Scene | string, mode: Scene['mode']): Scene
export function hasDepthTransform(node: SceneNode): boolean
/** Column-major 3 by 3 world bases. Missing keys have identity orientation and scale. */
export function worldBases(level: Scene): Map<string, number[]>
export function worldVector(
  basis: readonly number[] | undefined,
  point: Pick<Position, 'x' | 'y'> & { z?: number },
): Position
export function localVector(
  basis: readonly number[] | undefined,
  point: Pick<Position, 'x' | 'y'> & { z?: number },
): Position
export function hasDepthMotion(node: SceneNode): boolean
export function scene(options: Partial<Scene> & { nodes: SceneNode[] }): Scene
export function ordered(level: Scene): SceneNode[]
/** Identifier of this object in user-written Veyra rules. */
export function objectRef(id: string): string
/** Recover the original object ID, checking the canonical spelling. */
export function objectRefId(reference: string): string
export function sceneSources(input: Scene): Array<{ name: string; source: string }>
export function actionSource(level: Scene): string
export function commandList(inputs: ArrayLike<number>, max?: number): [number, number][]
export function expandInputs(pairs: readonly (readonly [number, number])[]): Uint8Array
export function regression(
  inputs: ArrayLike<number>,
  state?: import('./runtime.mjs').PlayerState,
): string
export function standaloneProgram(
  input: Scene,
  inputs?: ArrayLike<number>,
  state?: import('./runtime.mjs').PlayerState,
): { source: string; entry: string }
export function standalone(
  input: Scene,
  inputs?: ArrayLike<number>,
  state?: import('./runtime.mjs').PlayerState,
): string
