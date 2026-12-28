import { bounded, limits, MatchError, mix } from './wire.mjs'

export const matchFormat = 'veyra.rollback.1'
function invalid() {
  throw new MatchError(
    'recording',
    'Expected a complete Veyra rollback recording with valid commands and checksums.',
  )
}
const names = [
  'format',
  'game',
  'players',
  'frames',
  'hz',
  'prediction',
  'tick',
  'commands',
  'checks',
  'tape',
]
const pair = v => Array.isArray(v) && v.length === 2
const u32 = v => bounded(v, 0, 0xffffffff, 'checksum')
export function readMatch(input) {
  if (typeof input === 'string') {
    if (
      input.length > limits.recordingBytes ||
      new TextEncoder().encode(input).length > limits.recordingBytes
    )
      invalid()
    try {
      input = JSON.parse(input)
    } catch {
      invalid()
    }
  }
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    input.format !== matchFormat ||
    Object.keys(input).some(k => !names.includes(k))
  )
    invalid()
  const game = u32(input.game),
    players = bounded(input.players, 2, limits.players, 'players'),
    frames = bounded(input.frames, 1, limits.frames, 'match length'),
    hz = bounded(input.hz, 1, 240, 'ticks per second'),
    prediction = bounded(input.prediction, 1, limits.prediction, 'prediction window'),
    tick = bounded(input.tick, 0, frames, 'recorded ticks')
  if (
    !Array.isArray(input.commands) ||
    input.commands.length > tick ||
    !Array.isArray(input.checks) ||
    input.checks.length !== Math.ceil(tick / 30) + 1
  )
    invalid()
  const commands = []
  let length = 0,
    tape = 0x811c9dc5
  for (const entry of input.commands) {
    if (!pair(entry)) invalid()
    const word = bounded(entry[0], -2147483648, 2147483647, 'input')
    const n = bounded(entry[1], 1, tick - length, 'run length')
    if (players < 4 && word >>> (8 * players) !== 0) invalid()
    for (let i = 0; i < n; i++) tape = mix(tape, word)
    commands.push([word, n])
    length += n
  }
  if (length !== tick || tape !== u32(input.tape)) invalid()
  const checks = []
  for (const [i, row] of input.checks.entries()) {
    if (!pair(row) || row[0] !== Math.min(tick, i * 30)) invalid()
    checks.push([row[0], u32(row[1])])
  }
  return {
    format: matchFormat,
    game,
    players,
    frames,
    hz,
    prediction,
    tick,
    commands,
    checks,
    tape,
  }
}
export function record(config, game, applied, hashes, tick) {
  const { players, frames, hz, prediction } = config
  const commands = [],
    checks = [[0, hashes[0]]]
  let tape = 0x811c9dc5
  for (let i = 1; i <= tick; i++) {
    const word = applied[i]
    if (commands.at(-1)?.[0] === word) commands[commands.length - 1][1]++
    else commands.push([word, 1])
    if (i % 30 === 0 || i === tick) checks.push([i, hashes[i]])
    tape = mix(tape, word)
  }
  return {
    format: matchFormat,
    game,
    players,
    frames,
    hz,
    prediction,
    tick,
    commands,
    checks,
    tape,
  }
}
