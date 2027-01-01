import type { VM } from '@veyra-lang/veyra'

/** A place on the ground plan in world units. */
export type Point = readonly [x: number, z: number]
export interface NavLimits {
  /** Width times depth of the largest grid. */
  cells: number
  /** Flow fields that exist at the same time. */
  fields: number
  /** Moving obstacles. */
  blockers: number
  /** Points of one path. */
  points: number
}
export const navLimits: Readonly<NavLimits>
/** The capacities of `createNav`. */
export const readyNavLimits: Readonly<NavLimits>
export const navKernel: string
/** The Veyra kernel with your capacities, followed by your own rules. */
export function navSource(logic?: string, limits?: Partial<NavLimits>): string

export interface GridOptions {
  /** Cells along X and Z, 64 by default. */
  width?: number
  depth?: number
  /** Edge of a cell in world units, 1 by default. */
  size?: number
  /** World position of the corner with the lowest X and Z. */
  x?: number
  z?: number
  /**
   * When a path may step diagonally: never, only past two open corners, past
   * one wall, or always. `open` is the default.
   */
  diagonal?: 'never' | 'open' | 'one' | 'always'
  /** Straighten paths. True by default. */
  smooth?: boolean
  /** Cells to search around a start or goal that lies in a wall. */
  reach?: number
}
export interface GroundBox {
  /** Centre and full size as [x, y, z], as for a physics box. */
  position: readonly [number, number, number]
  size: readonly [number, number, number]
  /** Only turns around Y are accepted. */
  rotation?: readonly [number, number, number, number]
  yaw?: number
}
export interface BuildOptions {
  boxes?: readonly GroundBox[]
  /** One height per cell, row by row along X. `null` is a hole. */
  heights?: ArrayLike<number | null>
  /** Highest step between two cells, 0.5 by default. */
  climb?: number
  /** Distance that agents keep from walls, ledges and holes. */
  radius?: number
  /** Free height that agents need below a box, 2 by default. */
  headroom?: number
  /** Close everything that cannot be reached from this place. */
  keep?: Point
}
export interface Obstacle {
  position: Point
  /** A box, or a circle with `radius`. */
  size?: readonly [width: number, depth: number]
  radius?: number
  rotation?: readonly [number, number, number, number]
  yaw?: number
}
export interface NavPath {
  points: [x: number, z: number][]
  /** False if `approach` ended at the closest reachable cell. */
  reached: boolean
  /** Cost of the cheapest way over the grid. One plain cell costs 1. */
  cost: number
  /** Length of the finished path in world units. */
  length: number
  /** Cells that the search looked at. */
  visited: number
}
declare const saved: unique symbol
export interface NavSnapshot {
  readonly [saved]: true
}
export interface Nav {
  readonly vm: VM
  /** Zero-copy arrays with one entry per cell. */
  readonly cells: Readonly<{ weight: Int32Array; busy: Int32Array; floor: Float32Array }>
  readonly capacity: Readonly<NavLimits>
  readonly width: number
  readonly depth: number
  /** Grows with every change of the grid. */
  readonly version: number
  readonly overflow: boolean
  /** Eight hexadecimal digits over the complete state. */
  readonly hash: string
  reset(options?: GridOptions): void
  /** The cell at a place, or -1 outside the grid. */
  cell(x: number, z: number): number
  centre(cell: number): [x: number, z: number]
  open(cell: number): boolean
  /** 0 is a wall, 1 plain ground, 64 the slowest ground. */
  set(cell: number, weight: number): void
  /** Give the open cells in a rectangle a weight. */
  weigh(area: { position: Point; size: Point; weight: number }): void
  /** Read rows of text. `#` is a wall and a digit a weight. */
  draw(rows: readonly string[], options?: Omit<GridOptions, 'width' | 'depth'>): void
  /** Make the grid from boxes and heights. Returns the number of open cells. */
  build(options: BuildOptions): number
  /** Is the straight line between two places free? */
  see(from: Point, to: Point): boolean
  /** The cheapest path, or null. */
  path(from: Point, to: Point): NavPath | null
  /** Like `path`, but without a way it leads to the closest reachable cell. */
  approach(from: Point, to: Point): NavPath | null
  block(obstacle: Obstacle): number
  move(id: number, position: Point, turn?: Pick<Obstacle, 'rotation' | 'yaw'>): boolean
  unblock(id: number): void
  /** Point a flow field at its goals. Returns the number of cells that reach one. */
  flow(field: number, goals: Iterable<Point>): number
  /** Renew a field if the grid changed. Returns true if it did. */
  refresh(field: number): boolean
  /** The way to walk from a place, and the cost that is left. */
  steer(field: number, position: Point): { direction: [x: number, z: number]; left: number }
  snapshot(): NavSnapshot
  restore(snapshot: NavSnapshot): void
}
/** Wrap a program that contains the kernel. It does not reset the grid. */
export function bindNav(vm: VM): Nav
/** A ready grid with `readyNavLimits`. Needs no compiler, also in a browser. */
export function createNav(options?: GridOptions): Nav
