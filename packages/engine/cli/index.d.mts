import type { Artifact, Options, VM } from '@veyra-lang/veyra'
import type { GameProject, GameResult, GameState } from '../play/index.mjs'
import type { Simulation } from '../app/index.mjs'

export interface LoadedGame {
  readonly dir: string
  readonly project: GameProject
  /** Work units per tick. */
  readonly fuel: number
  /** Limit for the memory of the rules, in bytes. */
  readonly memory: number
  /** Limit for the built page, in bytes. */
  readonly size: number
  readonly pointer: boolean
  readonly paths: ReadonlyMap<string, string>
}
export class ProjectError extends Error {
  file?: string
  line?: number
  column?: number
  excerpt?: string
  hint?: string
}
/** Read and validate a folder with game.json. Runs no code from it. */
export function loadProject(folder?: string): LoadedGame
export function compileGame(game: LoadedGame, options?: Options): Artifact
/** Compile a game and start it in Node, ready for step(). */
export function openGame(folder?: string | LoadedGame): Simulation

export interface PlayerSource {
  replay?: string
  bot?: string
  random?: boolean
  seed?: number
  /** Stop after this many ticks. */
  ticks?: number
}
export type NextCommand = (tick: number) => number | undefined
export interface Player {
  source: string
  seed?: number
  ticks: number
  replay?: Replay
  open(sim: Simulation, seed?: number): NextCommand
}
export interface Replay {
  format: 'veyra.app-replay.1'
  game: string
  hz: number
  outcome: GameResult
  tick: number
  hash: string
  state: GameState
  commands: [number, number][]
}
export interface Run {
  outcome: GameResult | 'error'
  ticks: number
  seconds: number
  hash: string
  state: GameState
  metrics: {
    values: Record<string, { min: number; max: number; last: number }>
    events: Record<string, number>
  }
  /** Milliseconds per tick. */
  timing: { total: number; mean: number; p95: number; max: number }
  timeline?: GameState[]
  error?: { message: string; tick: number; command?: number }
  tape: number[]
}
export function seeded(seed: number): () => number
export function selectPlayer(game: LoadedGame, source?: PlayerSource): Promise<Player>
export function drive(
  game: LoadedGame,
  sim: Simulation,
  next: NextCommand,
  options: { ticks: number; trace?: number },
): Run
export function readReplay(game: LoadedGame, path: string): Replay & { tape: Int32Array }
export function listReplays(game: LoadedGame): string[]
export function compareReplay(
  expected: Replay,
  run: Run,
): {
  ok: boolean
  changes: { key: string; expected: unknown; actual: unknown }[]
}

export interface BotContext {
  project: GameProject
  seed: number
  /** Numbers from 0 to 1. They repeat for the same seed. */
  random(): number
  /** input('left', 'jump', { x: 0.5, y: 0.5, down: true }) gives a command. */
  input(
    ...actions: (string | false | null | undefined | { x: number; y: number; down?: boolean })[]
  ): number
  sim: Simulation
  pointer: boolean
}
/** The default export of bot.mjs. */
export type CreateBot = (
  context: BotContext,
) => (frame: { tick: number; state: GameState; vm: VM; sim: Simulation }) => number

export interface PageSize {
  html: number
  gzip: number
  rules: number
  script: number
}
export function bundleGame(
  game: string | LoadedGame,
  options?: { live?: boolean; minify?: boolean },
): Promise<{
  game: LoadedGame
  html: string
  wasm: Uint8Array<ArrayBuffer>
  ms: number
  size: PageSize
}>
export function serveGame(
  folder: string,
  options?: { port?: number; log?: (event: Record<string, unknown>) => void },
): Promise<{ url: string; build(): Promise<void>; close(): Promise<void> }>

export interface PictureOptions extends PlayerSource {
  /** For example "1280x720". */
  size?: string
  out?: string
  browser?: string
  /** False hides the values and the card. */
  ui?: boolean
}
export function findBrowser(choice?: string): string
export function takeShots(
  folder: string,
  options?: PictureOptions & { at?: number[] },
): Promise<{
  ok: boolean
  source: string
  width: number
  height: number
  files: { file: string; tick: number; outcome: GameResult; hash: string }[]
  problems: string[]
}>
export function recordFilm(
  folder: string,
  options?: PictureOptions & {
    from?: number
    to?: number
    fps?: number
    /** Seconds to keep filming after the end. */
    hold?: number
    /** Keep numbered PNG pictures instead of an mp4. */
    frames?: boolean
    progress?: (done: number, total: number) => void
  },
): Promise<{
  ok: boolean
  source: string
  file: string
  kind: 'mp4' | 'frames'
  width: number
  height: number
  fps: number
  frames: number
  from: number
  to: number
  outcome: GameResult
  hash: string
  seconds: number
  problems: string[]
}>

export interface Check {
  ok: boolean
  error?: { message: string; hint?: string }
}
export interface RuleTest extends Check {
  title: string
  file?: string
  line?: number
}
export interface ReplayCheck extends Check {
  file: string
  ticks?: number
  outcome?: GameResult | 'error'
  hash?: string
  expected?: string
  updated?: boolean
  changes?: { key: string; expected: unknown; actual: unknown }[]
}
export function testRules(game: LoadedGame): RuleTest[]
export function verifyReplays(
  game: LoadedGame,
  bytes: Uint8Array<ArrayBuffer>,
  options?: { update?: boolean },
): ReplayCheck[]
export function verifyGame(
  folder: string,
  options?: { update?: boolean },
): Promise<{
  ok: boolean
  game: string
  rules: RuleTest[]
  tests: { ok: boolean; files: string[]; passed: number; failed: number; output?: string } | null
  replays: ReplayCheck[]
  size: PageSize & { ok: boolean; limit: number }
  seconds: number
}>

export const templates: Readonly<Record<'2d' | '3d', string>>
export function createGame(
  folder: string,
  options?: { template?: '2d' | '3d'; name?: string },
): Promise<{
  ok: true
  directory: string
  template: '2d' | '3d'
  name: string
  files: string[]
  replay: { file: string; outcome: GameResult; ticks: number; hash: string }
  seconds: number
}>
