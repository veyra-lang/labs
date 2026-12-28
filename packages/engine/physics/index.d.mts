import type { VM } from '@veyra-lang/veyra'

export interface PhysicsLimits {
  particles: number
  joints: number
  contacts: number
}
export const physicsLimits: Readonly<PhysicsLimits>
export const physicsKernel: string
export function physicsSource(logic?: string, limits?: Partial<PhysicsLimits>): string
export interface PhysicsClock {
  hz?: number
  substeps?: number
  iterations?: number
  gravityX?: number
  gravityY?: number
  drag?: number
}
export interface PhysicsMaterial {
  radius?: number
  friction?: number
  restitution?: number
  layer?: number
  accepts?: number
}
export interface ParticleOptions extends PhysicsMaterial {
  x: number
  y: number
  mass?: number
  vx?: number
  vy?: number
}
export type JointMode = 'bar' | 'rope' | 'strut'
export interface JointOptions extends PhysicsMaterial {
  rest?: number
  compliance?: number
  mode?: JointMode
  tension?: number
  compression?: number
  delay?: number
}
export interface PhysicsPoint extends Required<ParticleOptions> {
  id: number
  hits: number
}
export interface PhysicsLink {
  id: number
  a: number
  b: number
  mode: JointMode
  rest: number
  compliance: number
  strain: number
  stress: number
  load: number
  excess: number
  delay: number
  brokenAt: number
  active: boolean
  radius: number
}
export interface PhysicsContact {
  point: number
  a: number
  b: number
  link: number
  along: number
  nx: number
  ny: number
  depth: number
  closing: number
  normal: number
}
export interface PhysicsWorld {
  readonly capacity: Readonly<PhysicsLimits>
  readonly tick: number
  readonly rate: number
  readonly particleCount: number
  readonly jointCount: number
  readonly contactCount: number
  readonly overflow: boolean
  reset(): void
  configure(clock?: PhysicsClock): void
  particle(options: ParticleOptions): number
  joint(a: number, b: number, options?: JointOptions): number
  move(id: number, x: number, y: number): boolean
  velocity(id: number, x: number, y: number): boolean
  impulse(id: number, x: number, y: number): boolean
  force(id: number, x: number, y: number): boolean
  cut(id: number): boolean
  step(): number
  point(id: number): PhysicsPoint
  link(id: number): PhysicsLink
  contacts(): PhysicsContact[]
  fractures(): number[]
}
export function bindPhysics(vm: VM): PhysicsWorld
