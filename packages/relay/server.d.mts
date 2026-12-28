export interface RelayHostOptions {
  port?: number
  container?: boolean
  origin?: string
  roomLimit?: number
  clientLimit?: number
}
export interface RelayHost {
  readonly origin: string
  readonly host: string
  readonly port: number
  readonly rooms: number
  readonly clients: number
  close(): Promise<void>
}
export function startServer(options?: RelayHostOptions): Promise<RelayHost>
export interface RelayTimings {
  ms: number
  p50: number
  p95: number
  p99: number
  callsPerSecond: number
  recordsPerSecond: number
}
export interface RelayTrial extends RelayTimings {
  calls: number
  verified: number
  bytesOut: number
  bytesIn: number
  services: Array<{ service: number; calls: number; verified: number; p95: number }>
}
export interface RelayReport {
  schema: 'veyra.relay.1'
  runtime: { node: string; platform: string; arch: string }
  host: '127.0.0.1'
  transport: 'WebSocket'
  compression: false
  services: 3
  serverThreads: 3
  window: number
  runs: number
  latency: string
  rows: Array<{
    format: 'binary' | 'json'
    count: number
    width: number
    callsPerService: number
    warmupPerService: number
    verified: number
    median: RelayTimings
    trials: RelayTrial[]
  }>
}
export function loopback(options?: {
  quick?: boolean
  progress?: (
    sample: RelayTrial & {
      format: 'binary' | 'json'
      run: number
      count: number
      width: number
    },
  ) => void
}): Promise<RelayReport>
