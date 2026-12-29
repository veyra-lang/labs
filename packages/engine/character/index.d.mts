import type { VM, WasmModule } from '@veyra-lang/veyra'
import type { Scene, SceneNode, Position } from '../scene.mjs'
export type CharacterPose = 'idle' | 'walk' | 'run' | 'rise' | 'fall' | 'glide' | 'land' | 'low'
export type CourseName = 'post' | 'yard' | 'orchard' | 'crossing' | 'empty' | 'camera'
export interface CharacterSettings {
  height: number
  radius: number
  low: number
  step: number
  speed: number
  run: number
  jump: number
  gravity: number
  acceleration: number
  brake: number
  cruise: number
  sink: number
  crosswind: number
  yaw: number
  pitch: number
  distance: number
  padding: number
  spring: number
  fov: number
  avoid: boolean
}
export type Outfit = Record<
  'coat' | 'scarf' | 'cap' | 'skin' | 'hair' | 'boots' | 'wing',
  string
> & { style: 0 | 1 | 2 }
export type SiteStyle =
  | 'plain'
  | 'meadow'
  | 'deck'
  | 'ramp'
  | 'lodge'
  | 'mail'
  | 'cable'
  | 'beam'
  | 'arch'
  | 'post'
  | 'ring'
  | 'dawn'
  | 'wood'
  | 'kite'
  | 'cap'
  | 'bell'
  | 'tower'
export interface TerrainOptions {
  skin?: SiteStyle
  riseX?: number
  riseZ?: number
}
export interface CharacterProject {
  format: 'veyra.character.1'
  scene: Scene
  extras: Record<string, TerrainOptions>
  controls: CharacterSettings
  look: Outfit
  program: string
}
export interface CharacterNode extends SceneNode {
  source: number
  kindId: number
  parentId: number
  skin: SiteStyle
  riseX: number
  riseZ: number
}
export type CharacterDocument = CharacterProject | Scene | string
export type CompiledCharacter = VM | WasmModule | Uint8Array
export interface CharacterInput {
  /** Right and forward follow the orbit camera. Providing x or z selects world space. */
  right?: number
  forward?: number
  x?: number
  z?: number
  /** Deltas in radians per step. */
  turn?: number
  pitch?: number
  run?: boolean
  jump?: boolean
  glide?: boolean
  crouch?: boolean
  track?: boolean
  world?: boolean
}
export interface CharacterPoint extends Position {
  heading: number
  pose: CharacterPose
  grounded: boolean
}
export interface CameraPose extends Position {
  target: Position
  obstacle: string | null
  distance: number
  fov: number
}
export type InputSegment = [
  ticks: number,
  right: number,
  forward: number,
  turn: number,
  pitch: number,
  mask: number,
]
export interface CharacterTake {
  format: 'veyra.character.take.1'
  project: CharacterProject
  segments: InputSegment[]
}
export const characterFormat: 'veyra.character.1'
export const characterHz: 120
export const buttons: Readonly<{ jump: 1; run: 2; crouch: 4; glide: 8; track: 16; world: 32 }>
export const characterKernel: string
export const startingRules: string
export const poses: ReadonlyArray<CharacterPose>
export const palettes: ReadonlyArray<Readonly<Outfit>>
export const defaultLook: Readonly<Outfit>
export const defaultOptions: Readonly<CharacterSettings>
export const knobs: Readonly<
  Record<
    Exclude<keyof CharacterSettings, 'avoid'>,
    readonly [minimum: number, maximum: number, step: number, defaultValue: number]
  >
>
export type CharacterState = Readonly<
  Record<
    | 'px'
    | 'py'
    | 'pz'
    | 'vx'
    | 'vy'
    | 'vz'
    | 'heading'
    | 'tick'
    | 'support'
    | 'speedNow'
    | 'impulse'
    | 'freeGravity'
    | 'wingLift'
    | 'stepsOff'
    | 'bodyHeight'
    | 'stature'
    | 'radius'
    | 'lowHeight'
    | 'strideHeight'
    | 'jumps'
    | 'glides'
    | 'deaths'
    | 'collected'
    | 'goalCount'
    | 'destination'
    | 'checkpoint'
    | 'victory'
    | 'message'
    | 'messageId'
    | 'messageTime'
    | 'nodeCount'
    | 'solidCount'
    | 'triggerCount'
    | 'poseCode'
    | 'previousPose'
    | 'poseAge'
    | 'wingAmount'
    | 'strideAmount'
    | 'pelvis'
    | 'phase'
    | 'lowAmount'
    | 'lean'
    | 'bank'
    | 'blink'
    | 'shoulderYaw'
    | 'lifted'
    | 'birdX'
    | 'birdY'
    | 'birdZ'
    | 'birdYaw'
    | 'birdWing'
    | 'beaconX'
    | 'beaconY'
    | 'beaconZ'
    | 'routeCount'
    | 'routeLeft'
    | 'routeChanges'
    | 'routeLength'
    | 'aimX'
    | 'aimY'
    | 'aimZ'
    | 'lensX'
    | 'lensY'
    | 'lensZ'
    | 'lensHit'
    | 'lensSafe'
    | 'lensTravel'
    | 'lensAngle'
    | 'lensSwing'
    | 'boomLength'
    | 'orbitYaw'
    | 'orbitTilt'
    | 'speed'
    | 'jumpSpeed'
    | 'gravity'
    | 'flightSpeed'
    | 'drift'
    | 'breeze'
    | 'wishSpeed'
    | 'playerId',
    number
  >
> &
  Readonly<
    Record<
      | 'wingOpen'
      | 'grounded'
      | 'crouched'
      | 'squeezed'
      | 'waitForPilot'
      | 'routeClipped'
      | 'routeFailed'
      | 'capacityHit'
      | 'lensAvoid',
      boolean
    >
  >
type Columns<K extends string, T> = Readonly<Record<K, T>>
export interface CharacterArrays {
  readonly item: Columns<
    | 'x'
    | 'y'
    | 'z'
    | 'u'
    | 'v'
    | 'w'
    | 'dx'
    | 'dy'
    | 'dz'
    | 'width'
    | 'height'
    | 'depth'
    | 'gradeX'
    | 'gradeZ'
    | 'travel'
    | 'duration'
    | 'phase'
    | 'force',
    Float32Array
  > &
    Columns<
      | 'kind'
      | 'parent'
      | 'channel'
      | 'source'
      | 'axis'
      | 'keyStart'
      | 'keyCount'
      | 'repeatMode'
      | 'enabled'
      | 'active',
      Int32Array
    >
  readonly leg: Columns<
    | 'footY'
    | 'footZ'
    | 'angle'
    | 'kneeY'
    | 'kneeZ'
    | 'ground'
    | 'elbowX'
    | 'elbowY'
    | 'elbowZ'
    | 'handX'
    | 'handY'
    | 'handZ',
    Float32Array
  >
  readonly ribbon: Columns<'x' | 'y' | 'z' | 'lastX' | 'lastY' | 'lastZ', Float32Array>
  readonly waypoint: Columns<'x' | 'y' | 'z' | 'score' | 'estimate', Float32Array> &
    Columns<'previous' | 'closed', Int32Array>
  readonly route: Int32Array
  readonly moving: Uint8Array
  readonly solid: Int32Array
  readonly trigger: Int32Array
}
export interface CharacterAPI {
  readonly memory: { readonly buffer: ArrayBuffer }
  resetPilot(): 0 | 1
  advance(x: number, z: number, yaw: number, tilt: number, buttons: number): void
  warp(x: number, y: number, z: number, heading: number): void
  floorAt(x: number, z: number, ceiling: number): number
  surfaceY(item: number, x: number, z: number): number
  room(x: number, y: number, z: number, height: number): 0 | 1
  capsuleHits(id: number, x: number, y: number, z: number, height: number, radius: number): 0 | 1
  visibility(
    x: number,
    y: number,
    z: number,
    tx: number,
    ty: number,
    tz: number,
    margin: number,
  ): number
  plotRoute(x: number, y: number, z: number, tx: number, ty: number, tz: number): number
  showPose(id: number): void
  cameraInput(frame: number): number
  orbit(
    yaw: number,
    tilt: number,
    distance: number,
    padding: number,
    spring: number,
    avoid: boolean,
  ): void
}
export interface CharacterController {
  readonly project: CharacterProject
  readonly nodes: readonly CharacterNode[]
  readonly module: WasmModule
  readonly api: CharacterAPI
  readonly s: CharacterState
  readonly state: CharacterState
  readonly a: CharacterArrays
  readonly pose: CharacterPose
  readonly truncated: boolean
  readonly memory: number
  step(input?: CharacterInput): CharacterState
  point(): CharacterPoint
  showPose(mode: CharacterPose): void
  floorAt(x: number, z: number, ceiling: number): number
  camera(): CameraPose
  route(): Position[]
  preview(
    input?: CharacterInput | ((frame: number, state: CharacterState) => CharacterInput),
    count?: number,
    stride?: number,
  ): CharacterPoint[]
  recording(): CharacterTake
  restart(): CharacterController
}
export function characterOptions(input?: Partial<CharacterSettings>): CharacterSettings
export function characterCommand(input?: CharacterInput): [number, number, number, number, number]
export function sampleCharacter(name?: CourseName): CharacterProject
export function readCharacter(input: unknown): CharacterProject
export function toStudio(input: CharacterDocument): Scene
export function characterNodes(input: CharacterProject): CharacterNode[]
export function readRecording(input: unknown): CharacterTake & { length: number }
export function createCharacter(
  scene?: CharacterDocument,
  controls?: Partial<CharacterSettings>,
): CharacterController
export function bindCharacter(
  program: CompiledCharacter,
  scene?: CharacterDocument,
): CharacterController
export function replayCharacter(
  take: CharacterTake,
  options?: { module?: CompiledCharacter; until?: number },
): CharacterController
export function standaloneCharacter(input?: CharacterDocument | CharacterTake): string
export function characterSource(rules?: string): string
