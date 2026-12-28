import type { Compiler } from '@veyra-lang/veyra/compiler'

export interface ContextOptions {
  /** The primary source unit. Only the last component of its name is used. */
  file?: string
  dependencies?: readonly { name: string; source: string }[]
  /** Required in an offline browser. Node reads the bundled compiler when omitted. */
  compiler?: Compiler
  budget?: number
  maxBytes?: number
}
export interface FocusOptions extends ContextOptions {
  /** Omit to rank up to six functions in this file. */
  target?: string
  goal?: string
  /** Conservative prompt limit in UTF-8 bytes, including instructions. */
  maxChars?: number
  /** Require and return the standalone dependency closure and its nearest test. */
  module?: boolean
}
export interface PatchOptions extends ContextOptions {
  target: string
  /** SHA-256 receipt returned for this target and ordered sources. */
  revision: string
  /** Optional, exact token span occurring once inside the target body. */
  find?: string
  /** A substitution if find is given. Otherwise a function body beginning with { or =, or the complete original signature and a new body. */
  replacement: string
  /** Additional test blocks. No new functions or globals. */
  tests?: string
}
export interface FunctionChoice {
  target: string
  line: number
  signature: string
}
export interface ContextFailure {
  format: 'veyra.focus.1' | 'veyra.patch.1'
  ok: false
  phase: string
  diagnostic: {
    code: string
    message: string
    hint?: string
    line?: number
    column?: number
    file?: string
    actual?: number | boolean | string
    expected?: number | boolean | string
    operator?: string
  }
  functions?: FunctionChoice[]
  test?: string
  build?: string
  example?: string
}
export interface FunctionList {
  format: 'veyra.focus.1'
  ok: true
  kind: 'search'
  file: string
  functions: FunctionChoice[]
}
export interface FunctionContext {
  format: 'veyra.focus.1'
  ok: true
  file: string
  target: string
  revision: string
  kind: 'tested' | 'compiled' | 'contract'
  line: number
  endLine: number
  declarations: number
  total: number
  omitted: number
  witness?: string
  hops?: number
  prompt: string
  module?: string
}
export interface CheckedFunction {
  format: 'veyra.patch.1'
  ok: true
  phase: 'complete'
  target: string
  changed: boolean
  source: string
  notice?: string
  checks: {
    original: number
    added: number
    publicInterface: true
    distinguished: number
    unresolved?: number
    example?: {
      test: string
      actual?: number | boolean | string
      expected?: number | boolean | string
      operator?: string
    }
  }
}

export function focus(
  source: string,
  options: FocusOptions & { target: string },
): Promise<FunctionContext | ContextFailure>
export function focus(
  source: string,
  options?: FocusOptions,
): Promise<FunctionList | FunctionContext | ContextFailure>
export function patchFunction(
  source: string,
  options: PatchOptions,
): Promise<CheckedFunction | ContextFailure>
