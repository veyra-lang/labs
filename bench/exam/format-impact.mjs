// Exploratory only. Never replace or score a transcript with the normalized answers.
import { readFileSync } from 'node:fs'
import { check, extract } from './cases.mjs'
for (const model of ['qwen25-coder', 'qwen3', 'smollm3']) {
  const lines = readFileSync(new URL('answers/' + model + '.jsonl', import.meta.url), 'utf8')
    .trimEnd()
    .split('\n')
  const reference = JSON.parse(lines.shift())
  let header = 0,
    tested = 0,
    cleared = 0,
    passed = 0
  const unique = new Map(),
    solved = new Set()
  for (const line of lines) {
    const row = JSON.parse(line)
    if (row.code !== 'A1005') continue
    header++
    const text = extract(row.answer)
    if (!text.startsWith('fn ')) continue
    tested++
    const key = row.id + '\n' + text
    if (!unique.has(key)) unique.set(key, await check(row.id, 'pub ' + text))
    const result = unique.get(key)
    if (result.code !== 'A1005') cleared++
    if (result.ok) {
      solved.add(row.id)
      passed++
    }
  }
  console.log(reference.settings.repo, { header, tested, cleared, passed, solved: [...solved] })
}
