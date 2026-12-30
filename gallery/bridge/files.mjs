import { instantiate } from '../../src/index.mjs'

const format = 'veyra.bridge.1'
const dispatch = 'veyra.bridge.2'
export const maxBytes = 16384
const read = (vm, key) => vm.exports[key].value

function integer(x, min, max) {
  if (!Number.isInteger(x) || x < min || x > max) throw RangeError('Invalid blueprint value.')
  return x
}

export function blueprint(vm) {
  const level = read(vm, 'level')
  const members = Array.from({ length: read(vm, 'beams') }, (_, i) =>
    ['a', 'b', 'kind'].map(key => vm.arrays['beam.' + key][i]),
  )
  const plan = read(vm, 'paired')
    ? { format: dispatch, level, members, signalAt: read(vm, 'signalAt') }
    : { format, level, members }
  if (read(vm, 'status') === 0) return plan
  const replay = {
    last: read(vm, 'recorded'),
    cursor: read(vm, 'p2Tick'),
    result: vm.arrays['trace.stateCode'][read(vm, 'recorded')],
    bend: read(vm, 'firstBend'),
    tear: read(vm, 'firstBreak'),
  }
  if (plan.format === dispatch) {
    for (const k of ['redClear', 'blueClear', 'overlap', 'worstTick', 'firstOverlap'])
      replay[k] = read(vm, k)
  }
  return { ...plan, replay }
}

function parse(text) {
  if (typeof text !== 'string' || text.length > maxBytes) throw Error('Large blueprint.')
  const input = JSON.parse(text)
  const paired = input?.format === dispatch
  if (
    (!paired && input?.format !== format) ||
    !Array.isArray(input.members) ||
    input.members.length > 32
  )
    throw Error('Expected a Paper Bridge blueprint.')
  const level = integer(input.level, paired ? 5 : 0, paired ? 9 : 4)
  const members = input.members.map(row => {
    if (!Array.isArray(row) || row.length !== 3)
      throw Error('Expected a member with two endpoint IDs and a paper type.')
    return [integer(row[0], 0, 15), integer(row[1], 0, 15), integer(row[2], 1, 2)]
  })
  const file = { format: input.format, level, members }
  if (paired) file.signalAt = integer(input.signalAt, -1, 1200)
  if (input.replay !== undefined) {
    const sample = input.replay
    const last = integer(sample?.last, 0, 1200)
    file.replay = {
      last,
      cursor: integer(sample.cursor, 0, last),
      result: integer(sample.result, 1, 3),
      bend: integer(sample.bend, 0, last),
      tear: integer(sample.tear, 0, last),
    }
    if (paired) {
      for (const k of ['redClear', 'blueClear', 'overlap', 'worstTick', 'firstOverlap'])
        file.replay[k] = integer(sample[k], 0, last)
    }
  }
  if (
    paired &&
    (Object.keys(input).length !== Object.keys(file).length ||
      (file.replay && Object.keys(input.replay).length !== Object.keys(file.replay).length))
  )
    throw Error('Unexpected timetable field.')
  return file
}

export function apply(vm, file) {
  const e = vm.exports
  e.init(file.level)
  if (file.format === dispatch && !e.schedule(file.signalAt))
    throw Error('Signal outside the departure window.')
  for (const row of file.members)
    if (!e.add(...row)) throw Error('Invalid connection or paper limit.')
  if (!file.replay) return
  const { last, cursor, result, bend, tear } = file.replay
  e.launch()
  for (let i = 0; i < last; i++) e.step()
  if (
    read(vm, 'recorded') !== last ||
    read(vm, 'status') !== result ||
    read(vm, 'firstBend') !== bend ||
    read(vm, 'firstBreak') !== tear ||
    !e.seek(cursor)
  )
    throw Error('Recorded events do not match this construction.')
  if (file.format === dispatch) {
    for (const k of ['redClear', 'blueClear', 'overlap', 'worstTick', 'firstOverlap'])
      if (read(vm, k) !== file.replay[k])
        throw Error('Recorded crossing does not match the signal.')
  }
}

// Validate with a fresh instance of the same compiled module first. A bad
// file cannot erase the open drawing, bypass the material cost or force a win.
export function restore(vm, text) {
  const file = parse(text)
  apply(instantiate(vm.module), file)
  apply(vm, file)
  return file
}

// The portable source replays only integer commands. It carries no path,
// script, URL or unvalidated string from the imported drawing.
export function program(source, file) {
  const checked = parse(JSON.stringify(file))
  const { level, members, replay } = checked
  const commands = members.map(row => '    if !add(' + row.join(', ') + ') { return -1 }')
  const lines = [
    '// Exported paper plan. Run veyra test paper-bridge-' + (level + 1) + '.vey --both',
    'pub fn playPlan() -> int {',
    '    init(' + level + ')',
    ...commands,
  ]
  if (checked.format === dispatch)
    lines.push('    if !schedule(' + checked.signalAt + ') { return -5 }')
  if (replay) {
    lines.push(
      '    launch()',
      '    repeat ' + replay.last + ' { step() }',
      '    if status != ' + replay.result + ' { return -2 }',
      '    if firstBend != ' + replay.bend + ' || firstBreak != ' + replay.tear + ' { return -3 }',
      '    if !seek(' + replay.cursor + ') { return -4 }',
    )
    if (checked.format === dispatch) {
      for (const k of ['redClear', 'blueClear', 'overlap', 'worstTick', 'firstOverlap'])
        lines.push('    if ' + k + ' != ' + replay[k] + ' { return -6 }')
    }
  }
  const expected = replay ? (replay.cursor === replay.last ? replay.result : 1) : 0
  lines.push(
    '    return status',
    '}',
    '',
    'test "exported paper plan" {',
    '    assert playPlan() == ' + expected,
    '    assert beams == ' + members.length,
    '}',
  )
  return source.trimEnd() + '\n\n' + lines.join('\n') + '\n'
}
