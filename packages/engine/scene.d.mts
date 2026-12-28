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
export interface SceneNode extends Position {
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
}
export const types: readonly Kind[]
export const limit: 512
export const events: readonly (StageEvent | '')[]
export const controls: Readonly<{ left: 1; right: 2; up: 4; down: 8; jump: 16 }>
export const defaultRules: string
export const schema: 'veyra.scene.1'
export const stepRate: 120
export function node(kind: Kind, data?: Partial<Omit<SceneNode, 'kind'>>): SceneNode
export function readScene(input: unknown): Scene
export function withStageView(input: Scene | string, mode: Scene['mode']): Scene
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
