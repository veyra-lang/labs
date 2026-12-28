import type { Color, Group, Material, Mesh, Vector3 } from 'three'
import type { DensityVolume } from '@veyra-lang/veyra'
export type Style = 0 | 1 | 2
export interface TerrainUpdate {
  processed: number
  pending: number
  extraction: number
  elapsed: number
  triangles: number
  vertices: number
  bytes: number
}
export interface TerrainOptions {
  material?: Material
  color?: (x: number, y: number, z: number, normal: Vector3, id: number, output: Color) => void
  style?: Style
  spacing?: number
}
export class TerrainView {
  constructor(volume: DensityVolume, options?: TerrainOptions)
  readonly volume: DensityVolume
  readonly group: Group
  readonly chunks: ReadonlyMap<
    number,
    { mesh: Mesh; bytes: number; vertices: number; triangles: number }
  >
  readonly last: TerrainUpdate
  readonly triangles: number
  readonly vertices: number
  readonly bytes: number
  readonly style: Style
  setStyle(style: Style, spacing?: number): TerrainUpdate
  update(limit?: number): TerrainUpdate
  glb(): Promise<ArrayBuffer>
  dispose(): void
}
