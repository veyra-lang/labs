import type { Manifest, Source } from './index.mjs'

type Dependencies = Exclude<Source, string>
export interface ReviewOptions {
  /** Earlier source units, shared by both versions in the supplied order. */
  dependencies?: Dependencies
  budget?: number
  maxBytes?: number
  originalFile?: string
  candidateFile?: string
  allowChanges?: boolean
  repair?: boolean
  keepTests?: boolean
}
export interface ObservedProblem {
  code: string
  message: string
  file?: string
  line?: number
  column?: number
  excerpt?: string
  hint?: string
  buffer?: string
  index?: number
  length?: number
  tag?: number
  caseCount?: number
  locals?: Record<string, number | boolean | string>
  [key: string]: unknown
}
export interface ReplayCase {
  summary: string
  trial: number
  seed: number
  probes: number
  isolated: boolean
  reduced: boolean
  original: Record<string, number>
  values: Record<string, number>
  title: string
  source: string
  result: {
    code: string
    actual?: number | boolean | string
    expected?: number | boolean | string
    operator?: string
    index?: number
    tag?: number
    caseCount?: number
    buffer?: string
  }
}
export interface CheckResult {
  replay?: ReplayCase
  group: 'original' | 'candidate' | 'source'
  file?: string
  title: string
  ok: boolean
  line: number
  invocations: number
  build?: 'debug' | 'optimized'
  diagnostic?: ObservedProblem
}
export function review(
  original: string,
  candidate: string,
  options?: ReviewOptions,
): {
  format: 'veyra.review.1'
  version: string
  ok: boolean
  phase: string
  checks: CheckResult[]
  candidate?: string
  dependencies?: string[]
  tests?: {
    original: number
    proposed: number
    missing: string[]
    restored: number
    shared?: number
  }
  repair?: {
    original: ObservedProblem
    retainedTests: number
    parsed: boolean
    comparedInterface: false
    note: string
  }
  changes: {
    kind: string
    name: string
    reason: 'changed' | 'removed'
    before: unknown
    after: unknown
  }[]
  storage?: {
    original: number
    candidate: number
    initial: number
    ceiling: number
    /** Static byte offsets, reported separately from incompatible API changes. */
    moved?: Array<{ name: string; before: number; after: number }>
  }
  diagnostic?: ObservedProblem
}
export function task(
  source: string,
  options?: {
    file?: string
    goal?: string
    budget?: number
    maxBytes?: number
    dependencies?: Dependencies
  },
): {
  format: 'veyra.task.1'
  version: string
  file: string
  source: string
  goal: string
  prompt: string
  dependencies?: Dependencies
  examples: Record<string, string>
  exports?: Manifest['functions']
  views?: Manifest['views']
  compute?: Array<{ name: string; kind: 'each' | 'matmul' | 'affine' }>
  memory?: { bytes: number; initial: number; ceiling: number }
  tests?: CheckResult[]
  diagnostic?: ObservedProblem
}
