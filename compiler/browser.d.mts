export declare const compilerLimits: Readonly<{
  input: number
  tokens: number
  output: number
  defaultStorage: number
  maximumStorage: number
}>

export declare class CompilerDiagnostic extends SyntaxError {
  /** Stable compiler status, also returned by the native driver. */
  readonly code: string
  readonly related?: readonly CompilerDiagnostic[]
  /** Diagnostic used by language clients. */
  readonly sourceCode: string
  readonly hint?: string
  /** Width of the source token, in UTF-16 code units. */
  readonly length: number
  readonly file: string
  readonly offset: number
  readonly line: number
  readonly column: number
  constructor(code: number, input: Uint8Array, offset: number, file: string)
}

export interface CompilerOptions {
  file?: string
  maxBytes?: number
  metadata?: boolean
  /** "speed" also optimizes metered scalar Wasm without changing the charges. */
  optimize?: boolean | 'size' | 'speed'
  simd?: boolean
  /** Trap on unmarked integer overflow. Defaults to true for test artifacts only. */
  checked?: boolean
  budget?: number
  fuel?: boolean | number
  tests?: boolean
  updateSnapshots?: boolean
  debug?: boolean
  record?: boolean
  /** UTF-8 byte positions in the combined source, used by WebAssembly metadata and debugging. */
  units?: readonly { name: string; start: number }[]
}

export type DirectCompilation = { bytes: Uint8Array<ArrayBuffer>; engine: 'veyrac' }

export type Compilation = DirectCompilation

/** Byte-oriented preparation inside the compiler. Use @veyra-lang/veyra/context
 * to compile the resulting excerpt and verify edits against the original tests.
 * Modes 0, 1, 2 choose auto, short excerpt and standalone source respectively.
 * Mode 3 prepares an unverified edit. Mode 4 searches local functions.
 */
export interface EditRequest {
  mode: 0 | 1 | 2 | 3 | 4
  target?: string
  goal?: string
  replacement?: string
  find?: string
  tests?: string
  maxChars?: number
  maxBytes?: number
  revision?: string
}
export type EditPreparation =
  | { error: number; minimum?: number }
  | { functions: { target: string; line: number; signature: string }[] }
  | { source: string; changed: boolean; testsBefore: number; added: number; extra: string }
  | {
      revision: string
      kind: 'tested' | 'compiled' | 'contract'
      total: number
      shown: number
      omitted: number
      line: number
      endLine: number
      witness?: string
      hops: number
      prompt: string
      module: string
    }

export interface Compiler {
  importPaths(source: string, file?: string): Array<{ offset: number; path: string }>
  prepareEdit(
    files: readonly { name: string; source: string }[],
    request: EditRequest,
  ): EditPreparation
  readonly workspaceBytes: number
  compile(source: string, options?: CompilerOptions): DirectCompilation
  /** The returned manifest describes only the exports and storage of this stripped module. */
  compileDetached(
    source: string,
    options?: CompilerOptions,
  ): DirectCompilation & { manifest: Record<string, unknown> }
  inspect(source: string, options?: CompilerOptions & { native?: boolean }): Record<string, unknown>
  /** Read once immediately after emitC or emitLibrary. Replaces the internal output buffer. */
  copyManifest(): Record<string, unknown>
  emitLibrary(
    source: string,
    options?: CompilerOptions & { prefix?: string },
  ): { code: string; header: string }
  emitC(
    source: string,
    options?: CompilerOptions & {
      module?: boolean
      entry?: string
      threads?: number
      show?: string
    },
  ): string
}

export declare function createCompiler(binary: WebAssembly.Module | BufferSource): Compiler
