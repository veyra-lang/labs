export declare const Pad: Readonly<{
  south: 1
  east: 2
  west: 4
  north: 8
  leftShoulder: 16
  rightShoulder: 32
  leftTrigger: 64
  rightTrigger: 128
  select: 256
  start: 512
  leftStick: 1024
  rightStick: 2048
  up: 4096
  down: 8192
  left: 16384
  right: 32768
}>
export interface GamepadOptions {
  /** Radial stick dead zone, 0 to 0.9. Defaults to 0.18. */
  deadzone?: number
  /** Trigger travel ignored at rest, 0 to 0.9. Defaults to 0.04. */
  triggerZone?: number
}
export interface GamepadSample {
  readonly mapping: string
  readonly connected?: boolean
  readonly axes: ArrayLike<number>
  readonly buttons: ArrayLike<{ readonly pressed?: boolean; readonly value?: number }>
}
export interface PadFrame {
  /** Both sticks use positive right and positive down. */
  readonly leftX: number
  readonly leftY: number
  readonly rightX: number
  readonly rightY: number
  readonly leftTrigger: number
  readonly rightTrigger: number
  readonly down: number
  readonly pressed: number
  readonly released: number
  /** One directional press from the D-pad or left stick. */
  readonly move: number
  readonly active: boolean
}
export declare class GamepadState {
  constructor(options?: GamepadOptions)
  deadzone: number
  triggerZone: number
  /** Process a standard controller snapshot and get that sample's edges. */
  sample(pad: GamepadSample | null | undefined): PadFrame
  /** Return current values plus unconsumed edges. Call once per simulation tick. */
  read(): PadFrame
  /** After a menu action, suppress held buttons until release. Analogue axes stay live. */
  consumeButtons(): void
  /** Clear all state. Pass true to ignore held inputs until the controls rest. */
  reset(waitForNeutral?: boolean): void
}
export type GamepadLoss = 'disconnected' | 'hidden' | 'blur' | 'unavailable'
export interface WatchGamepadOptions extends GamepadOptions {
  /** Menu events at display rate. Gameplay takes its commands from read(). */
  onInput?(sample: PadFrame): void
  /** A pad takes over from the keyboard or pointer, or yields control. */
  onUse?(active: boolean): void
  /** Called when the active controller is interrupted. */
  onLost?(reason: GamepadLoss): void
}
export interface GamepadReader {
  readonly connected: boolean
  readonly using: boolean
  deadzone: number
  triggerZone: number
  read(): PadFrame
  /** Suppress held buttons through a menu transition without interrupting the sticks. */
  consumeButtons(): void
  /** Clear pending edges and wait for rest by default. */
  reset(waitForNeutral?: boolean): void
  dispose(): void
}
export declare function watchGamepad(options?: WatchGamepadOptions): GamepadReader
/** Navigate simple buttons, summaries, checkboxes and selectors with the D-pad and south button. */
export declare function navigateGamepad(menu: HTMLElement, frame: PadFrame): boolean
/** Map a pad to a camera-relative 120 Hz character command. */
export declare function characterControls(
  frame: PadFrame,
  base?: import('../character/index.mjs').CharacterInput,
): import('../character/index.mjs').CharacterInput
