import { standaloneProgram } from '../scene.mjs'
import { gameTestProgram } from '../play/source.mjs'
import { recordingNames } from '../play/recording.mjs'

const int = n => (n === -2147483648 ? '(-2147483647 - 1)' : String(n))
const real = n => {
  const text = String(n)
  return (/[eE.]/.test(text) ? text : text + '.0') + 'f64'
}

// The witness locks the selected result. A goal test asks a separate
// question: does the altered input still win (or match the chosen field)?
export function makeGoal(project, commands, original, field) {
  const stage = project.format === 'veyra.scene.1'
  const { source, entry } = stage
    ? standaloneProgram(project, commands)
    : gameTestProgram(project, commands)
  let predicate
  if (original.won) {
    predicate = stage ? 'won' : 'int(' + project.outcome.read + ') == ' + int(project.outcome.win)
  } else {
    const key = stage
      ? field
      : field === 'tick'
        ? 'playTick'
        : project.values.find(v => v.id === field).read
    const expected = original[field]
    predicate =
      typeof expected === 'boolean'
        ? key + ' == ' + expected
        : 'double(' + key + ') == ' + real(expected)
  }
  // A project may already contain a goal test from an earlier export.
  const names = recordingNames(
    stage
      ? [{ name: 'rules.vey', source: project.script }]
      : [...project.modules, { name: 'game.vey', source: project.source }],
  )
  const title = names.title('preserve the recorded goal')
  return (
    source.trimEnd() +
    '\n\ntest "' +
    title +
    '" {\n    ' +
    entry +
    '()\n    assert ' +
    predicate +
    '\n}\n'
  )
}
