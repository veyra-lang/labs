import type { SceneNode, Position } from './scene.mjs'
export type Easing = 'linear' | 'smooth' | 'smoother' | 'easeIn' | 'easeOut' | 'hold'
export type Playback = 'once' | 'loop' | 'pingpong'
export interface Frame extends Position {
  frame: number
  ease: Easing
}
export interface MotionTrack {
  mode: Playback
  keys: Frame[]
}
export const stepRate: 120
export const easings: readonly Easing[]
export const playback: readonly Playback[]
export const maxKeys: 64
export const maxFrame: number
export function readTrack(track: unknown): MotionTrack
export function trackAxes(track: MotionTrack): Array<keyof Position>
export function trackSource(track: MotionTrack, name?: string): string
export function trackFrame(track: MotionTrack, frame: number): number
export function motionSource(nodes: SceneNode[]): string
