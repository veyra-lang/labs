import { instantiate } from '../../src/index.mjs'
import { agrees, check, entries, integer, parse, real, regression, scalar } from '../recording.mjs'

const format = 'veyra.echo.1'
const festival = 'veyra.echo.festival.1'
const nightFormat = 'veyra.echo.night.1'
const patrolReals = ['watchX', 'watchY', 'faceX', 'faceY', 'noiseX', 'noiseY']
const patrolInts = [
  'noteAt',
  'lastBell',
  'stepCount',
  'onBrass',
  'heard',
  'startled',
  'pursuit',
  'suspicion',
  'seenActor',
  'alarmAt',
  'sealedAway',
]
export function watchState(get) {
  return Object.fromEntries([...patrolReals, ...patrolInts].map(field => [field, get(field)]))
}
export const reelBytes = 384 * 1024

// A take records decisions and durations. Replacing a take drops the
// abandoned commands, so even repeated retakes fit the five-strip limit.
export class Reels {
  constructor(vm, stage = 1) {
    this.vm = vm
    this.e = vm.exports
    this.a = vm.arrays
    this.reset(stage)
  }
  get(key) {
    return this.e[key].value
  }
  reset(stage) {
    this.e.init(stage)
    this.takes = [[]]
  }
  premiere(n) {
    check(this.e.premiere(integer(n, 1, 50)))
    this.takes = [[]]
  }
  finished() {
    return this.get('won') || this.get('failed')
  }
  walk(x, y) {
    if (this.finished() || this.get('exchange') >= 0) return false
    const list = this.takes.at(-1)
    // Only the last destination matters between consecutive frames.
    while (list.length && list.at(-1).length < 3) list.pop()
    list.push([Math.fround(x), Math.fround(y)])
    this.e.walk(x, y)
    return true
  }
  wait() {
    if (this.finished()) return false
    const list = this.takes.at(-1)
    if (list.at(-1)?.length !== 0) list.push([])
    this.e.waitHere()
    return true
  }
  cut() {
    if (this.finished() || !this.get('tick')) return false
    const index = this.get('take')
    this.e.cut()
    if (this.get('take') === index && !this.get('failed')) return false
    this.takes[index].push(['cut'])
    if (this.get('take') > index) this.takes.push([])
    return true
  }
  undo() {
    if (this.get('won')) return
    this.e.undo()
    const take = this.get('take')
    this.takes.length = take
    this.takes.push([])
  }
  step(dx, dy) {
    if (this.finished() || (!this.get('recording') && !dx && !dy)) return false
    const index = this.get('take')
    const list = this.takes[index]
    const prev = list.at(-1)
    if (prev?.length === 3 && prev[0] === dx && prev[1] === dy) prev[2]++
    else list.push([dx, dy, 1])
    this.e.step(dx, dy)
    if (this.get('take') > index) this.takes.push([])
    return true
  }
  sample() {
    const read = key => this.get(key)
    const points = Array.from({ length: read('take') + 1 }, (_, i) => [
      this.a['actor.x'][i],
      this.a['actor.y'][i],
    ])
    const opened = Array.from(this.a['plate.open'].slice(0, read('gates')))
    const s = { tick: read('tick'), owner: read('owner'), points, opened }
    if (read('booking'))
      s.pass = {
        x: read('permitX'),
        y: read('permitY'),
        punched: read('punched'),
        ready: this.e.needPass(),
        late: read('badCue'),
      }
    if (this.e.night()) s.guard = watchState(read)
    return s
  }
  capture() {
    const result = this.sample()
    for (const key of [
      'won',
      'failed',
      'take',
      'courier',
      'meeting',
      'departing',
      'exchange',
      'recording',
      'moving',
      'returned',
      'armed',
    ])
      result[key] = this.get(key)
    if (this.e.night()) {
      // Check every cue, even if a later call led the guard back to the
      // same final pose. Playback still reads only the original commands.
      result.footprints = []
      for (let k = 0; k < this.a.footsteps.length; k++) {
        const pad = this.a.footsteps[k]
        if (pad) result.footprints.push([k, pad, this.a['film.x'][k], this.a['film.y'][k]])
      }
    }
    const roll = this.get('booking')
    if (roll) {
      result.crew = this.e.crewTime()
      result.grade = this.e.printScore()
    }
    return {
      format: roll ? festival : this.e.night() ? nightFormat : format,
      ...(roll ? { roll } : {}),
      stage: this.get('stage'),
      hz: 60,
      takes: structuredClone(this.takes),
      result,
    }
  }
}
function validated(text) {
  check(typeof text === 'string' && text.length <= reelBytes)
  const kind = JSON.parse(text)?.format
  const tour = kind === festival
  check(kind === format || kind === nightFormat || tour)
  const film = parse(
    text,
    kind,
    ['stage', 'hz', 'takes', 'result', ...(tour ? ['roll'] : [])],
    reelBytes,
  )
  if (tour) integer(film.roll, 1, 50)
  const live = kind === nightFormat || (tour && film.stage >= 4)
  integer(film.stage, live ? 4 : 1, live ? 6 : 3)
  check(film.hz === 60 && entries(film.takes, live ? (film.stage === 6 ? 3 : 2) : 5).length > 0)
  for (const list of film.takes) {
    let frames = 0
    for (const row of entries(list, 2163)) {
      const n = entries(row, 3).length
      if (n === 1) check(row[0] === 'cut')
      if (n === 2) {
        scalar(row[0], 0, 960)
        scalar(row[1], 0, 392)
      }
      if (n === 3) {
        integer(row[0], -1, 1)
        integer(row[1], -1, 1)
        frames += integer(row[2], 1, 720)
        check(frames <= 720)
      }
    }
  }
  return film
}
function run(reels, film, collect = false) {
  if (film.roll) reels.premiere(film.roll)
  else reels.reset(film.stage)
  const shots = []
  for (const [index, list] of film.takes.entries()) {
    check(reels.get('take') === index)
    if (collect) shots.push([reels.sample()])
    for (const row of list) {
      check(reels.get('take') === index)
      if (!row.length) check(reels.wait())
      else if (row.length === 1) check(reels.cut())
      else if (row.length === 2) check(reels.walk(...row))
      else
        for (let j = 0; j < row[2]; j++) {
          check(reels.get('take') === index && reels.step(row[0], row[1]))
          if (collect && reels.get('take') === index) shots[index].push(reels.sample())
        }
    }
  }
  return shots
}
export function screening(vm, text, collect = false) {
  const film = validated(text)
  const ghost = new Reels(instantiate(vm.module))
  const shots = run(ghost, film, collect)
  agrees(film, ghost.capture())
  return { film, shots }
}
export function restoreReels(reels, text, expectedRoll) {
  const { film } = screening(reels.vm, text)
  if (expectedRoll !== undefined && (film.roll ?? 0) !== expectedRoll)
    throw Error(
      film.roll
        ? 'Open campaign level ' + film.roll + ' before loading this reel.'
        : 'Choose Original game before loading this reel.',
    )
  run(reels, film)
}
export function reelProof(source, file) {
  const film = validated(JSON.stringify(file))
  const lines = [film.roll ? 'premiere(' + film.roll + ')' : 'init(' + film.stage + ')']
  for (const list of film.takes)
    for (const cmd of list) {
      if (!cmd.length) lines.push('waitHere()')
      else if (cmd.length === 1) lines.push('cut()')
      else if (cmd.length === 2) lines.push('walk(' + cmd.map(real).join(', ') + ')')
      else lines.push('repeat ' + cmd[2] + ' { step(' + real(cmd[0]) + ', ' + real(cmd[1]) + ') }')
    }
  const assertions = []
  for (const key of ['won', 'failed', 'recording', 'moving', 'returned', 'armed'])
    assertions.push(key + ' == ' + !!integer(film.result[key], 0, 1))
  for (const key of ['take', 'tick', 'owner', 'courier', 'meeting', 'departing', 'exchange'])
    assertions.push(key + ' == ' + integer(film.result[key], -1, 850))
  for (const [i, pair] of entries(film.result.points, 5).entries()) {
    const [x, y] = entries(pair, 2)
    assertions.push(
      'actor[' +
        i +
        '].x == ' +
        real(scalar(x, 0, 960)) +
        ' && actor[' +
        i +
        '].y == ' +
        real(scalar(y, 0, 392)),
    )
  }
  if (film.roll) {
    assertions.push(
      'booking == ' + film.roll,
      'stage == ' + film.stage,
      'crewTime() == ' + integer(film.result.crew, 0, 720),
      'printScore() == ' + integer(film.result.grade, -1, 3),
      'punched == ' + !!integer(film.result.pass.punched, 0, 1),
    )
  }
  if (film.stage >= 4) {
    const guard = film.result.guard
    for (const step of entries(film.result.footprints, 720)) {
      check(entries(step, 4).length === 4)
      const [k, pad, x, y] = step
      const i = integer(k, 0, 719)
      assertions.push('footsteps[' + i + '] == ' + integer(pad, 1, 2))
      assertions.push(
        'film[' +
          i +
          '].x == ' +
          real(scalar(x, 0, 960)) +
          ' && film[' +
          i +
          '].y == ' +
          real(scalar(y, 0, 392)),
      )
    }
    for (const k of patrolReals) assertions.push(k + ' == ' + real(scalar(guard[k], -1, 960)))
    for (const k of patrolInts) {
      const name = k === 'sealedAway' ? 'int(sealedAway)' : k
      assertions.push(name + ' == ' + integer(guard[k], -1, 720))
    }
    assertions.push('plate[0].open == ' + !!integer(film.result.opened[0], 0, 1))
  }
  return regression(source, {
    name: 'playReels',
    title:
      film.format === nightFormat
        ? 'recorded steps, guard and outcome'
        : 'recorded handover and exit',
    commands: lines,
    output: 'tick',
    assertions,
  })
}
