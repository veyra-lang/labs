import { parse } from '@veyra-lang/veyra'

// Inspect the same top-level declarations that the compiler resolves. An
// identifier in a comment, a test title or a local binding occupies no slot.
export function recordingNames(modules) {
  const taken = new Set()
  const titles = new Set()
  for (const { name, source } of modules)
    for (const def of parse(source, name)) {
      if (def.test === undefined) taken.add(def.id.text)
      else titles.add(def.test)
    }
  return {
    main: !taken.has('main'),
    take(base) {
      let candidate = base
      for (let i = 1; taken.has(candidate); i++) candidate = base + 'Alt' + i
      taken.add(candidate)
      return candidate
    },
    title(base) {
      let title = base
      for (let i = 2; titles.has(title); i++) title = base + ' (' + i + ')'
      return title
    },
  }
}

export function recordedProgram(source, entry, file) {
  if (entry !== 'main')
    source =
      '// This project already defines main. Run the generated entry with\n' +
      '// veyra run ' +
      file +
      ' ' +
      entry +
      '\n' +
      '// veyra build ' +
      file +
      ' --native --entry ' +
      entry +
      ' -o attempt\n\n' +
      source
  return { source, entry }
}

// Short runs read well as a few calls. Longer recordings keep inputs as
// data so that adding a tick need not emit a new function or call site.
export function recordingBuffer(names, pairs, stage) {
  const name = names.take(stage ? 'stageTake0' : 'playTake0')
  const keys = names.take(stage ? 'stageButtons' : 'playButtons')
  const frame = names.take('recordedIndex')
  const count = pairs.reduce((n, [, length]) => n + length, 0)
  const compact = pairs.length * 2 < count
  const durations = compact ? names.take('recordedTicks') : null
  const source = []
  function values(label, items, type) {
    source.push('buffer ' + label + ': ' + type + '[] = [')
    let line = '    '
    for (const n of items) {
      const cell = n === -2147483648 ? '(-2147483647 - 1)' : String(n)
      if (line.length + cell.length >= 93) {
        source.push(line.trimEnd())
        line = '    '
      }
      line += cell + ', '
    }
    source.push(line.trimEnd(), ']', '')
  }
  const commands = []
  for (const [command, steps] of pairs)
    for (let k = 0; k < (compact ? 1 : steps); k++) commands.push(command)
  values(keys, commands, stage ? 'byte' : 'int')
  if (compact)
    values(
      durations,
      pairs.map(pair => pair[1]),
      'int',
    )
  const ticks = compact ? durations + '[' + frame + ']' : '1'
  const code = keys + '[' + frame + ']'
  const next = stage
    ? 'hold(' + code + ', ' + ticks + ')'
    : compact
      ? 'repeat ' + ticks + ' { playStep(' + code + ') }'
      : 'playStep(' + code + ')'
  source.push(
    'fn ' + name + '() {',
    '    for ' + frame + ' in 0..' + keys + '.len {',
    '        ' + next,
    '    }',
    '}',
  )
  return { name, source: source.join('\n') }
}
