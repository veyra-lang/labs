import type { Compiler } from '@veyra-lang/veyra/compiler'
export interface SourceFile {
  name: string
  source: string
}
/** Node file commands only. Resolve explicit local .vey paths in dependency order. */
export function localSources(
  roots: SourceFile[],
  compiler?: Compiler,
  maxFiles?: number,
): SourceFile[]
/** Read a bounded regular UTF-8 file. Symbolic links and pipes are rejected. */
export function readSource(path: string, maximum: number): string
