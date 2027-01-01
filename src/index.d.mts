export type Scalar = 'bool' | 'int' | 'real' | 'double'
export type Source = string | ReadonlyArray<{ readonly name: string; readonly source: string }>
export type Argument = number | boolean
export type ReturnValue = Argument | Argument[] | undefined
export type WordType = 'u32' | 'i64' | 'u64'
export type NumericView =
  | Uint8Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array
  | BigInt64Array
  | BigUint64Array
export interface Options {
  file?: string
  simd?: boolean
  /** Trap on unmarked integer overflow. Defaults to true for test artifacts only. */
  checked?: boolean
  metadata?: boolean
  /** "speed" also optimizes metered scalar Wasm. true keeps the baseline
   * metered profile. "size" limits loop expansion. false disables optimization. */
  optimize?: boolean | 'size' | 'speed'
  maxBytes?: number
  /** Count calls, loop iterations, bulk writes and scratch initialization. Set the exported $fuel before each independent call. */
  fuel?: boolean | number
  tests?: boolean
  updateSnapshots?: boolean
  /** Scalar debug builds carry original source excerpts and require metadata. */
  debug?: boolean
}
export interface Location {
  file: string
  line: number
  column: number
  excerpt: string
  code: string
}
export class Diagnostic extends SyntaxError implements Location {
  readonly related?: readonly Diagnostic[]
  file: string
  line: number
  column: number
  excerpt: string
  code: string
  length: number
  hint?: string
}
export class RuntimeFault extends Error implements Location {
  file: string
  line: number
  column: number
  excerpt: string
  code: string
  step: number
  fn: string
  locals: Record<string, Argument | string>
  left?: number | string
  right?: number | string
  actual?: Argument | string
  expected?: Argument | string
  buffer?: string
  index?: number
  tag?: number
  caseCount?: number
  start?: number
  end?: number
  length?: number
  operator?: string
  collection?: string
  stream?: string
  big?: string
  precision?: number
  operation?: string
  capacity?: number
}
export interface World {
  name: string
  width: number
  height: number
  depth: number
  side: number
  chunks: number
  chunkX: number
  chunkY: number
  chunkZ: number
  palette: string[]
}
export interface Packet {
  name: string
  id: number
  nbytes: number
  fields: Array<{
    name: string
    ty: 'int' | 'real' | 'byte' | 'bool'
    size: number
    offset: number
  }>
}
export interface CollectionSpec {
  name: string
  kind: 'text' | 'list' | 'ring'
  type: Scalar | 'byte'
  capacity: number
  storage: string
  count: string
  head?: string
  room?: string
  start?: string
  reserve?: string
}
export interface CollectionView {
  readonly kind: CollectionSpec['kind']
  readonly type: CollectionSpec['type']
  readonly capacity: number
  readonly limit: number
  reserve(n: number): boolean
  readonly length: number
  at(i: number): number | boolean | undefined
  copyTo(out: NumericView): number
  string(): string
  replace(text: string): void
}
export interface BigInteger {
  capacity: number
  value(): bigint
  string(): string
  replace(value: string | bigint): void
}
export function bigInteger(vm: VM, name: string): BigInteger
export interface ViewSpec {
  title: string
  kind: 'plot' | 'bars' | 'heatmap' | 'path' | 'scatter'
  channels: { key: string; label: string }[]
  count: number
  width?: number
  height?: number
}
interface FaultSite {
  ty?: WordType
  file: string
  fn: string
  line: number
  column: number
  site: number
}
export interface Manifest {
  snapshots?: Array<{ start: number; end: number; ty: 'int' | 'bool'; prior?: number }>
  integerFaults?: Array<FaultSite & { operation: string }>
  runtimeFaults?: Array<
    FaultSite & { code: string; buffer?: string; rangeLength?: number; enumTag?: boolean }
  >
  views?: ViewSpec[]
  big?: Array<{ name: string; index: number; precision: number; offset: number; span: number }>
  collections?: CollectionSpec[]
  streams?: Array<{ name: string; algorithm: 'pcg32' | 'xorshift32'; seed: number }>
  version: string
  memory: number
  growth?: { start: number; maximum: number; maximumPages: number }
  footprint: {
    payload: number
    scratch?: number
    alignment: number
    pages: number
    unused: number
    globals: number
  }
  functions: Array<{
    name: string
    result: Scalar | 'void' | 'record'
    results?: Array<{ name: string; type: Scalar }>
    params: Array<{ name: string; type: Scalar; default?: Argument }>
  }>
  globals: Array<{ name: string; ty: Scalar; enum?: string }>
  enums?: Array<{
    name: string
    cases: Array<{
      name: string
      payload: Array<{ name: string; type: Scalar; column: string; enum?: string }>
    }>
  }>
  arrays: Array<{
    name: string
    kind: 'buffer' | 'mask'
    ty: Scalar | WordType
    enum?: string
    size: number
    bytes: number
    offset: number
    shape?: number[]
    flex?: { start: string; room: string; step: number; index: number }
    storage?: string
  }>
  imports: string[]
  optimizations: Array<{ fn: string; kind: string; line?: number; size?: number }>
  networks: Array<{ name: string; input: number; layers: Array<{ width: number; act: string }> }>
  worlds: World[]
  curves?: Array<{
    name: string
    mode: 'once' | 'loop' | 'pingpong'
    duration: number
    period: number
    keys: Array<{
      time: number
      value: number
      easing: 'linear' | 'hold' | 'smooth' | 'smoother' | 'easeIn' | 'easeOut'
    }>
  }>
  volumes?: Array<World & { kind: 'volume' }>
  tests: Array<{
    name: string
    title: string
    file: string
    line: number
    samples?: { count: number; seed: number; inputs: string[] }
  }>
  packets: Packet[]
  flows?: Array<{
    name: string
    stages: Array<{ kernel: string; args: Array<{ index: number } | { value: number | '-0' }> }>
  }>
  compute: Array<{
    range?: {
      name: string
      cName: string
      rows: number
      axis: 'row'
      slices: Array<{ name: string; width: number; read: boolean; write: boolean }>
    }
    name: string
    wgsl: string
    groups: number[]
    reads: string[]
    writes: string[]
    [field: string]: unknown
  }>
  kernels: unknown[]
}
export interface Artifact {
  bytes: Uint8Array
  manifest: Manifest
}
export interface Inspector {
  readonly steps: number
  coverage(): Array<{
    id: number
    file: string
    line: number
    column: number
    fn: string
    hits: number
  }>
  watch(options?: {
    coverage?: boolean
    trace?: number
    step?: number
    line?: number
    file?: string
    skip?: number
  }): void
  history(): Array<Location & { fn: string; step: number }>
}
// Prefer native platform declarations when available. Node-only projects
// can type a Veyra module without adding every browser API to the project.
type Platform<K extends string, Fallback> = typeof globalThis extends {
  WebAssembly: Record<K, { prototype: infer T }>
}
  ? T
  : Fallback
export type WasmModule = Platform<'Module', object>
export type WasmGlobal = Platform<'Global', { value: number; valueOf(): number }>
export type WasmInstance = Platform<
  'Instance',
  {
    readonly exports: Record<
      string,
      ((...args: number[]) => number | void) | WasmGlobal | { readonly buffer: ArrayBuffer }
    >
  }
>
export type WasmImports = typeof globalThis extends {
  WebAssembly: { Instance: new (...args: infer A) => unknown }
}
  ? A[1]
  : Record<string, Record<string, unknown>>
export interface VM {
  module: WasmModule
  instance: WasmInstance
  exports: WasmInstance['exports']
  manifest: Manifest | null
  inspector?: Inspector
  arrays: Record<string, NumericView>
  call(name: string, ...args: Array<Argument | undefined>): ReturnValue
}
export interface Program extends VM {
  manifest: Manifest
}
export const version: string
export function format(source: string, options?: { file?: string }): string
export function supportsSIMD(): boolean
export function parse(
  source: string,
  name?: string,
): Array<{ kind: string; [key: string]: unknown }>
export function analyze(input: Source, options?: Options): { manifest: Manifest }
export function compile(input: Source, options?: Options): Artifact
export function load(input: Source, options?: Options): Program
export function readManifest(module: WasmModule): Manifest | null
export function instantiate(artifact: Artifact, imports?: WasmImports): Program
export function instantiate(
  artifact: Uint8Array | ArrayBuffer | WasmModule,
  imports?: WasmImports,
): VM
export function collection(vm: VM, name: string): CollectionView
export function saveWeights(vm: VM, name: string, mode?: 'f32' | 'int8'): Uint8Array
export function loadWeights(vm: VM, name: string, bytes: Uint8Array | ArrayBuffer): 'f32' | 'int8'
export function saveSafeTensors(vm: VM, name: string, prefixes?: string[]): Uint8Array
export function loadSafeTensors(
  vm: VM,
  name: string,
  bytes: Uint8Array | ArrayBuffer,
  prefixes?: string[],
): string
export interface PacketCodec<T extends object = Record<string, Argument>> {
  spec: Packet
  pack(record: T, out?: Uint8Array): Uint8Array
  unpack(bytes: Uint8Array | ArrayBuffer): T
}
export function packetCodec<T extends object = Record<string, Argument>>(
  vm: VM,
  name: string,
): PacketCodec<T>
export type FlowBackend = 'wasm' | 'workers' | 'webgpu'
export interface FlowOptions {
  backend?: FlowBackend | 'auto'
  workers?: number
  timeout?: number
  maxWorkerBytes?: number
  device?: object
  workerURL?: string | URL
  signal?: AbortSignal
}
export interface FlowRun {
  readonly name: string
  readonly backend: FlowBackend
  readonly workers: number
  readonly iterations: number
  readonly passes: number
  readonly inputBytes: number
  readonly outputBytes: number
  readonly extraBytes: number
  readonly milliseconds: number
}
export interface Flow {
  readonly backend: FlowBackend
  readonly reason: string
  readonly stages: readonly string[]
  readonly workers: number
  readonly extraBytes: number
  readonly last: FlowRun | null
  repeat(iterations: number, ...args: (number | undefined)[]): Promise<FlowRun>
  run(...args: (number | undefined)[]): Promise<FlowRun>
  dispose(): void
}
export function prepareFlow(vm: VM, name: string, options?: FlowOptions): Promise<Flow>
export interface Compute {
  backend: 'wasm' | 'webgpu'
  reason?: string
  repeat(times: number, ...args: Argument[]): Promise<void>
  run(...args: Argument[]): Promise<void>
  dispose(): void
}
export function prepareCompute(
  vm: VM,
  name: string,
  options?: { backend?: 'auto' | 'wasm' | 'webgpu'; device?: object },
): Promise<Compute>
/** Little-endian copy with one quiet NaN per format. Preserves all other bits. */
export function canonicalFloatBytes(values: Float32Array | Float64Array): Uint8Array
export class Timeline {
  constructor(vm: VM, options?: { steps?: number; maxBytes?: number })
  readonly capacity: number
  /** Bytes needed for a new frame at the current amount of reserved storage. */
  readonly width: number
  /** Bytes held by the retained snapshots, excluding unused slots and host objects. */
  readonly bytes: number
  /** Number of equally sized current frames that fit the budget. */
  readonly effectiveCapacity: number
  readonly length: number
  save(): void
  rewind(steps?: number): number
  clear(): void
}
export interface LiveResize {
  readonly name: string
  readonly kind: 'buffer' | 'mask'
  readonly before: number
  readonly after: number
}
export interface LiveUndoInfo {
  readonly state: 'current' | 'before-edit'
  readonly resized: readonly LiveResize[]
}
export interface LiveRollback {
  readonly trigger: 'undo' | 'call'
  readonly state: LiveUndoInfo['state'] | 'before-call'
  readonly reverted: boolean
  readonly progressReverted: boolean
  readonly discardedCalls: number
  readonly resized: readonly LiveResize[]
  readonly transferError?: string
}
export class LiveCallError extends Error {
  constructor(cause: unknown, rollback: LiveRollback)
  readonly reverted: boolean
  readonly progressReverted: boolean
  readonly rollback: LiveRollback
}
export class LiveModule {
  constructor(
    source: Source,
    options?: {
      budget?: number
      maxBytes?: number
      simd?: boolean
      optimize?: Options['optimize']
      checked?: boolean
      /** Runs synchronously on an isolated copy. Throw to reject the edit. */
      probe?: (vm: Program) => void
      /** Runs synchronously after a call. Throw to reject the result. */
      validate?: (vm: Program, name: string, value: ReturnValue) => void
    },
  )
  readonly source: Source
  readonly vm: Program
  readonly bytes: Uint8Array
  readonly canUndo: boolean
  readonly undoInfo: LiveUndoInfo | null
  readonly lastRollback: LiveRollback | null
  call(name: string, ...args: Array<Argument | undefined>): ReturnValue
  replace(source: Source): Program
  undo(): boolean
}
export interface SurfaceMesh {
  positions: Float32Array
  normals: Float32Array
  indices: Int32Array
  materials: Uint8Array
  vertices: number
  triangles: number
}
export interface DensityVolume {
  readonly spec: World & { kind: 'volume' }
  readonly solid: number
  readonly spacing: number
  readonly cells: Uint8Array
  readonly density: Float32Array
  readonly hit: { x: number; y: number; z: number; distance: number } | null
  dirtyChunks(): number[]
  markAll(): void
  detail(stride: number): boolean
  /** The next call reuses these buffers. Pass true as copy to keep a mesh. */
  mesh(chunk: number, style?: 0 | 1 | 2, copy?: boolean): SurfaceMesh
  clear(): void
  inside(x: number, y: number, z: number): boolean
  index(x: number, y: number, z: number): number
  chunkId(x: number, y: number, z: number): number
  get(x: number, y: number, z: number): number
  set(x: number, y: number, z: number, value: number, id?: number): boolean
  sample(x: number, y: number, z: number): number
  material(x: number, y: number, z: number): number
  ball(x: number, y: number, z: number, r: number, id?: number): number
  carve(x: number, y: number, z: number, r: number): number
  paint(x: number, y: number, z: number, r: number, id: number): number
  stroke(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    w: number,
    r: number,
    id?: number,
  ): number
  tunnel(x: number, y: number, z: number, u: number, v: number, w: number, r: number): number
  ray(x: number, y: number, z: number, u: number, v: number, w: number, limit: number): boolean
}
export function densityVolume(vm: VM, name: string): DensityVolume
export interface VoxelWorld {
  spec: World
  vm: VM
  cells: Uint8Array
  ids: Record<string, number>
  dirtyChunks(): number[]
  origin(chunk: number): [number, number, number]
  /** A borrowed view. Copy it before meshing another chunk. */
  mesh(chunk: number): Int32Array
  save(): Uint8Array
  restore(bytes: Uint8Array | ArrayBuffer): void
  inside(x: number, y: number, z: number): number
  get(x: number, y: number, z: number): number
  index(x: number, y: number, z: number): number
  set(x: number, y: number, z: number, id: number): number
  chunkId(x: number, y: number, z: number): number
  top(x: number, z: number): number
  markAll(): void
  rebuild(): void
  count(id: number): number
  neighbors(x: number, y: number, z: number): number
  noise(x: number, z: number, seed: number): number
  pick(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    reach: number,
  ): number
  overlaps(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number
  line(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): number
  ball(x: number, y: number, z: number, r: number, id: number): number
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): number
  replace(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    old: number,
    id: number,
  ): number
}
export function voxelWorld(vm: VM, name: string): VoxelWorld
export function decodeFace(
  word: number,
  extent: number,
): { x: number; y: number; z: number; dir: number; id: number; width: number; height: number }
