import type { Child, VNode } from './jsx-runtime.mjs'
export { createElement, Fragment } from './jsx-runtime.mjs'
export type Stats = {
  moves: number
  created: number
  removed: number
  text: number
  updates: number
}
export interface RenderOptions {
  identifierPrefix?: string
}
export interface HydrationIssue {
  readonly kind: 'text' | 'element' | 'extra' | 'attributes' | 'order'
  readonly path: string
}
export interface HydrationReport {
  readonly reused: number
  readonly moved: number
  readonly created: number
  readonly removed: number
  readonly text: number
  readonly attributes: number
  readonly preserved: number
  readonly mismatches: number
  readonly issues: readonly HydrationIssue[]
}
export interface HydrationOptions extends RenderOptions {
  onRecoverableError?: (error: Error, info: HydrationIssue) => void
}
export interface Root {
  render(view: Child): Stats
  unmount(): void
  readonly stats: Stats
  readonly hydration: HydrationReport | null
}
export interface HydratedRoot extends Root {
  readonly hydration: HydrationReport
}
export function createRoot(container: Element | DocumentFragment, options?: RenderOptions): Root
export function hydrateRoot(
  container: Element | DocumentFragment,
  view: Child,
  options?: HydrationOptions,
): HydratedRoot
export function renderToString(view: Child, options?: RenderOptions): string
export function serializeData(value: unknown): string
export function createPortal(
  view: Child,
  container: Element | DocumentFragment,
  key?: string | number | null,
): VNode
export interface Context<T> {
  (props: { value: T; children?: Child }): Child
  readonly Provider: Context<T>
}
export function createContext<T>(defaultValue: T): Context<T>
export function useContext<T>(context: Context<T>): T
export function useId(): string
export function useState<T>(initial: T | (() => T)): [T, (v: T | ((current: T) => T)) => void]
export function useReducer<T, A>(
  reducer: (current: T, action: A) => T,
  initial: T,
): [T, (action: A) => void]
export function useReducer<T, A, I>(
  reducer: (current: T, action: A) => T,
  initial: I,
  init: (arg: I) => T,
): [T, (action: A) => void]
export function useRef<T>(initial: T): { current: T }
export function useRef<T>(initial: T | null): { current: T | null }
export function useMemo<T>(create: () => T, inputs?: readonly unknown[]): T
export function useCallback<F extends (...args: never[]) => unknown>(
  callback: F,
  inputs?: readonly unknown[],
): F
export function useLayoutEffect(
  create: () => void | (() => void),
  inputs?: readonly unknown[],
): void
export function useEffect(create: () => void | (() => void), inputs?: readonly unknown[]): void
export type Label = string | number | bigint
export type RowOptions<T> = {
  tag?:
    | 'li'
    | 'option'
    | 'p'
    | 'div'
    | 'span'
    | 'td'
    | 'th'
    | 'dt'
    | 'dd'
    | 'output'
    | 'pre'
    | 'code'
    | 'button'
    | 'label'
    | 'strong'
    | 'em'
    | 'small'
    | 'h1'
    | 'h2'
    | 'h3'
    | 'h4'
    | 'h5'
    | 'h6'
  key?: (row: T, index: number) => number
  text?: (row: T, index: number) => Label
  keyAttribute?: `data-${string}`
  className?: string
}
export function createRows<T = never>(
  container: HTMLElement,
  options?: RowOptions<T>,
): {
  render(rows: ArrayLike<T>): Stats
  columns(keys: ArrayLike<number>, labels: ArrayLike<Label>): Stats
  write(indices: ArrayLike<number>, labels: ArrayLike<Label>): Stats
  unmount(): void
}
