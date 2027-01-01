// Describe both measured populations without mixing project edits and expressions.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = dirname(fileURLToPath(import.meta.url))
const home = process.env.EXAM_DIR ? resolve(process.env.EXAM_DIR) : root
const doc = join(root, 'README.md')
const read = name => JSON.parse(readFileSync(join(home, name)))
const edits = read('report.json'),
  paired = read('paired/report.json')
assert.deepEqual(
  edits.models.map(m => [m.model, m.revision]),
  paired.models.map(m => [m.model, m.revision]),
)
assert.equal(edits.compilerHash, paired.compilerHash)
const conditions = ['bare', 'examples', 'feedback']
const languages = { veyra: 'Veyra', zig: 'Zig', moonbit: 'MoonBit' }
const lines = []
function table(title, report) {
  assert.deepEqual(report.conditions, conditions)
  const calls = report.models.reduce((n, m) => n + m.generations, 0)
  const reused = report.models.reduce((n, m) => n + m.tasks.length, 0)
  lines.push(
    '### ' + title,
    '',
    calls.toLocaleString('en-US') +
      ' model calls and ' +
      reused +
      ' reused first answers. Each cell in the three score columns counts successes out of 30. The last two columns describe the feedback condition.',
    '',
    '| Model | Language | Task only | Examples | Feedback | Mean tries | Solved on tries 1 to 6 |',
    '| --- | --- | ---: | ---: | ---: | ---: | --- |',
  )
  for (const { model, scores } of report.models) {
    for (const [lang, results] of Object.entries(scores)) {
      for (const condition of conditions) assert.equal(results[condition].total, 30)
      const end = results.feedback
      const cells = [
        model.split('/')[1].replace(/-4bit$/, ''),
        languages[lang],
        ...conditions.map(key => results[key].solved),
        end.meanRounds.toFixed(2),
        end.byRound.join(', '),
      ]
      lines.push('| ' + cells.join(' | ') + ' |')
    }
  }
  lines.push('')
}
table('Project edits', edits)
table('Matched integer expressions', paired)
const tableText = lines.join('\n')
if (process.env.EXAM_DIR) {
  console.log(tableText)
} else {
  const source = readFileSync(doc, 'utf8')
  const segment = /<!-- scores -->\n[\s\S]*?<!-- end scores -->/
  assert.match(source, segment)
  const updated = source.replace(segment, '<!-- scores -->\n' + tableText + '\n<!-- end scores -->')
  if (process.argv.includes('--write')) writeFileSync(doc, updated)
  else
    assert.equal(source, updated, 'Check both reports and run node bench/exam/tables.mjs --write')
}
