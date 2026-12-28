import type { VM } from '@veyra-lang/veyra'
import type { Scene, Position, SceneNode, CameraShot } from './scene.mjs'
export interface GameView {
  vm: VM
  level: Scene
  objects: SceneNode[]
}
export interface StageViewOptions {
  label?: string
  quality?: number
  software?: boolean
  onLost?: () => void
}
export class StageView {
  constructor(host: HTMLElement, options?: StageViewOptions)
  readonly canvas?: HTMLCanvasElement | null
  readonly path: 'WebGL 2' | 'Canvas 2D' | 'Canvas axonometric'
  readonly mode: '3d' | '2d'
  zoom: number
  setup(game: GameView): void
  /** Change a model clip in this view until setup. Pass null to show the bind pose. */
  setClip(id: string, settings: import('./assets/index.mjs').ModelClip | null): void
  render(options?: {
    editing?: boolean
    selection?: number
    grid?: boolean
    follow?: boolean
    time?: number
  }): void
  snapshot(options?: { editing?: boolean; follow?: boolean; time?: number }): Promise<Blob>
  /** Element-relative CSS pixels. A miss returns -1. */
  pick(x: number, y: number): number
  point(x: number, y: number, height?: number): Position | null
  project(x: number, y: number, z?: number): { x: number; y: number }
  recenter(point?: Position): void
  orbit(dx: number, dy: number): void
  capture(mode?: CameraShot['mode']): CameraShot
  home(saved?: boolean): void
  dispose(): void
}
