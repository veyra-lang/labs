import type { VM, WasmModule } from '@veyra-lang/veyra'

export const islandKernel: string
export function islandSource(logic?: string): string
export const brushes: Readonly<{
  grass: 0
  path: 1
  river: 2
  flowers: 3
  lemon: 4
  cypress: 5
  olive: 6
  stone: 7
  planter: 8
  erase: 9
}>
export const dimensions: Readonly<{
  columns: 48
  rows: 40
  spacing: 0.68
  heightsX: 97
  heightsZ: 81
  maxHomes: 36
  maxBridges: 16
  maxUndo: 47
}>
export type IslandBrush = keyof typeof brushes
export type IslandCell = readonly [u: number, v: number]
export type IslandStyle = 0 | 1 | 2 | 3
type Columns<K extends string, T> = Readonly<Record<K, T>>
export interface IslandArrays {
  readonly soil: Columns<'height' | 'shore' | 'warmth' | 'lightY', Float32Array> &
    Columns<'tint', Int32Array>
  readonly house: Columns<
    'used' | 'u' | 'v' | 'w' | 'd' | 'wall' | 'roof' | 'style' | 'angle',
    Int32Array
  > &
    Columns<'floorY', Float32Array>
  readonly bridge: Columns<'used' | 'u' | 'v' | 'a' | 'b', Int32Array> &
    Columns<'sy' | 'ey', Float32Array>
  readonly part: Columns<'kind' | 'color' | 'owner', Int32Array> &
    Columns<'x' | 'y' | 'z' | 'sx' | 'sy' | 'sz' | 'yaw' | 'pitch' | 'roll', Float32Array>
  readonly ink: Uint8Array
  readonly busy: Int32Array
  readonly pathAt: Int32Array
  readonly snapshotWords: Int32Array
  readonly snapshotPaint: Uint8Array
  readonly undoWords: Int32Array
  readonly undoPaint: Uint8Array
  readonly trail: Int32Array
  readonly cameFrom: Int32Array
  readonly pending: Int32Array
}
export type IslandState = Columns<
  | 'revision'
  | 'changes'
  | 'depth'
  | 'cursor'
  | 'tip'
  | 'selected'
  | 'problem'
  | 'sunHour'
  | 'roundSeed'
  | 'homes'
  | 'spans'
  | 'selectionX'
  | 'selectionZ',
  number
> &
  Columns<
    | 'partCount'
    | 'fixedCount'
    | 'beaconY'
    | 'windX'
    | 'windY'
    | 'windZ'
    | 'anchorX'
    | 'anchorY'
    | 'anchorZ'
    | 'direction'
    | 'rightX'
    | 'rightZ'
    | 'modelOwner',
    number
  > &
  Columns<
    | 'visit'
    | 'elapsed'
    | 'playerX'
    | 'playerY'
    | 'playerZ'
    | 'playerYaw'
    | 'playerSpeed'
    | 'vertical'
    | 'pose'
    | 'catX'
    | 'catY'
    | 'catZ'
    | 'catYaw'
    | 'catSpeed'
    | 'catPose'
    | 'greet'
    | 'Bell'
    | 'mission'
    | 'waypoints'
    | 'nextPoint'
    | 'bearingX'
    | 'bearingZ',
    number
  > &
  Columns<'drawing' | 'overflow' | 'walking' | 'grounded' | 'lit' | 'blocked', boolean>

/** Raw WebAssembly entry points. Boolean results are 0 or 1. */
export interface IslandAPI {
  readonly memory: { readonly buffer: ArrayBuffer }
  village(): void
  emptyIsland(seed: number): void
  beginEdit(): void
  preview(): void
  cancelEdit(): void
  commit(): 0 | 1
  undo(): 0 | 1
  redo(): 0 | 1
  loadPlan(): 0 | 1
  writePlan(): void
  seal(): void
  column(x: number): number
  row(z: number): number
  center(u: number): number
  middle(v: number): number
  address(x: number, z: number): number
  tile(u: number, v: number): number
  isDry(u: number, v: number): 0 | 1
  coast(x: number, z: number): number
  bed(x: number, z: number): number
  ground(x: number, z: number): number
  surface(x: number, z: number): number
  houseX(id: number): number
  houseZ(id: number): number
  walls(id: number): number
  ridge(id: number): number
  lot(u: number, v: number, w: number, d: number, ignore: number): 0 | 1
  addHouse(u: number, v: number, w: number, d: number, style: IslandStyle): number
  resizeHouse(
    id: number,
    u: number,
    v: number,
    w: number,
    d: number,
    wall: number,
    roof: number,
    style: IslandStyle,
    angle: number,
  ): 0 | 1
  selectHouse(id: number): 0 | 1
  removeHouse(id: number): 0 | 1
  stroke(u: number, v: number, tool: number, radius: number): number
  paintLine(u: number, v: number, a: number, b: number, tool: number, radius: number): number
  canBridge(u: number, v: number, a: number, b: number): 0 | 1
  addBridge(u: number, v: number, a: number, b: number): number
  setSun(hours: number): void
  light(): number
  glow(): number
  gold(): number
  buildVillage(): number
  drawHouse(id: number): void
  drawBridge(id: number): void
  origin(x: number, y: number, z: number, yaw: number): void
  piece(
    kind: number,
    color: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    yaw: number,
    pitch: number,
    roll: number,
  ): void
  animate(time: number): number
  accessible(x: number, z: number): 0 | 1
  nearest(x: number, z: number): number
  planRoute(x: number, z: number, targetX: number, targetZ: number): number
  startWalk(): 0 | 1
  stopWalk(): void
  restartWalk(): void
  stepWalk(dx: number, dz: number, jump: boolean, sprint: boolean): void
  actionNear(): 0 | 1 | 2
  interact(): 0 | 1 | 2
}

export interface Island<Extension extends object = {}> {
  readonly api: IslandAPI & Extension
  readonly a: IslandArrays
  readonly s: IslandState
  readonly planBytes: number
  readonly memory: number
  readonly selected: number
  reset(): void
  clear(seed?: number): void
  home(u: number, v: number, width: number, depth: number, style?: IslandStyle): number
  stroke(tool: IslandBrush, from: IslandCell, to?: IslandCell, radius?: 0 | 1 | 2 | 3): number
  bridge(from: IslandCell, to: IslandCell): number
  undo(): boolean
  redo(): boolean
  save(): Uint8Array
  restore(bytes: Uint8Array): boolean
  edit<T>(callback: (api: IslandAPI & Extension) => T extends PromiseLike<unknown> ? never : T): T
}
export function bindIsland<Extension extends object = {}>(
  module: VM | WasmModule | Uint8Array,
): Island<Extension>
