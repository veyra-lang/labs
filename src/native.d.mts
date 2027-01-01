import type { Source, Options, Manifest } from './index.mjs'

export interface NativeManifest extends Manifest {
  /** Library entry points with their exact exported C symbol names. */
  library?: {
    abi: 1 | 2
    prefix: string
    functions: Array<{ name: string; cName: string }>
  }
}

export type NativeOptions = Pick<Options, 'file' | 'simd' | 'optimize' | 'maxBytes' | 'checked'> & {
  budget?: number
} & (
    | {
        library: true
        /** ASCII C symbol prefix, without a trailing underscore. Defaults to vy. */
        prefix?: string
        tests?: false
        threads?: 1
        entry?: never
        show?: never
      }
    | {
        library?: false
        prefix?: never
        tests?: boolean
        threads?: number
        entry?: string
        show?: string
      }
  )

export function compileC(
  input: Source,
  options?: NativeOptions,
): { code: string; header: string; manifest: NativeManifest }
