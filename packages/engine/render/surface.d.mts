export interface FrameRenderer<Input, Result> {
  frame(input: Input): Result | Promise<Result>
  dispose?(): void
}
export type SurfaceFactory<Canvas, Options, Input, Result> = (
  canvas: Canvas,
  options: Options,
) => FrameRenderer<Input, Result> | Promise<FrameRenderer<Input, Result>>
export interface RenderSurface<Input, Result> {
  readonly canvas: HTMLCanvasElement
  readonly backend: 'main' | 'worker'
  /** A startup failure that selected the local backend, if any. */
  readonly reason: string | null
  readonly busy: boolean
  readonly closed: boolean
  /** One command at a time. Resolves after the draw call, not after display scanout. */
  frame(input: Input): Promise<Result>
  dispose(): void
}
export type SurfaceOptions<Options, Input, Result> = {
  options?: Options
  /** Startup and reply deadline in milliseconds. Defaults to 10000. */
  timeout?: number
  signal?: AbortSignal
} & (
  | {
      mode?: 'auto' | 'main'
      worker?: () => Worker
      create: SurfaceFactory<HTMLCanvasElement, Options, Input, Result>
    }
  | {
      mode: 'worker'
      worker: () => Worker
    }
)
export function openSurface<Input = unknown, Result = void, Options = undefined>(
  host: HTMLElement,
  setup: SurfaceOptions<Options, Input, Result>,
): Promise<RenderSurface<Input, Result>>
export function serveSurface<Input, Result, Options = undefined>(
  create: SurfaceFactory<OffscreenCanvas, Options, Input, Result>,
): () => void
