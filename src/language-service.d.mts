import type { Manifest, Source } from './index.mjs'
interface Position {
  line: number
  character: number
}
interface Range {
  start: Position
  end: Position
}
interface Completion {
  label: string
  kind: number
  insertText?: string
  detail?: string
}
interface SymbolInfo {
  uri?: string
  name: string
  kind: number
  detail: string
  range: Range
  selectionRange: Range
}
export const completions: Completion[]
export interface DocumentInfo {
  symbols: SymbolInfo[]
  diagnostics: Array<{
    range: Range
    message: string
    code: string
    source: string
    severity: number
  }>
  manifest?: Manifest
  hover(position: Position): string | undefined
  lookup(position: Position): SymbolInfo | undefined
  findReferences(
    position: Position,
    includeDeclaration?: boolean,
  ): Array<{ uri: string; range: Range }>
  formatting(): Array<{ range: Range; newText: string }>
  complete(): Completion[]
}

export function documentInfo(source: string, uri?: string): DocumentInfo
/** Ordered snapshots of one program. No filesystem access. */
export function projectInfo(units: Exclude<Source, string>): Map<string, DocumentInfo>
