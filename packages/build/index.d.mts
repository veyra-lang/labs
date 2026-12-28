export interface ProjectOptions {
  root?: string
  target?: string | string[]
  jsx?: 'automatic' | 'transform'
  jsxFactory?: string
  jsxFragment?: string
  jsxImportSource?: string
}

export interface BuildOptions extends ProjectOptions {
  outDir?: string
  minify?: boolean
  sourcemap?: boolean
}

export interface GraphInfo {
  modules: number
  edges: number
  inputs: string[]
}

export interface BuildResult {
  outDir: string
  files: string[]
  written: string[]
  removed: number
  bytes: number
  graph: GraphInfo
  /** Veyra adapters compiled or reused by this build, and the retained string budget. */
  veyra: { compiled: number; reused: number; retainedBytes: number }
  warnings: string[]
  ms: number
}

export interface Builder {
  rebuild(): Promise<BuildResult>
  affected(files: string[]): string[]
  close(): Promise<void>
}

export interface Diagnostic {
  file: string
  line: number
  column: number
  message: string
  excerpt: string
}

export type Update =
  | { type: 'error'; revision: number; diagnostic: Diagnostic }
  | {
      type: 'reload' | 'update'
      revision: number
      changed: number[]
      removed: number[]
      versions: [number, number][]
      styles: [number, string][]
    }

export interface ServerOptions extends ProjectOptions {
  port?: number
  watch?: boolean
  delay?: number
  onUpdate?: (event: Update) => void
  onError?: (error: Error) => void
}

export interface DevServer {
  readonly url: string
  readonly graph: GraphInfo
  readonly diagnostic: Diagnostic | null
  readonly revision: number
  update(paths?: string[]): Promise<Update>
  close(): Promise<void>
}

export interface HotContext<Data extends object = Record<string, unknown>> {
  readonly data: Data
  accept(callback?: (module: unknown) => void | Promise<void>): void
  accept<T>(dependency: string, callback: (module: T) => void | Promise<void>): void
  accept<T>(
    dependencies: string[],
    callback: (modules: (T | undefined)[]) => void | Promise<void>,
  ): void
  dispose(callback: (data: Data) => void | Promise<void>): void
  prune(callback: (data: Data) => void | Promise<void>): void
  invalidate(reason?: string): void
}

export declare class Graph {
  constructor(binary: WebAssembly.Module | BufferSource)
  readonly capacity: number
  readonly size: number
  readonly edges: number
  readonly free: number
  replace(id: number, dependencies: Iterable<number>, entry?: boolean): void
  drop(id: number): void
  accept(id: number, child?: number): void
  plan(
    changes: Iterable<number>,
    hot?: boolean,
  ): {
    affected: number[]
    order: number[]
    boundaries: { owner: number; child: number }[]
    reload: boolean
    reason: 'cycle' | 'entry' | null
  }
}

export declare function createProject(path?: string): { root: string; files: string[] }
export declare function createBuilder(options?: BuildOptions): Builder
export declare function build(options?: BuildOptions): Promise<BuildResult>
export declare function createServer(options?: ServerOptions): Promise<DevServer>
