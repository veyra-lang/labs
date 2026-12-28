import type { VM, ViewSpec } from './index.mjs'
export interface RecordedView {
  title: string
  kind: ViewSpec['kind']
  count: number
  labels: string[]
  indices: number[]
  values: (number | null)[][]
  grid?: { columns: number; rows: number; width: number; height: number }
}
export interface ViewReport {
  format: 'veyra.views.1'
  views: RecordedView[]
}
export function captureViews(vm: VM, options?: { maxPoints?: number }): ViewReport
export interface MatchedView {
  title: string
  status: 'matched'
  previous: number
  samples: number
  changed: number
  gaps: number
  first: number | null
  crossings?: { threshold: number; up: number; down: number; gaps: number; first: number | null }
  peak: { index: number; channel: number; size: number | null; overflow: boolean } | null
}
export interface ViewComparison {
  format: 'veyra.views.diff.1'
  views: (
    | MatchedView
    | { title: string; status: 'added' }
    | { title: string; status: 'incompatible'; reason: string }
  )[]
  removed: string[]
}
export interface ViewFocus {
  title: string
  index: number
  layer: 'current' | 'previous' | 'overlay' | 'difference' | 'crossings'
  threshold?: number
}
export interface ViewOptions {
  baseline?: ViewReport
  threshold?: number
  focus?: ViewFocus
}
export function readViews(input: unknown): ViewReport
export function compareViews(
  before: ViewReport,
  after: ViewReport,
  options?: { threshold?: number },
): ViewComparison
export function viewsHTML(report: ViewReport, options?: ViewOptions): Promise<string>
export function mountViews(
  host: HTMLElement,
  report: ViewReport,
  options?: ViewOptions & {
    onClose?(): void
    save?(report: ViewReport, focus: ViewFocus): void
    onPin?(report: ViewReport | null, focus: ViewFocus): void
    pinned?: boolean
  },
): () => void
