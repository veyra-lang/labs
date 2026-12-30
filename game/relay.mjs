// Files carry controller words only. Reconstruct the right lane on a fresh
// stock simulation before making it available to the active player.
import { load } from '../src/index.mjs'

const shape = ['format', 'course', 'commands', 'hits', 'score', 'receipt']
const accepted = new WeakSet()
export const wingLimit = 96 * 1024
export const isWing = value => accepted.has(value)
const check = ok => {
  if (!ok) throw Error('Choose a complete Skyline wing file. Its inputs must replay to the finish.')
}
function starter(sources, course) {
  check(Number.isSafeInteger(course) && course >= 0 && course <= 65535)
  const vm = load(
    ['profile', 'flight', 'bridge'].map(name => ({ name: name + '.vey', source: sources[name] })),
    { simd: false },
  )
  check(vm.exports.sendWing(course))
  return vm
}
function encode(course, commands, f) {
  check(f.sending.value && f.outcome.value === 1 && f.gate.value === 24)
  const result =
    JSON.stringify({
      format: 'veyra.wing.1',
      course,
      commands,
      hits: f.hits.value,
      score: f.points.value,
      receipt: f.wingReceipt.value,
    }) + '\n'
  check(result.length <= wingLimit)
  return result
}
export function saveWing(sim) {
  check(sim.recordable && sim.profile === sim.sources.profile && sim.stride === 1)
  return encode(sim.course, sim.tape, sim.f)
}
export function sampleWing(sources, course) {
  const { exports: f } = starter(sources, course)
  const commands = []
  while (!f.outcome.value && commands.length < 9600) {
    const command = f.practiceWord()
    check(f.sendStep(command))
    commands.push(command)
  }
  return readWing(sources, encode(course, commands, f))
}
export function readWing(sources, text) {
  check(typeof text === 'string' && text.length > 0 && text.length <= wingLimit)
  let record
  try {
    record = JSON.parse(text)
  } catch {
    check(false)
  }
  check(
    record?.format === 'veyra.wing.1' &&
      Object.keys(record).length === shape.length &&
      shape.every(k => Object.hasOwn(record, k)),
  )
  const { course, commands, hits, score, receipt } = record
  check(Array.isArray(commands) && commands.length > 0 && commands.length <= 9600)
  check([hits, score, receipt].every(n => Number.isSafeInteger(n) && (n | 0) === n))
  check(commands.every(n => Number.isInteger(n) && n >= 0 && n < 131072))
  const { exports: f, arrays } = starter(sources, course)
  // Playback only reads this small profile. It is not part of the 960
  // rewind snapshots. No external code or model is loaded from the file.
  const path = load(sources.relay, { file: 'relay.vey', simd: false })
  const e = path.exports
  const keep = () => check(e.append(f.legPosition(), f.x.value, f.y.value, f.roll.value))
  keep()
  for (const word of commands) {
    check(f.sendStep(word))
    keep()
  }
  check(
    f.outcome.value === 1 &&
      f.gate.value === 24 &&
      f.hits.value === hits &&
      f.points.value === score &&
      f.wingReceipt.value === receipt,
  )
  path.arrays.made.set(arrays['ring.result'])
  const sample = Object.freeze({
    get x() {
      return e.wx.value
    },
    get y() {
      return e.wy.value
    },
    get bank() {
      return e.bank.value
    },
    get hit() {
      return !!e.success.value
    },
    get seconds() {
      return e.wingTime.value
    },
  })
  const wing = Object.freeze({
    course,
    hits,
    score,
    steps: commands.length,
    seconds: f.clock.value,
    receipt,
    gates: Object.freeze(Array.from(path.arrays.made)),
    at(position, gate) {
      check(e.locate(position, gate))
      return sample
    },
  })
  accepted.add(wing)
  return wing
}
