import type { VM } from '@veyra-lang/veyra'
import type { SceneAsset } from '../assets/index.mjs'
import type { TickLoop, ClockOptions } from '../runtime.mjs'

export type Surface = 'plain' | 'paper' | 'slate' | 'water'
export type Finish = 'flat' | 'glass' | 'enamel' | 'metal' | 'stone' | 'glow'
export type Kind =
  'disc' | 'rect' | 'kite' | 'ring' | 'line' | 'sprite' | 'text' | 'polygon' | 'path'
export type Effect = 'burst' | 'ring' | 'spark' | 'trail' | 'pulse' | 'label'
export type GameResult = 'running' | 'won' | 'lost'
export type Touch = 'left' | 'right' | 'up' | 'down' | 'button' | 'none'
export type Binding = number | string | { read: string; scale?: number; offset?: number }
export type NumericKey =
  | 'x'
  | 'y'
  | 'x2'
  | 'y2'
  | 'width'
  | 'height'
  | 'radius'
  | 'angle'
  | 'alpha'
  | 'active'
  | 'tint'
  | 'value'
  | 'strokeWidth'
  | 'glow'
  | 'shadow'
export interface Module {
  name: string
  source: string
}
export interface Named {
  id: string
  label: string
}
export interface Parameter extends Named {
  type: 'int' | 'real'
  value: number
  min: number
  max: number
  step: number
}
export interface GameObject extends Named {
  tag: number
  x: number
  y: number
  width: number
  height: number
  radius: number
  angle: number
  value: number
}
export interface Action extends Named {
  keys: string[]
  touch: Touch
}
export interface Value extends Named {
  read: string
  digits: number
  unit: string
  hidden?: boolean
  axis?: 'x' | 'y'
  trace?: string
}
export interface Readout extends Named {
  value: number
  digits: number
  unit: string
}
export interface Graphic extends Named, Partial<Record<NumericKey, Binding>> {
  kind: Kind
  color: string
  finish: Finish
  field?: string
  limit?: number
  when?: { read: string; equals: number }
  stroke?: string
  palette?: string[]
  text?: string
  asset?: string
  sides?: number
  points?: number[]
}
export interface Shape extends Named, Record<Exclude<NumericKey, 'active'>, number> {
  kind: Kind
  index: number
  color: string
  finish: Finish
  text: string
  object?: string
  stroke?: string
  asset?: string
  sides?: number
  points?: number[]
}
export interface EventType extends Named {
  effect: Effect
  color: string
  duration: number
  count: number
  text?: string
}
export interface GameEvent extends EventType {
  tick: number
  serial: number
  seed: number
  age: number
  x: number
  y: number
  dx: number
  dy: number
  value: number
}
export interface GameProject {
  sounds?: import('../audio.mjs').Sounds
  format: 'veyra.game.1'
  name: string
  goal: string
  instructions: string
  width: number
  height: number
  hz: number
  portrait?: 'rotate' | 'fit'
  grid?: { size: number; x: number; y: number }
  surface: Surface
  background: string
  entry: { start: string; advance: string }
  source: string
  modules: Module[]
  parameters: Parameter[]
  actions: Action[]
  values: Value[]
  outcome?: { read: string; win: number; lose: number }
  objects: GameObject[]
  graphics: Graphic[]
  events: EventType[]
  assets: SceneAsset[]
}
export interface Frame {
  tick: number
  time: number
  width: number
  height: number
  surface: Surface
  background: string
  result: GameResult
  values: Readout[]
  graphics: Shape[]
  events: GameEvent[]
}
export interface GameState {
  tick: number
  won: boolean
  lost: boolean
  [key: string]: boolean | number
}
export interface GameInput {
  actions?: Iterable<string>
  pointer?: { x: number; y: number; down?: boolean } | null
}
export interface GameReplay {
  format: 'veyra.game-replay.1'
  project: GameProject
  commands: [number, number][]
  state: GameState
}
export type GameOptions = Pick<
  ClockOptions,
  'budget' | 'maxBytes' | 'maxHistory' | 'historyTicks' | 'commandLimit' | 'interval'
>

export const gameLimits: Readonly<
  Record<
    | 'modules'
    | 'source'
    | 'parameters'
    | 'objects'
    | 'actions'
    | 'values'
    | 'graphics'
    | 'items'
    | 'events'
    | 'messages'
    | 'commands'
    | 'bytes'
    | 'budget',
    number
  >
>
export function readGame(input: unknown): GameProject
export function encodeInput(
  project: { actions: ReadonlyArray<{ id: string }> },
  input?: GameInput,
): number
/** Identifier of this object in user-written Veyra rules. */
export function objectRef(id: string): string
/** Recover the original object ID, checking the canonical spelling. */
export function objectRefId(reference: string): string
export function gameSources(project: GameProject | string): Module[]
export function compactCommands(commands: ArrayLike<number>): [number, number][]
export function expandCommands(pairs: ReadonlyArray<readonly [number, number]>): Int32Array
export function gameTestSource(
  project: GameProject | string,
  inputs?: ArrayLike<number>,
  expectedState?: GameState,
): string
export function gameTestProgram(
  project: GameProject | string,
  inputs?: ArrayLike<number>,
  expectedState?: GameState,
): { source: string; entry: string }
export function readFrame(project: GameProject, vm: VM): Frame
export function arenaProject(): GameProject
export function arenaRun(): Int32Array

export class Game {
  constructor(input: GameProject | string, options?: GameOptions)
  readonly vm: VM
  readonly loop: TickLoop
  readonly project: GameProject
  readonly tick: number
  readonly state: GameState
  readonly result: GameResult
  readonly values: Readout[]
  readonly events: GameEvent[]
  frame(): Frame
  step(command?: number): boolean
  stepRecorded(): boolean
  seek(tick: number): number
  replace(source: string): void
  undoScript(): boolean
  reset(): void
  replay(): GameReplay
  testSource(): string
  static fromReplay(data: GameReplay): Game
  dispose(): void
}
