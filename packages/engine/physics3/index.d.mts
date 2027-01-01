import type { VM } from '@veyra-lang/veyra'

export type Vec3 = readonly [x: number, y: number, z: number]
export type Quaternion = readonly [x: number, y: number, z: number, w: number]
export interface Physics3Limits {
  /** Slots for bodies. Slot 0 is the world itself. */
  bodies: number
  /** Pairs of bodies that are close to each other. Six for each body by default. */
  pairs: number
  joints: number
  /** Touches reported for one step. */
  events: number
}
export const physics3Limits: Readonly<Physics3Limits>
/** The capacities of `createWorld3`. */
export const world3Limits: Readonly<Physics3Limits>
export const physics3Kernel: string
/** The Veyra kernel with your capacities, followed by your own rules. */
export function physics3Source(logic?: string, limits?: Partial<Physics3Limits>): string

export interface World3Options {
  /** Steps per second, 60 by default. */
  hz?: number
  /** Solver passes per step, 4 by default. */
  substeps?: number
  /** Metres per second squared, [0, -9.81, 0] by default. */
  gravity?: Vec3
}
export interface SurfaceOptions {
  friction?: number
  /** Share of the speed that a hit returns, from 0 through 1. */
  restitution?: number
  /** Bits of the groups that this body belongs to. */
  layer?: number
  /** Bits of the groups that it touches. Both bodies must agree. */
  accepts?: number
  /** Report touches without pushing. */
  sensor?: boolean
}
export interface BodyOptions extends SurfaceOptions {
  position?: Vec3
  rotation?: Quaternion
  /** Kilograms, 1 by default. Zero makes a static body. */
  mass?: number
  /** Moved by `drive` or `setVelocity` only. Pushes, but is never pushed. */
  kinematic?: boolean
  /** Keep the orientation, as for a walking character. */
  upright?: boolean
  velocity?: Vec3
  /** Radians per second around the world axes. */
  spin?: Vec3
  linearDamping?: number
  angularDamping?: number
  gravityScale?: number
}
export interface BodyState {
  shape: 'none' | 'sphere' | 'capsule' | 'box' | 'plane'
  kind: 'static' | 'dynamic' | 'kinematic'
  mass: number
  position: [number, number, number]
  rotation: [number, number, number, number]
  velocity: [number, number, number]
  spin: [number, number, number]
  asleep: boolean
  /** Number of bodies touched in the last step. */
  touches: number
  /** 1 on level ground, 0 at a wall, -1 without contact. */
  floor: number
}
export interface JointOptions3 {
  /** Break above this load in newtons. Zero never breaks. */
  strength?: number
}
export interface HingeOptions extends JointOptions3 {
  /** A world point. */
  anchor: Vec3
  /** A world direction. */
  axis: Vec3
  /** Radians from the angle at creation, within -3.1 and 3.1. */
  limits?: readonly [lo: number, hi: number]
  motor?: { speed?: number; torque?: number }
}
export interface DistanceOptions extends JointOptions3 {
  /** World points, the centres of the bodies by default. */
  start?: Vec3
  end?: Vec3
  /** A rod of this length. */
  length?: number
  /** Only `max` makes a rope. */
  min?: number
  max?: number
  /** Frequency of a spring that pulls towards `min` or `length`. */
  hertz?: number
  damping?: number
}
export interface RayHit {
  body: number
  distance: number
  point: [number, number, number]
  normal: [number, number, number]
}
export interface Touch3 {
  a: number
  b: number
  point: [number, number, number]
  /** Points from `a` to `b`. */
  normal: [number, number, number]
  /** Speed of the hit in metres per second. */
  speed: number
}
export interface World3Stats {
  tick: number
  bodies: number
  awake: number
  joints: number
  /** Touching pairs that were solved in the last step. */
  pairs: number
  contacts: number
  /** A capacity was too small at some time since the last reset. */
  overflow: boolean
}
declare const saved: unique symbol
export interface Snapshot3 {
  readonly [saved]: true
}
export interface World3 {
  readonly vm: VM
  /** Zero-copy arrays, indexed by body: x, y, z, qx, qy, qz, qw, vx and more. */
  readonly lanes: Readonly<Record<string, Float32Array | Int32Array>>
  readonly capacity: Readonly<Physics3Limits>
  readonly stats: World3Stats
  /** Eight hexadecimal digits over the complete state. */
  readonly hash: string
  /** Kinetic plus potential energy of the dynamic bodies in joules. */
  readonly energy: number
  reset(): void
  configure(options?: World3Options): void
  sphere(options: BodyOptions & { radius?: number }): number
  /** Stands along its local Y axis. The height includes both caps. */
  capsule(options: BodyOptions & { radius?: number; height?: number }): number
  /** `size` is the full width, height and depth. */
  box(options: BodyOptions & { size?: Vec3 }): number
  /** Everything behind the plane is solid. */
  plane(options?: SurfaceOptions & { position?: Vec3; normal?: Vec3 }): number
  /** Join two bodies at a world point. Body 0 is the world. */
  ball(a: number, b: number, options: JointOptions3 & { anchor: Vec3 }): number
  hinge(a: number, b: number, options: HingeOptions): number
  distance(a: number, b: number, options: DistanceOptions): number
  setLimits(joint: number, limits: readonly [lo: number, hi: number]): void
  setMotor(joint: number, motor: { speed?: number; torque?: number }): void
  joint(id: number): {
    kind: 'ball' | 'hinge' | 'distance' | 'none'
    a: number
    b: number
    load: number
    angle: number
  }
  hasJoint(id: number): boolean
  cut(joint: number): void
  step(steps?: number): void
  body(id: number): BodyState
  position(id: number): [number, number, number]
  rotation(id: number): [number, number, number, number]
  velocity(id: number): [number, number, number]
  spin(id: number): [number, number, number]
  place(id: number, position: Vec3): void
  turn(id: number, rotation: Quaternion): void
  setVelocity(id: number, velocity: Vec3): void
  setSpin(id: number, spin: Vec3): void
  /** Send a kinematic body to a place that it reaches in the next step. */
  drive(id: number, position: Vec3): void
  /** Newtons, for the next step only. */
  force(id: number, force: Vec3): void
  torque(id: number, torque: Vec3): void
  /** Change the velocity at once by impulse / mass. */
  kick(id: number, impulse: Vec3, point?: Vec3): void
  wake(id: number): void
  remove(id: number): void
  /** The first body on a ray, or null. */
  ray(
    origin: Vec3,
    direction: Vec3,
    options?: { reach?: number; layers?: number; skip?: number },
  ): RayHit | null
  touching(a: number, b: number): boolean
  /** Touches that began in the last step. */
  events(): Touch3[]
  snapshot(): Snapshot3
  restore(snapshot: Snapshot3): void
}
/** Wrap a program that contains the kernel. It does not reset the world. */
export function bindPhysics3(vm: VM): World3
/** A ready world with `world3Limits`. Needs no compiler, also in a browser. */
export function createWorld3(options?: World3Options): World3
