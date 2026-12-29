import type { Position } from '../scene.mjs'
import type {
  CharacterController,
  CharacterDocument,
  CharacterInput,
  CharacterPoint,
  CharacterSettings,
  Outfit,
} from './index.mjs'
export interface CharacterFrame {
  mode?: 'play' | 'chase' | 'overview' | 'portrait' | 'inspection'
  time?: number
  yaw?: number
  pitch?: number
  distance?: number
  shiftX?: number
  shiftY?: number
  selected?: number
  ghost?: { x: number; z: number } | null
  prediction?: CharacterPoint[]
  guide?: boolean
  showLens?: boolean
  look?: Outfit
}
export interface CharacterView {
  readonly controller: CharacterController
  readonly orbit: Position & { yaw: number; pitch: number; distance: number }
  readonly time: number
  draw(options?: CharacterFrame): void
  setController(controller: CharacterController): void
  frame(): void
  mood(name: 'morning' | 'dusk' | 'midnight'): void
  pick(x: number, y: number): number
  planePoint(x: number, y: number, height?: number): Position | null
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean }
  dispose(): void
}
export interface CharacterInputDevice {
  enabled: boolean
  readonly stick: [number, number]
  read(): CharacterInput
  reset(): void
  set(code: string, down: boolean): void
  dispose(): void
}
export interface CharacterApplication {
  readonly view: CharacterView
  readonly input: CharacterInputDevice | null
  readonly controller: CharacterController
  readonly paused: boolean
  pause(): void
  resume(): void
  restart(): void
  redraw(): void
  replace(controller: CharacterController): void
  dispose(): void
}
export interface MountOptions {
  quality?: 'auto' | 'sharp' | 'fast' | 'capture'
  scene?: CharacterDocument
  controls?: Partial<CharacterSettings>
  controller?: CharacterController
  low?: boolean
  readInput?: (controller: CharacterController) => CharacterInput | null
  frame?: (controller: CharacterController, view: CharacterView, elapsed: number) => CharacterFrame
  onStep?: (controller: CharacterController, input: CharacterInput) => void
  onError?: (error: unknown) => void
}
export function characterView(
  canvas: HTMLCanvasElement,
  rig: CharacterController,
  options?: Pick<MountOptions, 'low' | 'quality'>,
): CharacterView
export function characterInput(canvas: HTMLCanvasElement): CharacterInputDevice
export function mountCharacter(
  canvas: HTMLCanvasElement,
  options?: MountOptions,
): CharacterApplication
