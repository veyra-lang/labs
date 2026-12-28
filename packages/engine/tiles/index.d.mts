import type { Scene } from '../scene.mjs'
import type { GameReplay } from '../runtime.mjs'

export const tileSource: string
export const tileSize: 1.6
export const tileHeight: 0.46
export const width: 24
export const depth: 16
export const area: 384
export const tileFormat: 'veyra.tiles.1'
export const marks: readonly ['none', 'player', 'portal', 'light', 'hazard', 'tree', 'flag']
export const materials: readonly ['grass', 'sand', 'clay', 'slate']
export const colors: readonly string[]
export type Terrain = (typeof materials)[number]
export type Mark = (typeof marks)[number]
export type Light = 'morning' | 'dusk' | 'midnight'
export interface Chart {
  format: typeof tileFormat
  name: string
  theme: Light
  columns: number[]
  marks: number[]
}
export interface Slab {
  x: number
  z: number
  width: number
  depth: number
  height: number
  material: Terrain
}
export interface Summary {
  slabs: Slab[]
  land: number
  blocks: number
  /** Start and exit are x + 24 * z, or -1 if missing. */
  start: number
  exit: number
  lights: number
  bytes: number
}
export interface Route {
  planned: boolean
  reached: number
  tiles: number[]
}
export interface Trial {
  status: 'start' | 'gate' | 'lights' | 'route' | 'limit' | 'fall' | 'stuck' | 'won'
  summary: Summary
  route: Route
  motion: [number, number, number][]
  replay: GameReplay | null
  stoppedAt: number | null
  steps: number
}
export class TileMap {
  constructor(input?: string | Chart)
  readonly name: string
  readonly theme: Light
  readonly bytes: number
  setName(value: string): void
  setTheme(theme: Light): void
  data(): Chart
  /** Set a column height, 0 to 8. Erasing land removes its marker. */
  paint(x: number, z: number, height?: number, material?: Terrain): boolean
  place(x: number, z: number, mark: Mark): boolean
  summary(): Summary
  route(): Route
  stage(): Scene
  program(): string
  verify(options?: { limit?: number }): Trial
}
