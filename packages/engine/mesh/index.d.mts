import type { Scene, Appearance } from '../scene.mjs'

export type Vec3 = [number, number, number]
export type PartRole =
  | 'root'
  | 'body'
  | 'leftFoot'
  | 'rightFoot'
  | 'scarf'
  | 'light'
  | 'flag'
  | 'portal'
  | 'rotor'
  | 'shore'
  | 'boats'
export type TextureWrap = 33071 | 33648 | 10497
export interface MeshPart {
  /** ordered(scene) index. The shore and boats use -1. */
  node: number
  role: PartRole
  /** Offset and count are in vertices. */
  first: number
  count: number
  /** Local to the owning node, or to the body for the feet and scarf. */
  origin: Vec3
  /** -1 means no base colour texture. */
  texture: number
  unlit: boolean
  metal: number
  rough: number
  cutoff: number
  double: boolean
  blend: boolean
  /** Linear RGB. */
  emissive: Vec3
}
export interface MeshTexture {
  width: number
  height: number
  /** Top row first, RGBA8 with sRGB colour and straight alpha. */
  pixels: Uint8Array
  wrapS: TextureWrap
  wrapT: TextureWrap
}
export interface BakedScene {
  /** Column-major 3 by 3 matrix per ordered node. Null or absent means identity.
   * Apply after the part's local animation, before adding the world origin. */
  bases?: (number[] | null)[]
  /** Triangle list of 40-byte little-endian records. */
  vertices: Uint8Array
  parts: MeshPart[]
  textures: MeshTexture[]
  palette: Required<Appearance>
}
export const vertexStride: 40
export const meshLimits: Readonly<{
  triangles: 400000
  vertices: 1200000
  parts: 2048
  textures: 512
  pixels: 4194304
}>
export function bakeScene(level: Scene | string): BakedScene
