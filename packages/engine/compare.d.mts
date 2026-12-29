export interface Trial {
  step(input: number): boolean | void
  dispose?(): void
}

export interface ComparedField {
  key: string
  type: 'boolean' | 'number'
  first: number | null
  count: number
  peak: number
  before: Float64Array
  after: Float64Array
}

export interface RunComparison {
  ticks: number
  bytes: number
  tracks: ComparedField[]
  changes: Uint8Array
  first: number | null
  count: number
  stopA: number | null
  stopB: number | null
}

export function compareRuns<T extends Trial & { readonly state: object }>(
  commands: ArrayLike<number>,
  original: () => T,
  proposed: () => T,
  options?: { fields?: readonly string[] },
): RunComparison
export function compareRuns<T extends Trial>(
  commands: ArrayLike<number>,
  original: () => T,
  proposed: () => T,
  options: { fields?: readonly string[]; observe: (trial: T) => object },
): RunComparison
export function comparisonState(
  result: RunComparison,
  side: 'before' | 'after',
  tick: number,
): Record<string, number | boolean>

export interface ComparisonFrame {
  tick: number
  before: Record<string, number | boolean>
  after: Record<string, number | boolean>
}

type Values = [number, number] | [boolean, boolean]
export interface FieldSummary extends Omit<ComparedField, 'before' | 'after'> {
  firstValues: Values | null
  final: Values
}

export interface RunSummary extends Omit<RunComparison, 'changes' | 'tracks' | 'bytes'> {
  tracks: FieldSummary[]
  firstFrame: ComparisonFrame | null
  finalFrame: ComparisonFrame
}

export function summarizeRuns<T extends Trial & { readonly state: object }>(
  commands: ArrayLike<number>,
  original: () => T,
  proposed: () => T,
  options?: { fields?: readonly string[] },
): RunSummary
export function summarizeRuns<T extends Trial>(
  commands: ArrayLike<number>,
  original: () => T,
  proposed: () => T,
  options: { fields?: readonly string[]; observe: (trial: T) => object },
): RunSummary
