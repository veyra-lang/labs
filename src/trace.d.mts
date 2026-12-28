import type { Source, Argument, Scalar, VM } from './index.mjs'
/** JSON keeps NaN, infinities and minus zero as strings. */
export type Recorded = Argument | string
export type Values = Record<string, Recorded>
export interface TraceSite {
  file: string
  line: number
  column: number
  fn: string
  excerpt: string
  kind: string
}
export interface TraceLayer {
  width: number
  act: string
  values: Recorded[]
  weights?: Recorded[]
  gradient?: Recorded[]
  bias?: Recorded[]
}
export type TracePanel =
  | {
      kind: 'net'
      name: string
      parameters: number
      depth: number
      nodes: TraceLayer[]
      target: Recorded[]
      output: Recorded[]
    }
  | { kind: 'big'; name: string; digits: number; capacity: number; text: string }
  | {
      kind: 'world' | 'volume'
      name: string
      columns: number
      values: number[]
      width: number
      height: number
      depth: number
      plane: number
      solid: number
      palette: string[]
    }
  | {
      kind: 'packet'
      name: string
      columns: number
      length: number
      values: number[]
      fields: Array<{
        name: string
        ty: Exclude<Scalar, 'double'> | 'byte'
        offset: number
        size: number
      }>
    }
  | {
      kind: 'list' | 'ring' | 'text'
      name: string
      columns: number
      length: number
      capacity: number
      limit: number
      values: Recorded[]
      text?: string
    }
  | {
      kind: 'mask' | 'tensor' | 'buffer'
      name: string
      columns: number
      length: number
      shape?: number[]
      values: Recorded[]
    }
export interface TraceFrame {
  step: number
  op: 'before' | 'train' | 'mesh' | 'pack' | 'unpack' | 'fault' | 'return'
  where: TraceSite | null
  owner?: string
  number?: number
  locals: Values
  globals: Values
  panels: TracePanel[]
  bytes: number
  omitted: number
  streams?: string[]
}
export interface TraceReport {
  format: 'veyra.trace.1'
  version: string
  entry: string
  args: Recorded[]
  test?: string
  ok: boolean
  result?: Recorded | null
  fault?: {
    file: string
    line: number
    column: number
    excerpt: string
    code: string
    message: string
    locals: Values
    [key: string]: unknown
  }
  resumed?: boolean
  events: number
  matched: number
  counts: Record<'train' | 'mesh' | 'pack' | 'unpack', number>
  frames: TraceFrame[]
}
export interface TraceOptions {
  file?: string
  /** Copy an existing fixed-layout state into two isolated recording instances. */
  from?: VM
  entry?: string
  args?: readonly (Argument | string)[]
  frames?: number
  /** Serialized size of the JSON recording. This is separate from Wasm memory. */
  traceBytes?: number
  /** Limit on the Veyra program's declared memory. */
  maxBytes?: number
  budget?: number
  test?: string
  line?: number
  lineFile?: string
  focus?: string
}
export function recordTrace(source: Source, opts?: TraceOptions): TraceReport
export function mountTrace(
  host: HTMLElement,
  report: TraceReport,
  options?: {
    onSelect?: (frame: TraceFrame) => void
    close?: () => void
    save?: (report: TraceReport) => Promise<string>
  },
): () => void
export function traceHTML(report: TraceReport): Promise<string>
