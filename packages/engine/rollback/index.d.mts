export const matchFormat: 'veyra.rollback.1'
export const limits: Readonly<{
  players: 4
  frames: 36000
  prediction: 120
  sourceBytes: number
  historyBytes: number
  recordingBytes: number
  packetBytes: 156
}>
export type MatchStatus = 'running' | 'waiting' | 'verifying' | 'finished' | 'fault' | 'closed'
export type MatchCode =
  | 'packet'
  | 'game'
  | 'room'
  | 'seat'
  | 'range'
  | 'memory'
  | 'rules'
  | 'conflict'
  | 'desync'
  | 'simulation'
  | 'recording'
  | 'lead'
  | 'closed'
export class MatchError extends Error {
  code: MatchCode
  details: Record<string, number>
  constructor(code: MatchCode, message: string, details?: Record<string, number>)
}
export interface LocalOptions {
  seat?: number
  room?: number
  budget?: number
  maxHistory?: number
}
export interface MatchOptions extends LocalOptions {
  players?: number
  hz?: number
  frames?: number
  prediction?: number
}
export interface MatchRecording {
  format: typeof matchFormat
  game: number
  players: number
  frames: number
  hz: number
  prediction: number
  tick: number
  commands: [number, number][]
  checks: [number, number][]
  tape: number
}
export interface InputPacket {
  game: number
  room: number
  seat: number
  players: number
  tick: number
  confirmed: number
  hash: number
  acks: number[]
  first: number
  inputs: Uint8Array
}
export interface MatchStats {
  packets: number
  bytes: number
  received: number
  duplicates: number
  corrections: number
  replayed: number
  largest: number
  waits: number
  acknowledged: number[]
  receivedThrough: number[]
  checkedThrough: number[]
  pending: number
  historyBytes: number
  capacityBytes: number
}
export interface MatchSnapshot {
  tick: number
  confirmed: number
  hash: number
  confirmedHash: number
  values: Record<string, number | boolean>
  fields: Record<string, Int32Array | Uint8Array | Float32Array | Float64Array>
}
export interface MatchStep {
  advanced: boolean
  tick: number
  confirmed: number
  status: MatchStatus
  packet: Uint8Array
}
export interface Delivery {
  seat: number
  accepted: number
  replayed: number
  rewind: number
  previous: number
  actual: number
  before: number
  after: number
  tick: number
  confirmed: number
  status: MatchStatus
}
export function readMatch(input: unknown): MatchRecording
export function inspectPacket(bytes: Uint8Array | ArrayBuffer): InputPacket
export function verifyMatch(
  source: string,
  input: MatchRecording | string,
  options?: LocalOptions,
): MatchSnapshot
export class Rollback {
  constructor(source: string, options?: MatchOptions)
  readonly game: number
  readonly room: number
  readonly players: number
  readonly seat: number
  readonly hz: number
  readonly frames: number
  readonly prediction: number
  readonly tick: number
  readonly confirmed: number
  readonly checked: number
  readonly status: MatchStatus
  readonly stats: MatchStats
  readonly fault: {
    code: MatchCode
    message: string
    tick?: number
    seat?: number
    local?: number
    remote?: number
  } | null
  snapshot(): MatchSnapshot
  step(input?: number): MatchStep
  heartbeat(): Uint8Array
  receive(bytes: Uint8Array | ArrayBuffer, expectedSeat?: number): Delivery
  recording(through?: number): MatchRecording
  static resume(source: string, input: MatchRecording | string, options?: LocalOptions): Rollback
  dispose(): void
}
export class MatchReplay {
  constructor(source: string, input: MatchRecording | string, options?: LocalOptions)
  readonly tick: number
  readonly length: number
  seek(tick: number): MatchSnapshot
  dispose(): void
}
export interface MatchComparison {
  equalThrough: number
  identical: boolean
  first: {
    tick: number
    inputs: { seat: number; left: number; right: number }[]
    changed: number
    fields: {
      field: string
      index: number | null
      left: number | boolean
      right: number | boolean
    }[]
    leftHash: number
    rightHash: number
  } | null
}
export function compareMatches(
  source: string,
  left: MatchRecording | string,
  right: MatchRecording | string,
  options?: LocalOptions,
): MatchComparison
