import type { GameProject, Frame, Shape } from '../play/index.mjs'

export interface PaintOptions {
  /** Language for labels written as English|Русский. Defaults to English. */
  language?: string
  /** Outside the project rectangle. */
  letterbox?: string
  /** Combined cap on backing pixels for the live canvas. */
  maxPixels?: number
  reducedMotion?: boolean
}
export interface GameCamera {
  /** Centre in project coordinates. */
  x?: number
  y?: number
  /** 1 fits the entire project. */
  zoom?: number
}
export interface PaintView {
  language?: string
  camera?: GameCamera
  /** A clockwise quarter-turn. Input and snapshots keep canonical world coordinates. */
  rotate?: boolean
  /** A graphic id, scene object id or an individual emitted shape. */
  selected?: string | { id: string; index?: number } | null
  /** Follow the project grid (32 units if absent), or supply a custom interval. */
  grid?: number | boolean
}
export interface PaintBox {
  /** Project origin and size in CSS pixels relative to the canvas. */
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly scale: number
  readonly dpr: number
  readonly rotate: boolean
}
export interface GamePoint {
  x: number
  y: number
  /** Normalised pointer coordinates for encodeInput. */
  u: number
  v: number
  inside: boolean
}
export interface Painter {
  readonly box: PaintBox
  draw(frame: Frame, view?: PaintView): PaintBox
  /** Supply CSS dimensions, or call with no arguments to restore automatic sizing. */
  resize(width?: number, height?: number, dpr?: number): PaintBox
  setProject(project: GameProject): void
  point(clientX: number, clientY: number, clamp?: boolean): GamePoint | null
  screen(worldX: number, worldY: number): { x: number; y: number }
  /** Use objectsOnly to pick through unattached graphics, such as a laser or HUD. */
  pick(clientX: number, clientY: number, options?: { objectsOnly?: boolean }): Shape | null
  /** Full project, no selection, grid or letterboxing. */
  snapshot(options?: { scale?: number }): Promise<Blob>
  dispose(): void
}

export function createPainter(
  canvas: HTMLCanvasElement,
  project: GameProject,
  options?: PaintOptions,
): Painter
/** The original nine Glass chambers, numbered from one. Default chamber 7. */
export function glassProject(chamber?: number): GameProject
/** A verified input tape for the corresponding unchanged chamber. */
export function glassRun(chamber?: number): Int32Array
