import type { VM } from '@veyra-lang/veyra'
import type { Game, GameProject } from './play/index.mjs'
import type { Stage } from './runtime.mjs'
import type { Scene, StageEvent } from './scene.mjs'

export type SoundEffect =
  'jump' | 'land' | 'spark' | 'return' | 'spring' | 'click' | 'gate' | 'finish' | 'lock'
export type CueSetting = SoundEffect | { effect: SoundEffect; volume?: number }
export interface Sounds<Event extends string = string> {
  volume?: number
  stereo?: number
  distance?: number
  cues: Partial<Record<Event, CueSetting>>
}
export interface SoundCue {
  readonly event: string
  readonly effect: SoundEffect
  readonly serial: number
  readonly tick: number
  /** Absolute stereo sample frame on the simulation timeline. */
  readonly frame: number
  /** Signed PCM amplitude multipliers in the range 0 to 32768. */
  readonly left: number
  readonly right: number
}
export interface SoundOutput {
  resume?(): boolean | void | Promise<boolean | void>
  play(cue: SoundCue): void | Promise<void>
  clear?(): void | Promise<void>
  dispose?(): void | Promise<void>
}
export interface SoundOptions {
  sounds?: Sounds
  output?: SoundOutput
}
export interface SoundControl {
  volume: number
  readonly enabled: boolean
  readonly error: Error | null
  resume(): Promise<boolean>
  pause(): void
  dispose(): void
}
export interface AudioPlayer extends SoundControl {
  /** Move the silent cursor after reset, hot reload or a seek. */
  sync(vm: VM): void
  /** Call after a successful step in a custom host. */
  step(vm: VM): void
}
export const sampleRate: 24000
export const voiceLimit: 16
export const stageSounds: Readonly<Sounds<StageEvent>>
export const effects: readonly SoundEffect[]
export function connectAudio(game: Stage | Game, options?: SoundOptions): SoundControl
export function createAudio(project: Scene | GameProject, options?: SoundOptions): AudioPlayer
/** Keep the offline mixer usable with a server-only TypeScript library. */
type BrowserContext = typeof globalThis extends { BaseAudioContext: { prototype: infer Context } }
  ? Context
  : never
export function webAudio(context?: BrowserContext): SoundOutput
export function sampleAt(tick: number, hz: number): number
export function sample(effect: SoundEffect): Int16Array
export function renderPCM(cues: readonly SoundCue[], frames: number): Int16Array
export function audioBank(
  project: Scene | GameProject,
  base64: (data: Uint8Array) => string,
):
  | {
      rate: number
      player: number
      volume: number
      stereo: number
      distance: number
      bindings: ({ clip: number; volume: number } | null)[]
      clips: string[]
    }
  | undefined
