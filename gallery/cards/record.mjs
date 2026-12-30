import { instantiate, Timeline } from '../../src/index.mjs'
import { agrees, check, entries, integer, parse, regression } from '../recording.mjs'

// A share contains only a game number, named choices and a result.
// Recompute the result before offering to compare or resume another run.
const format = 'veyra.court.1'
const rivals = 'veyra.court.rivals.1'
const details = ['remembered', 'precedent', 'firstStrike', 'appeals', 'appealed']
export const courtBytes = 96 * 1024
export const courtLimit = 4096
const observations = [
  'hp',
  'cap',
  'foe',
  'maxFoe',
  'block',
  'armour',
  'roundNo',
  'act',
  'points',
  'edict',
  'charter',
  'changes',
  'intent',
  'power',
  'outcome',
  'extra',
  'last',
  'skipped',
  'strikes',
  'turns',
  'seed',
  'draws',
  'rival',
]
const streams = new Set(['seed', 'draws', 'rival'])

function command(vm, input) {
  const { exports: e, arrays: a } = vm
  entries(input, 3)
  const [kind, index, value] = input
  if (kind === 'appeal') {
    check(input.length === 1 && e.canAppeal())
    return () => check(e.appeal())
  }
  if (kind === 'finish') {
    check(input.length === 1 && !e.outcome.value)
    return () => e.finish()
  }
  check(input.length === 3)
  if (kind === 'seal') {
    integer(index, 1, 3)
    integer(value, 0, 1)
    check(e.outcome.value === 1 && !e.inherited(index))
    return () => check(e.seal(index, value))
  }
  integer(index, 0, 3)
  check(e.reason(index) === 0)
  if (kind === 'edict') {
    integer(value, 0, 3)
    check(a.hand[index] === 5 && e.available(value))
    return () => check(e.enact(index, value))
  }
  check(kind === 'play' && integer(value, 0, 4) === a.hand[index])
  return () => check(e.enact(index, 0))
}

export class Campaign {
  constructor(vm) {
    this.vm = vm
    this.e = vm.exports
    this.history = new Timeline(vm, { steps: 48 })
    this.start()
  }
  start(number = 0, rivalry = false) {
    integer(number, 0, 1000)
    check(!rivalry || number === 0)
    if (rivalry) this.e.rivalCourt()
    else if (number) check(this.e.challenge(number))
    else this.e.reset()
    this.history.clear()
    this.commands = []
    this.overflow = 0
  }
  act(...choice) {
    const apply = command(this.vm, choice)
    this.history.save()
    apply()
    if (this.commands.length < courtLimit) this.commands.push(choice)
    else this.overflow++
  }
  undo() {
    if (!this.history.rewind()) return false
    if (this.overflow) this.overflow--
    else this.commands.pop()
    return true
  }
  result() {
    const { arrays: a } = this.vm
    const values = Object.fromEntries(observations.map(key => [key, this.e[key].value]))
    if (this.e.rivalry.value) for (const key of details) values[key] = this.e[key].value
    return { ...values, hand: Array.from(a.hand), dealt: a.dealt[0], legal: a.legal[0] }
  }
  capture() {
    check(!this.overflow)
    return {
      format: this.e.rivalry.value ? rivals : format,
      trial: this.e.trial.value,
      commands: this.commands.map(a => a.slice()),
      result: this.result(),
    }
  }
  restore(text) {
    const verified = readCampaign(this.vm, text)
    this.start(verified.trial, verified.format === rivals)
    for (const move of verified.commands) this.act(...move)
  }
}

export function readCampaign(vm, text) {
  check(typeof text === 'string' && text.length <= courtBytes)
  const kind = JSON.parse(text)?.format
  check(kind === format || kind === rivals)
  const record = parse(text, kind, ['trial', 'commands', 'result'], courtBytes)
  integer(record.trial, 0, 1000)
  entries(record.commands, courtLimit)
  const copy = new Campaign(instantiate(vm.module))
  copy.start(record.trial, record.format === rivals)
  for (const move of record.commands) {
    entries(move, 3)
    copy.act(...move)
  }
  const verified = copy.capture()
  agrees(record.result, verified.result)
  return verified
}

export function isRival(run) {
  return Object.hasOwn(run.result, 'precedent')
}

// The left campaign is the current player. Only two actual victories on
// the same deal earn a comparison. The first different command explains
// where a decision changed even when the scores ultimately tie.
export function compareCampaigns(left, right) {
  if (left.trial !== right.trial || isRival(left) !== isRival(right)) return null
  let first = 0
  const stop = Math.min(left.commands.length, right.commands.length)
  while (first < stop) {
    const a = left.commands[first],
      b = right.commands[first]
    if (a.length !== b.length || a.some((v, i) => v !== b[i])) break
    first++
  }
  if (first === stop && left.commands.length === right.commands.length) first = -1
  const a = left.result,
    b = right.result
  const rank =
    a.outcome === 2 && b.outcome === 2 ? Math.sign(b.turns - a.turns || a.hp - b.hp) : null
  return { first, rank }
}

function literal(value) {
  return value === -2147483648 ? '(-2147483647 - 1)' : String(value)
}
export function courtProgram(source, record) {
  const { trial, commands, result } = record
  const rivalGame = record.format === rivals
  const lines = [rivalGame ? 'rivalCourt()' : trial ? 'challenge(' + trial + ')' : 'reset()']
  for (const [kind, i, value] of commands) {
    if (kind === 'play') lines.push('enact(' + i + ', 0)')
    if (kind === 'edict') lines.push('enact(' + i + ', ' + value + ')')
    if (kind === 'finish') lines.push('finish()')
    if (kind === 'appeal') lines.push('assert appeal()')
    if (kind === 'seal') lines.push('seal(' + i + ', ' + value + ')')
  }
  const assertions = ['trial == ' + trial]
  for (const name of observations) {
    const reading = streams.has(name) ? name + '.state' : name === 'skipped' ? 'int(skipped)' : name
    assertions.push(reading + ' == ' + literal(result[name]))
  }
  if (rivalGame) {
    assertions.push('rivalry')
    for (const key of details) {
      const name = key === 'appealed' ? 'int(appealed)' : key
      assertions.push(name + ' == ' + integer(result[key], 0, 65535))
    }
  }
  for (const [i, id] of result.hand.entries()) {
    assertions.push('hand[' + i + '] == ' + id)
    for (const mask of ['dealt', 'legal'])
      assertions.push(mask + '[' + i + '] == ' + Boolean(result[mask] & (1 << i)))
  }
  return regression(source, {
    name: 'courtReplay',
    title: 'recorded audience and final hand',
    commands: lines,
    output: 'hp',
    assertions,
  })
}
