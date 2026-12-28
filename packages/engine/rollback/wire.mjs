// Deterministic FNV-1a checksums diagnose divergent simulation state and
// malformed packets. A checksum neither authenticates a sender nor proves
// fair play. Bind each transport to its assigned seat.
export const limits = Object.freeze({
  players: 4,
  frames: 36000,
  prediction: 120,
  sourceBytes: 192 * 1024,
  historyBytes: 16 * 1024 * 1024,
  recordingBytes: 2 * 1024 * 1024,
  packetBytes: 156,
})
export class MatchError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'MatchError'
    this.code = code
    this.details = details
  }
}
export function bounded(value, min, max, key) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new MatchError('range', 'Expected ' + key + ' from ' + min + ' through ' + max + '.')
  return value
}
export function mix(hash, value) {
  return Math.imul(hash ^ value, 0x01000193) >>> 0
}
export function sum(bytes, seed = 0x811c9dc5, length = bytes.length) {
  let hash = seed
  for (let i = 0; i < length; i++) hash = mix(hash, bytes[i])
  return hash
}
export function signature(source, settings) {
  const { players, frames, hz, prediction } = settings
  return sum(
    new TextEncoder().encode(
      ['veyra.rollback.1', players, frames, hz, prediction, source].join('\n'),
    ),
  )
}

const magic = 0x31425256
const header = 32
const overhead = header + 4
export function encode({ game, room, seat, players, tick, confirmed, hash, acks, history, first }) {
  const count = tick - first + 1
  const out = new Uint8Array(overhead + count)
  const data = new DataView(out.buffer)
  data.setUint32(0, magic, true)
  data.setUint32(4, game, true)
  data.setUint32(8, room, true)
  data.setUint32(12, hash, true)
  data.setUint16(16, tick, true)
  data.setUint16(18, confirmed, true)
  for (let i = 0; i < players; i++) data.setUint16(20 + i * 2, acks[i], true)
  out[28] = players
  out[29] = seat
  out[30] = count
  for (let i = 0; i < count; i++) out[header + i] = history[(first + i) * players + seat]
  data.setUint32(header + count, sum(out, undefined, header + count), true)
  return out
}
function bad() {
  throw new MatchError('packet', 'Invalid or damaged rollback packet.')
}
export function inspectPacket(input) {
  if (!(input instanceof Uint8Array || input instanceof ArrayBuffer)) bad()
  if (input.byteLength < overhead || input.byteLength > limits.packetBytes) bad()
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const word = i => data.getUint32(i, true)
  const short = i => data.getUint16(i, true)
  const players = bytes[28],
    seat = bytes[29],
    count = bytes[30]
  const end = header + count
  if (
    word(0) !== magic ||
    bytes[31] !== 0 ||
    end + 4 !== bytes.length ||
    word(end) !== sum(bytes, undefined, end)
  )
    bad()
  if (players < 2 || players > 4 || seat >= players) bad()
  const tick = short(16),
    confirmed = short(18)
  if (tick > limits.frames || count > tick || (!count && tick)) bad()
  const acks = []
  for (let i = 0; i < 4; i++) {
    const t = short(20 + i * 2)
    if (i < players) acks.push(t)
    else if (t !== 0) bad()
  }
  if (acks[seat] !== tick || Math.min(...acks) !== confirmed || Math.max(...acks) > limits.frames)
    bad()
  return {
    game: word(4),
    room: word(8),
    hash: word(12),
    tick,
    confirmed,
    players,
    seat,
    acks,
    first: tick - count + 1,
    inputs: Uint8Array.from(bytes.subarray(header, end)),
  }
}
