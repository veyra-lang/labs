import type { Scene } from '../scene.mjs'
import type { GameReplay as SceneReplay } from '../runtime.mjs'
import type { Frame, GameProject, GameReplay } from '../play/index.mjs'
import type { ComparedField } from '../compare.mjs'

export const playtestLimits: Readonly<
  Record<
    'ticks' | 'history' | 'steps' | 'milliseconds' | 'radius' | 'offset' | 'probes' | 'fields',
    number
  >
>
export interface Budget {
  steps?: number
  milliseconds?: number
  signal?: { readonly aborted: boolean }
  progress?: (event: { done: number; total: number; steps: number }) => void
}
export interface Work {
  steps: number
  milliseconds: number
}
export interface StudyOptions extends Budget {
  field?: string
  step?: number
}
export interface InputWindow {
  action: string
  index: number
  /** One-based first active command. */
  press: number
  /** First inactive command, one beyond the last active command. */
  release: number
  first: number
  last: number
}
export interface TimingChange {
  action: string
  index: number
  pressBy?: number
  releaseBy?: number
}
export interface Measurement {
  id: string
  label: string
  digits?: number
  unit?: string
  hidden?: boolean
  axis?: 'x' | 'y'
  trace?: string
}
export interface Run {
  outcome: 'won' | 'lost' | 'open'
  tick: number
  state: Record<string, number | boolean>
}
export interface TimingPoint extends Required<TimingChange> {
  press: number
  release: number
}
export type PlayedPoint = TimingPoint & { invalid: null } & (
    Run | { outcome: 'error'; tick: number; error: string }
  )
export type Cell =
  PlayedPoint | (TimingPoint & { outcome: 'blocked'; invalid: 'outside' | 'empty' | 'adjacent' })
export interface Sensitivity {
  window: InputWindow
  tested: number
  changed: number
  example: PlayedPoint | null
  rank: number[]
}
export interface Scan {
  rows: Sensitivity[]
  total: number
  field: string
  step: number
  probes: number
  work: Work
}
export interface TimingGrid {
  window: InputWindow
  field: string
  step: number
  radius: number
  offsets: number[]
  cells: Cell[]
  work: Work
}
export interface TimingSweep {
  window: InputWindow
  hold: number
  first: number
  last: number
  tested: number
  wins: number
  spans: Array<{first:number; last:number; outcome:Run['outcome']}>
  complete: boolean
  work: Work
}
export interface Comparison {
  ticks: number
  before: Run
  after: Run
  tracks: ComparedField[]
  first: number | null
  input: number | null
  count: number
  changes: Uint8Array
  work: Work
}
export type Preview =
  | { type: 'game'; frame: Frame }
  | { type: 'stage'; state: Run['state']; items: Record<string, Float32Array | Int32Array> }
export interface Views {
  tick: number
  before: Preview
  after: Preview
  work: Work
}
export interface Capture {
  result: Run
  replay: SceneReplay | GameReplay
  test: string
  goal: string
  work: Work
}
export class Playtest {
  constructor(project: Scene | GameProject, commands: ArrayLike<number>, options?: Budget)
  readonly ticks: number
  readonly hz: number
  readonly actions: Array<{ id: string; label: string; count: number }>
  readonly fields: Measurement[]
  readonly original: Run
  window(action: string, index?: number): InputWindow
  commands(change?: TimingChange): Int32Array
  scan(options?: StudyOptions & { probes?: number }): Scan
  grid(action: string, index: number, options?: StudyOptions & { radius?: number }): TimingGrid
  /** Inclusive press ticks at the original hold length, grouped by outcome. */
  sweep(action:string,index?:number,options?:Budget & {first?:number;last?:number}):TimingSweep
  compare(change: TimingChange, options?: Budget & { fields?: readonly string[] }): Comparison
  views(change: TimingChange, tick: number, options?: Budget): Views
  capture(change: TimingChange, options?: Budget & { field?: string }): Capture
  dispose(): void
}
