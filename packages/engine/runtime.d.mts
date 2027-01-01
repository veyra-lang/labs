import type { Source, VM, ReturnValue, LiveUndoInfo, LiveRollback } from '@veyra-lang/veyra'
import type { TraceOptions, TraceReport } from '@veyra-lang/veyra/trace'
import type { Scene, SceneNode, StageEvent } from './scene.mjs'
export interface ClockOptions {
  init?: string | null
  step?: string
  hz?: number
  byteInputs?: boolean
  budget?: number
  maxBytes?: number
  /** Default: 2 MiB, or 32 checkpoints of a large scene up to 32 MiB. */
  maxHistory?: number
  historyTicks?: number
  commandLimit?: number
  interval?: number
  probe?: (vm: VM) => void
  validate?: (vm: VM, fn: string, result: ReturnValue) => void
}
export class TickLoop {
  constructor(source: Source, options?: ClockOptions)
  readonly vm: VM
  readonly source: Source
  readonly tick: number
  readonly hz: number
  readonly earliest: number
  readonly latest: number
  readonly fraction: number
  readonly replayable: boolean
  readonly historyBytes: number
  readonly frameBytes: number
  readonly canUndo: boolean
  readonly undoInfo: LiveUndoInfo | null
  readonly lastRollback: LiveRollback | null
  reset(): void
  replace(source: Source): void
  undo(): boolean
  step(input?: number): ReturnValue
  advance(seconds: number, input?: number | ((tick: number) => number)): number
  /** Present one historical tick, preserving the rest of the recording. */
  stepRecorded(): boolean
  seek(tick: number): number
  commands(): Int32Array | Uint8Array
  inspect(
    input?: number,
    options?: Pick<TraceOptions, 'focus' | 'frames' | 'traceBytes' | 'line' | 'lineFile'>,
  ): TraceReport
  dispose(): void
}
export interface PlayerState {
  tick: number
  score: number
  lights: number
  required: number
  jumps: number
  falls: number
  playerX: number
  playerY: number
  playerZ: number
  vx: number
  vy: number
  vz: number
  grounded: boolean
  won: boolean
  ride: number
  home: number
  shield: number
  closed: boolean
}
export interface GameReplay {
  format: 'veyra.replay.1'
  scene: Scene
  commands: [number, number][]
  state: PlayerState
}
export class Stage {
  constructor(
    input: Scene | string,
    options?: Omit<ClockOptions, 'init' | 'step' | 'hz' | 'byteInputs' | 'validate'>,
  )
  readonly loop: TickLoop
  readonly vm: VM
  readonly level: Scene
  readonly objects: SceneNode[]
  readonly state: PlayerState
  readonly events: Array<{
    index: number
    kind: StageEvent
    tick: number
    object: number
    id?: string
  }>
  readonly won: boolean
  step(buttons?: number): boolean
  /** Present one historical tick, preserving the rest of the recording. */
  stepRecorded(): boolean
  seek(tick: number): number
  script(text: string): void
  undoScript(): boolean
  reset(): void
  testSource(): string
  replay(): GameReplay
  static fromReplay(data: GameReplay): Stage
  dispose(): void
}
