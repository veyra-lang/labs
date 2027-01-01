import type { VM } from '@veyra-lang/veyra'
import type {
  Frame,
  GameEvent,
  GameProject,
  GameResult,
  GameState,
  Readout,
} from '../play/index.mjs'

export interface Snapshot {
  readonly values: number[]
  readonly memory: Uint8Array | null
}
export interface SimulationOptions {
  /** Work units per call. A runaway loop stops with an error. Default 50,000,000. */
  fuel?: number
}
/** One instance of the compiled rules, stepped by integer commands. */
export class Simulation {
  constructor(
    project: GameProject,
    program: WebAssembly.Module | Uint8Array<ArrayBuffer>,
    options?: SimulationOptions,
  )
  readonly project: GameProject
  readonly vm: VM
  readonly tick: number
  readonly seconds: number
  readonly result: GameResult
  readonly state: GameState
  readonly values: Readout[]
  readonly events: GameEvent[]
  /** Eight hexadecimal digits over every state and buffer of the program. */
  readonly hash: string
  reset(): void
  /** Returns false once the game has ended. */
  step(command?: number): boolean
  /** Shapes of a 2D project, ready for the painter. */
  frame(): Frame
  snapshot(): Snapshot
  restore(snapshot: Snapshot): void
}
export function stateHash(vm: VM): string

export interface ViewContext {
  canvas: HTMLCanvasElement
  project: GameProject
  sim: Simulation
  /** True while `shot` or `record` takes frames. */
  capture: boolean
  reducedMotion: boolean
}
export interface ViewFrame {
  sim: Simulation
  /** Read arrays from here on every frame. A restart creates a new instance. */
  vm: VM
  project: GameProject
  tick: number
  /** Position between the last tick and the next, from 0 to 1. */
  alpha: number
  /** Seconds. Use this clock for all motion so that recordings repeat. */
  time: number
  result: GameResult
  events: GameEvent[]
}
export interface View {
  draw(frame: ViewFrame): void
  resize?(width: number, height: number, pixelRatio: number): void
  /** Called ahead of every tick. Keep the old pose here to smooth motion. */
  before?(sim: Simulation): void
  reset?(sim: Simulation): void
  point?(clientX: number, clientY: number): { u: number; v: number } | null
  dispose?(): void
}
/** The value of `import game from 'veyra:game'`. */
export interface CompiledGame {
  project: GameProject
  wasm: string | Uint8Array<ArrayBuffer>
  fuel?: number
  pointer?: boolean
  live?: boolean
}
export interface App {
  readonly sim: Simulation
  readonly mode: 'ready' | 'run' | 'paused' | 'won' | 'lost' | 'error'
  start(): void
  pause(): void
  reset(): void
  draw(): void
  recording(): {
    commands: [number, number][]
    tick: number
    outcome: GameResult
    hash: string
    state: GameState
  }
  dispose(): void
}
export function paintView(context: ViewContext): View
export function startGame(
  game: CompiledGame,
  options?: { view?: (context: ViewContext) => View; root?: HTMLElement },
): App
