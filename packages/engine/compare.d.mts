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
