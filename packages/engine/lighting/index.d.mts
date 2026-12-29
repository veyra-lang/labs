import type {
  RGB,
  Texture,
  Mesh,
  Standard,
  Node,
  Perspective,
  Points,
  Scene,
  Renderer,
} from '../render/index.mjs'

export type Channel =
  | 'noise'
  | 'normal'
  | 'roughness'
  | 'scattering'
  | 'environment'
  | 'shadows'
  | 'occlusion'
  | 'reflection'
  | 'particles'
  | 'shafts'
  | 'bloom'
  | 'focus'
  | 'blur'
  | 'grade'
  | 'vignette'
  | 'grain'
export type Preset = 'honey' | 'blue' | 'storm'
export type Quality = 'economy' | 'balanced' | 'cinema'
export type Values = Record<Channel, number>
export type FieldKind = 'brass' | 'obsidian' | 'marble' | 'amber' | 'ceramic' | 'granite' | 'leaf'
export interface Frame {
  values: Values
  orbit: number
}
export interface LightingProgram {
  readonly bytes: number
  readonly memory: number
  sample(seconds: number): Frame
}
export interface LightingLook {
  readonly name: string
  readonly tint: number
  readonly sun: number
  readonly upper: number
  readonly lower: number
  readonly fill: number
  readonly key: number
  readonly ambient: number
  readonly exposure: number
  readonly fog: number
  readonly air: number
  readonly sunDir: readonly number[]
  readonly speed: number
  readonly style: number
}
export interface QualityPlan {
  readonly pixels: number
  readonly scale: number
  readonly shadow: number
  readonly taps: number
  readonly rays: number
  readonly neighbours: number
  readonly lens: number
  readonly mirror: number
  readonly field: number
  readonly dust: number
}
export const channels: readonly Channel[]
export const qualities: Readonly<Record<Quality, QualityPlan>>
export const presets: Readonly<Record<Preset, Readonly<Values>>>
export const looks: Readonly<Record<Preset, LightingLook>>
export interface SourceOptions {
  preset?: Preset
  values?: Partial<Values>
  speed?: number
}
export function lightingSource(options?: SourceOptions): string
export function compileLighting(source: string): LightingProgram
export function resolveLighting(name?: Preset, overrides?: Partial<Values>): Values
export function lightingSize(
  width: number,
  height: number,
  pixelRatio?: number,
  quality?: Quality,
): [number, number]

export interface LightingOptions {
  preset?: Preset
  values?: Partial<Values>
  quality?: Quality
  program?: Pick<LightingProgram, 'sample'> | null
}
export interface SceneOptions extends LightingOptions {
  bounds?: { center: [number, number, number]; radius: number }
  focusDistance?: number
  dust?: boolean
  /** Set absolute transforms. The renderer can sample both shutter poses at any time. */
  animate?: (seconds: number, orbit: number) => void
}
export interface MemoryEstimate {
  sceneWorkspaceBytes: number
  materialWorkspaceBytes: number
  geometryBytes: number
  sourceTextureBytes: number
  skyBytes: number
  targetsBytes: number
  shadowBytes: number
  environmentBytes: number
  estimatedBytes: number
}
export interface LightingStats {
  quality: Quality
  preset: Preset
  width: number
  height: number
  hdr: boolean
  pressure: number
  qualityMode: string
  shadowCalls?: number
  msaa: number
  frames: number
  memory: MemoryEstimate
  gpuMs: number | null
  gpuTiming: boolean
  gpuQueries: number
  values: Values
  comparison: Channel | null
  cpuMs?: number
  calls?: number
  triangles?: number
  points?: number
  passes?: Record<
    'colour' | 'shadow' | 'mirror' | 'field' | 'motion' | 'bloom' | 'lens' | 'display',
    number
  >
}
export interface Lighting {
  apply(options?: LightingOptions): void
  resize(width: number, height: number, ratio?: number): [number, number]
  surface<T extends Standard>(material: T, flags?: { amber?: boolean }): T
  reflect(mesh: Mesh, height?: number): void
  track(object: Node): void
  render(seconds: number): LightingStats
  compare(channel?: Channel | null, split?: number, difference?: boolean): void
  stats(): LightingStats
  pause(): void
  observe(frameIntervalMS: number): void
  refresh(): void
  dispose(): void
}
export function createLighting(
  renderer: Renderer,
  scene: Scene,
  camera: Perspective,
  options?: SceneOptions,
): Lighting
export function bakeField(
  kind: FieldKind,
  options?: { size?: number; repeat?: [number, number] },
): { map: Texture; normalMap: Texture; roughnessMap: Texture }
export function skyPixels(look: LightingLook, width?: number, height?: number): Texture
export function tile(u: number, v: number, columns: number, rows?: number): number
export function strata(u: number, v: number, columns?: number, rows?: number): number
export function dustCloud(options?: { max?: number; seed?: number }): {
  object: Points
  update(time: number, height: number, amount: number, count: number, colour: RGB): void
  dispose(): void
}
