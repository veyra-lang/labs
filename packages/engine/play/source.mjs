import { gameLimits, readGame } from './format.mjs'
import { recordedProgram, recordingNames, recordingBuffer } from './recording.mjs'
import { objectBindings } from './references.mjs'

const real = value => (/[.eE]/.test(String(value)) ? String(value) : value + '.0')
const int = value => (value === -2147483648 ? '(-2147483647 - 1)' : String(value))
function definitions(p) {
  const lines = [
    '// Recorded controls and world dimensions',
    'const PLAY_WIDTH = ' + real(p.width),
    'const PLAY_HEIGHT = ' + real(p.height),
    'const PLAY_HZ = ' + p.hz,
    'const PLAY_DT = ' + real(1 / p.hz),
  ]
  for (const [i, a] of p.actions.entries()) lines.push('const ACT_' + a.id + ' = ' + (1 << i))
  for (const [i, e] of p.events.entries()) lines.push('const EVT_' + e.id + ' = ' + i)
  for (const param of p.parameters)
    lines.push('const ' + param.id + ' = ' + (param.type === 'int' ? int : real)(param.value))
  return lines.join('\n')
}

const controls = `
fn playHeld(command: int, action: int) -> bool = (command & action) != 0
fn playPointer(command: int) -> bool = (command & 1024) != 0
fn playDown(command: int) -> bool = (command & 3072) == 3072
fn playX(command: int) -> real = real((command >>> 12) & 1023) * PLAY_WIDTH / 1023.0
fn playY(command: int) -> real = real(command >>> 22) * PLAY_HEIGHT / 1023.0

state playTick = 0
state playObjects = 0
state playCount = 0

field playObject[128] {
    tag: int,
    x: real, y: real,
    width: real, height: real,
    radius: real, angle: real,
    value: real
}

field playMessage[128] {
    tick: int,
    kind: int,
    x: real, y: real,
    value: real,
    dx: real, dy: real
}

// Serial numbers are implicit in the ring order. Each slot contains the
// complete event. A seek therefore restores even effects already in flight.
fn playEmit(kind: int, x: real, y: real, value: real = 1.0, dx: real = 0.0, dy: real = 0.0) {
    let i = playCount & 127
    playMessage[i].tick = playTick
    playMessage[i].kind = kind
    playMessage[i].x = x
    playMessage[i].y = y
    playMessage[i].value = value
    playMessage[i].dx = dx
    playMessage[i].dy = dy
    playCount += 1
}
`
function start(p) {
  const lines = [
    'pub fn playReset() {',
    '    playTick = 0',
    '    playCount = 0',
    '    playObjects = ' + p.objects.length,
  ]
  for (const [i, o] of p.objects.entries()) {
    lines.push('    // ' + o.id, '    playObject[' + i + '].tag = ' + int(o.tag))
    for (const key of ['x', 'y', 'width', 'height', 'radius', 'angle', 'value'])
      lines.push('    playObject[' + i + '].' + key + ' = ' + real(o[key]))
  }
  lines.push('    ' + p.entry.start + '()', '}', '', 'pub fn playStep(command: int) {')
  if (p.outcome) {
    const { read, win, lose } = p.outcome
    lines.push(
      '    if int(' +
        read +
        ') == ' +
        int(win) +
        ' || int(' +
        read +
        ') == ' +
        int(lose) +
        ' { return }',
    )
  }
  lines.push('    playTick += 1', '    ' + p.entry.advance + '(command)', '}')
  return lines.join('\n')
}
export function sources(p) {
  const modules = [...p.modules.map(m => ({ ...m })), { name: 'rules.vey', source: p.source }]
  const bindings = objectBindings(p.objects, modules, p.parameters)
  return [
    {
      name: 'bindings.vey',
      source: bindings + [definitions(p), controls.trim(), start(p)].join('\n\n') + '\n',
    },
    ...modules,
  ]
}
export function gameSources(project) {
  return sources(readGame(project))
}
function word(code) {
  if (!Number.isInteger(code) || code < -2147483648 || code > 2147483647)
    throw RangeError('Expected a signed 32-bit command.')
  return code
}
export function compactCommands(input) {
  if (!Number.isInteger(input?.length) || input.length < 0 || input.length > gameLimits.commands)
    throw RangeError('Record at most 36,000 input ticks.')
  const pairs = []
  for (let i = 0; i < input.length;) {
    const code = word(input[i])
    let end = i + 1
    while (end < input.length && input[end] === code) end++
    pairs.push([code, end - i])
    i = end
  }
  return pairs
}
export function expandCommands(pairs) {
  if (!Array.isArray(pairs) || pairs.length > gameLimits.commands)
    throw RangeError('Invalid command list.')
  let n = 0
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2) throw TypeError('Expected [command, ticks].')
    word(pair[0])
    if (!Number.isInteger(pair[1]) || pair[1] < 1 || (n += pair[1]) > gameLimits.commands)
      throw RangeError('Use positive command lengths totalling at most 36,000 ticks.')
  }
  const commands = new Int32Array(n)
  let pos = 0
  for (const [code, ticks] of pairs) {
    commands.fill(code, pos, pos + ticks)
    pos += ticks
  }
  return commands
}

function assertions(p, state, recording, title) {
  if (
    !Number.isInteger(state?.tick) ||
    state.tick < 0 ||
    state.tick > gameLimits.commands ||
    typeof state.won !== 'boolean' ||
    typeof state.lost !== 'boolean'
  )
    throw TypeError('Expected a recorded tick and win and loss flags.')
  const lines = [
    'test "' + title + '" {',
    '    ' + recording + '()',
    '    assert playTick == ' + state.tick,
  ]
  for (const [key, flag] of [
    ['won', 'win'],
    ['lost', 'lose'],
  ]) {
    const expr = p.outcome
      ? '(int(' + p.outcome.read + ') == ' + int(p.outcome[flag]) + ')'
      : 'false'
    lines.push('    assert ' + expr + ' == ' + state[key])
  }
  for (const { read, id } of p.values) {
    const expected = state[id]
    if (!Number.isFinite(expected)) throw TypeError('Expected a recorded number for ' + id + '.')
    lines.push('    assert double(' + read + ') == ' + real(expected) + 'f64')
  }
  lines.push('}')
  return lines.join('\n')
}

// Long pointer recordings use one data buffer and a single replay loop.
export function gameTestProgram(project, inputs = [], expectedState) {
  const p = readGame(project)
  const modules = sources(p)
  const names = recordingNames(modules)
  const recording = names.take('playRecording')
  const entry = names.main ? 'main' : recording
  const segments = modules.map(s => s.source.trimEnd())
  const pairs = compactCommands(inputs)
  const body = ['pub fn ' + recording + '() -> int {', '    playReset()']
  if (pairs.length > 24) {
    const take = recordingBuffer(names, pairs, false)
    segments.push(take.source)
    body.push('    ' + take.name + '()')
  } else if (pairs.length) {
    const name = names.take('playTake0')
    const group = ['fn ' + name + '() {']
    for (const [code, ticks] of pairs) {
      const call = 'playStep(' + int(code) + ')'
      group.push('    ' + (ticks === 1 ? call : 'repeat ' + ticks + ' { ' + call + ' }'))
    }
    group.push('}')
    segments.push(group.join('\n'))
    body.push('    ' + name + '()')
  }
  body.push('    return playTick', '}')
  segments.push(body.join('\n'))
  if (names.main) segments.push('pub fn main() -> int = ' + recording + '()')
  if (expectedState !== undefined)
    segments.push(assertions(p, expectedState, recording, names.title('recorded game')))
  return recordedProgram(segments.join('\n\n') + '\n', entry, 'playthrough.vey')
}

export function gameTestSource(project, inputs = [], expectedState) {
  return gameTestProgram(project, inputs, expectedState).source
}
