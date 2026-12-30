import { instantiate } from '../../src/index.mjs'
import { agrees, check, entries, integer, parse, real, regression, scalar } from '../recording.mjs'

const format = 'veyra.runes.1'
const guardFormat = 'veyra.runes.guardian.1'
export const bookBytes = 512 * 1024
const dt = 1 / 120
const count = array => array.reduce((n, k) => n + Number(k !== 0), 0)
const maxFrames = 14400
const maxStrokes = 64
const maxPoints = 10240

export function channelReadings(vm) {
  const { exports: e, arrays: a } = vm
  return {
    left: e.leftPool.value,
    right: e.rightPool.value,
    wet: count(a['stream.wet']),
    powered: count(a['stream.powered']),
    drops: count(a['rain.alive']),
  }
}

function trace(vm, points) {
  const e = vm.exports
  e.begin()
  for (let i = 0; i < points.length; i += 2) e.plot(points[i], points[i + 1])
}
function base(vm) {
  // The normalised samples are the only learned material. No network
  // weights, executable expressions or game state are imported.
  return Array.from(vm.arrays.runes)
}
function learned(vm, templates) {
  vm.arrays.runes.set(templates)
  vm.exports.train()
  vm.exports.start()
}

export class Journal {
  constructor(vm) {
    this.vm = vm
    this.e = vm.exports
    this.a = vm.arrays
    this.reset()
  }
  get(key) {
    return this.e[key].value
  }
  reset() {
    this.e.reset()
    this.start(false)
  }
  start(refresh = true, guardian = !!this.get('guardian')) {
    if (refresh) {
      this.e.train()
      if (guardian) this.e.guardTrial()
      else this.e.start()
    }
    this.templates = base(this.vm)
    this.frames = 0
    this.commands = []
    this.changes = []
    this.samples = []
    this.flows = []
    this.total = 0
    this.overflow = false
  }
  step() {
    const effect = this.get('effect')
    // The final cast is the last game input. Later animation frames do
    // not extend the saved trial.
    if (this.get('result') || (!this.get('running') && !effect)) return false
    this.e.step(dt)
    this.frames++
    if (effect === 1 && this.get('effect') === 0 && this.flows.length < 12) {
      const quiet = channelReadings(this.vm)
      this.flows.push({ frame: this.frames, ...quiet })
    }
    return true
  }
  cast(id = -1) {
    if (this.get('result') || this.get('effect')) return false
    const n = this.get('points')
    const points = []
    for (let i = 0; i < n; i++) points.push(this.a['path.x'][i], this.a['path.y'][i])
    const target = this.get('goal')
    const from = (id < 0 ? target : id) * 40
    const template = this.a.runes.slice(from, from + 40)
    const accepted = id < 0 ? true : !!this.e.custom(id)
    if (id < 0) this.e.cast()
    if (this.overflow || this.commands.length >= maxStrokes || this.total + n > maxPoints) {
      this.overflow = true
      return accepted
    }
    this.total += n
    this.commands.push([this.frames, id, points])
    this.samples.push(template)
    const recognized = id < 0 ? this.get('last') : id
    const confidence = recognized < 0 || id >= 0 ? 0 : Math.round(this.get('confidence') * 100)
    this.changes.push([
      target,
      recognized,
      confidence,
      id >= 0 ? (accepted ? 2 : -3) : this.get('feedback'),
    ])
    return accepted
  }
  capture() {
    check(!this.overflow && this.frames <= maxFrames)
    const result = channelReadings(this.vm)
    for (const key of [
      'result',
      'ritual',
      'goal',
      'roundNo',
      'hearts',
      'lit',
      'bestStreak',
      'streak',
      'effect',
      'ridge',
    ])
      result[key] = this.get(key)
    const guard = this.get('guardian')
    if (guard)
      for (const key of ['slope', 'targetBank', 'pour', 'turns', 'misdirected'])
        result[key] = this.get(key)
    return {
      format: guard ? guardFormat : format,
      hz: 120,
      frames: this.frames,
      templates: this.templates.slice(),
      strokes: structuredClone(this.commands),
      recognized: structuredClone(this.changes),
      flows: structuredClone(this.flows),
      result,
    }
  }
}

function validated(text) {
  check(typeof text === 'string' && text.length <= bookBytes)
  const kind = JSON.parse(text)?.format
  check(kind === format || kind === guardFormat)
  const data = parse(
    text,
    kind,
    ['hz', 'frames', 'templates', 'strokes', 'recognized', 'flows', 'result'],
    bookBytes,
  )
  check(data.hz === 120)
  integer(data.frames, 0, maxFrames)
  check(entries(data.templates, 120).length === 120)
  for (const n of data.templates) scalar(n, -1.00001, 1.00001)
  for (let index = 0; index < 3; index++) {
    const x = [],
      y = []
    for (let k = 0; k < 40; k += 2) {
      x.push(data.templates[index * 40 + k])
      y.push(data.templates[index * 40 + k + 1])
    }
    const centred = axis => Math.abs(Math.max(...axis) + Math.min(...axis)) < 0.00005
    check(centred(x) && centred(y) && Math.max(...x, ...y) > 0.9999)
  }
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < i; j++) {
      let forward = 0,
        reverse = 0
      for (let n = 0; n < 40; n++) {
        const v = data.templates[i * 40 + n]
        forward += (v - data.templates[j * 40 + n]) ** 2
        reverse += (v - data.templates[j * 40 + 38 - (n & ~1) + (n & 1)]) ** 2
      }
      check(Math.min(forward, reverse) > 0.0009)
    }
  let previous = 0,
    total = 0
  for (const row of entries(data.strokes, maxStrokes)) {
    check(entries(row, 3).length === 3)
    const [frame, id, points] = row
    previous = integer(frame, previous, data.frames)
    integer(id, -1, 2)
    entries(points, 1024)
    check(points.length % 2 === 0 && (total += points.length / 2) <= maxPoints)
    for (const n of points) scalar(n, -1.101, 1.101)
  }
  entries(data.recognized, maxStrokes)
  entries(data.flows, 12)
  return data
}
function run(book, file) {
  learned(book.vm, file.templates)
  if (file.format === guardFormat) book.e.guardTrial()
  book.start(false)
  function reach(tick) {
    while (book.frames < tick) check(book.step())
  }
  for (const [i, [frame, id, points]] of file.strokes.entries()) {
    reach(frame)
    trace(book.vm, points)
    check(book.cast(id) === (id < 0 || file.recognized[i]?.[3] === 2))
    book.e.feedback.value = 0
  }
  reach(file.frames)
}
export function verifyJournal(vm, text) {
  const data = validated(text)
  const copy = new Journal(instantiate(vm.module))
  run(copy, data)
  agrees(data, copy.capture())
  return copy
}
export function restoreJournal(book, text) {
  const copy = verifyJournal(book.vm, text)
  run(book, copy.capture())
}

export function glyphProof(source, file) {
  const record = validated(JSON.stringify(file))
  const commands = record.templates.map((value, i) => 'runes[' + i + '] = ' + real(value))
  const guarded = record.format === guardFormat
  commands.push('train()', guarded ? 'guardTrial()' : 'start()')
  let tick = 0
  function reach(target) {
    if (target > tick) commands.push('repeat ' + (target - tick) + ' { step(1.0 / 120.0) }')
    tick = target
  }
  for (const [i, [at, id, points]] of record.strokes.entries()) {
    reach(at)
    commands.push('begin()')
    for (let i = 0; i < points.length; i += 2)
      commands.push('plot(' + real(points[i]) + ', ' + real(points[i + 1]) + ')')
    commands.push(
      id < 0
        ? 'cast()'
        : 'assert ' + (record.recognized[i]?.[3] === 2 ? '' : '!') + 'custom(' + id + ')',
    )
  }
  reach(record.frames)
  const assertions = [
    'result',
    'ritual',
    'goal',
    'roundNo',
    'hearts',
    'lit',
    'bestStreak',
    'streak',
    'effect',
  ].map(key => key + ' == ' + integer(record.result[key], -1, 12))
  assertions.push(
    'leftPool == ' + integer(record.result.left, 0, 48),
    'rightPool == ' + integer(record.result.right, 0, 48),
  )
  assertions.push('ridge == ' + !!integer(record.result.ridge, 0, 1))
  if (guarded) {
    assertions.push('guardian')
    for (const key of ['slope', 'targetBank', 'pour', 'turns', 'misdirected'])
      assertions.push(key + ' == ' + integer(record.result[key], -1, 12))
  }
  return regression(source, {
    name: 'playRitual',
    title: 'recorded glyphs and flowing water',
    commands,
    output: 'roundNo',
    assertions,
  })
}

// The field experiment uses the same Veyra rules in a separate instance.
// The only change in the first pair is whether a ridge exists before rain.
export function fieldTrial(vm, mode) {
  integer(mode, 0, 2)
  const copy = instantiate(vm.module),
    e = copy.exports
  e.reset()
  const glyph = kind => {
    trace(copy, copy.arrays.runes.slice(kind * 40, kind * 40 + 40))
    check(e.cast() === kind)
  }
  const advance = frames => {
    for (let i = 0; i < frames; i++) e.step(dt)
  }
  if (mode === 2) {
    for (let i = 0; i < 2; i++) {
      glyph(0)
      glyph(1)
      advance(160)
      glyph(2)
      advance(103)
    }
  }
  if (mode !== 0) glyph(0)
  glyph(1)
  // The lens scrubs a small strip of observed samples. It never writes
  // a saved frame or test coordinates back into either running machine.
  const strip = []
  for (let frame = 0; frame <= 229; frame++) {
    if (frame === 161) glyph(2)
    if (frame) advance(1)
    const a = {}
    for (const key of [
      'rain.x',
      'rain.y',
      'rain.vx',
      'rain.vy',
      'rain.alive',
      'stream.wet',
      'stream.powered',
    ])
      a[key] = copy.arrays[key].slice()
    const sample = {}
    for (const key of ['ridge', 'lit', 'effect', 'ritual', 'age', 'leftPool', 'rightPool'])
      sample[key] = e[key].value
    strip.push({ view: { a, e, get: key => sample[key] }, readings: channelReadings(copy) })
  }
  return { inspect: frame => strip[integer(frame, 0, 229)] }
}
