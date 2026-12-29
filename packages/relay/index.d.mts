export interface RelayTransport {
  addEventListener(type: string, listener: (event: any) => void): void
  removeEventListener(type: string, listener: (event: any) => void): void
}
export interface RelayOptions {
  format?: 'binary' | 'json'
  maxInFlight?: number
  maxBuffered?: number
  /** Include local MessagePort queueing in the budget. Enable at both ends. */
  includeQueueTime?: boolean
}
export interface RelayServerOptions extends RelayOptions {
  replayLimit?: number
  replayBytes?: number
}
export interface RelayCallOptions {
  count?: number
  timeout?: number
  retries?: number
  retryAfter?: number
  signal?: AbortSignal
}
export interface RelayReply {
  service: number
  seq: number
  count: number
  width: number
  data: Uint8Array
}
export interface RelayRequest extends RelayReply {
  timeout: number
  /** Absolute deadline in the receiver’s performance.now() clock. */
  readonly deadline: number
  signal: AbortSignal
}
export type RelayHandler = (request: RelayRequest) => Uint8Array | PromiseLike<Uint8Array>
export interface RelayStats {
  received: number
  sent: number
  bytesIn: number
  bytesOut: number
  invalid: number
  pressure: number
  calls: number
  completed: number
  failed: number
  retried: number
  duplicates: number
  late: number
  peak: number
  /** Calls rejected before dispatch after their port budget expired. */
  expiredBeforeDispatch: number
  /** Completed results exceeding the permanent output ceiling. */
  repliesLimited: number
  /** Reply attempts rejected by the local transport or its capacity limit. */
  repliesDropped: number
}
export interface RelayClient {
  readonly pending: number
  readonly stats: RelayStats
  call(service: number, data: Uint8Array, options?: RelayCallOptions): Promise<RelayReply>
  close(): void
}
export interface RelayServer {
  readonly active: number
  readonly cachedBytes: number
  readonly stats: RelayStats
  close(): void
}
export class RelayError extends Error {
  code: string
  constructor(code: string, message?: string)
}
export function createClient(transport: RelayTransport, options?: RelayOptions): RelayClient
export function serve(
  transport: RelayTransport,
  handler?: RelayHandler,
  options?: RelayServerOptions,
): RelayServer
export function createSignalService(): (request: RelayRequest) => Uint8Array
export interface RoomMember {
  id: number
  name: string
  host: boolean
  online: boolean
  media: number
  hand: boolean
  muted: boolean
}
export type RoomSignal =
  { kind: 'retry'; id: string } | { kind: 'offer' | 'answer'; id: string; sdp: string }
export type RoomMessage =
  | { type: 'ping' | 'sync' | 'leave' }
  | { type: 'admit' | 'remove'; target: number }
  | { type: 'mute'; target: number; value: number }
  | { type: 'hand' | 'lock' | 'media'; value: number }
  | { type: 'chat'; text: string }
  | { type: 'signal'; target: number; signal: RoomSignal }
export type RoomEvent =
  | { type: 'welcome'; ticket: string; you: number }
  | { type: 'offline' }
  | { type: 'end' | 'notice'; reason: string }
  | { type: 'waiting'; you: number; revision: number; paused: boolean }
  | {
      type: 'state'
      you: number
      revision: number
      paused: boolean
      locked: boolean
      people: RoomMember[]
      lobby: RoomMember[]
    }
  | { type: 'chat'; from: number; name: string; text: string }
  | { type: 'signal'; from: number; signal: RoomSignal }
  | { type: 'pong'; revision: number }
export interface Room<Peer> {
  host(peer: Peer, name: string): boolean
  join(peer: Peer, name: string): boolean
  resume(peer: Peer, ticket: string): boolean
  receive(peer: Peer, message: RoomMessage): boolean
  disconnect(peer: Peer): boolean
  tick(): void
  close(reason?: string): void
  readonly size: number
  readonly started: boolean
  readonly ended: boolean
}
export function createRoom<Peer = string>(options: {
  send: (peer: Peer, event: RoomEvent) => void
  now?: () => number
}): Room<Peer>
