// Recompute every acceptance with the compiler. An incomplete file, a
// changed prompt or an inconsistent retry is an error, never a missing row.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const flags = new Set(process.argv.slice(2))
for (const option of flags)
  assert.ok(['--paired', '--record', '--current'].includes(option), option)
const paired = flags.has('--paired')
const home = process.env.EXAM_DIR
  ? resolve(process.env.EXAM_DIR)
  : dirname(fileURLToPath(import.meta.url))
const root = paired ? join(home, 'paired') : home
const driver = await import(paired ? './paired/cases.mjs' : './cases.mjs')
const { ids, conditions, prompt, check, attempts, compilerHash, hash } = driver
const read = path => readFileSync(join(root, path), 'utf8')
const calibration = JSON.parse(read('calibration.json'))
const files = readdirSync(join(root, 'answers'))
  .filter(n => n.endsWith('.jsonl'))
  .sort()
assert.equal(files.length, 3, 'An exam needs all three complete answer files.')
if (!flags.has('--current')) {
  assert.equal(
    compilerHash,
    calibration.compilerHash,
    'Provide the measured compiler in EXAM_VEYRA_WASM or use --current for a regression check.',
  )
}
assert.equal(calibration.format, paired ? 'veyra.paired.calibration.1' : 'veyra.exam.calibration.1')
if (paired) {
  assert.equal(calibration.inputs, driver.inputs)
  assert.deepEqual(
    { ...driver.versions(), compilerHash: calibration.compilerHash },
    calibration.tools,
  )
} else {
  assert.deepEqual(driver.limits, calibration.limits)
}
for (const ref of calibration.tasks) {
  assert.deepEqual(await driver.calibrate(ref.id), ref, ref.id + ' calibration changed')
}
assert.deepEqual(
  ids,
  calibration.tasks.map(x => x.id),
)
const models = []
for (const file of files) {
  const input = read('answers/' + file)
  const entries = input
    .trimEnd()
    .split('\n')
    .map(l => JSON.parse(l))
  const receipt = entries.shift()
  assert.equal(receipt.format, paired ? 'veyra.paired.answers.1' : 'veyra.exam.answers.1')
  assert.equal(receipt.compilerHash, calibration.compilerHash)
  const { repo, revision, temperature, thinking, maxTokens } = receipt.settings
  assert.ok(typeof repo === 'string' && !models.some(m => m.model === repo))
  assert.match(revision, /^[a-f0-9]{40}$/)
  assert.equal(temperature, 0)
  assert.equal(thinking, false)
  assert.equal(receipt.settings.seed, 0)
  if (paired) {
    const reference = readFileSync(join(home, 'answers', file), 'utf8').split('\n', 1)[0]
    const first = JSON.parse(reference)
    assert.equal(first.compilerHash, receipt.compilerHash)
    assert.deepEqual(
      receipt.settings,
      first.settings,
      'The two tracks must use the same model settings.',
    )
  }
  assert.equal(maxTokens, 512)
  const tasks = []
  let next = 0,
    generations = 0
  for (const id of ids) {
    const fixed = calibration.tasks[tasks.length]
    const task = { id }
    let shared
    for (const condition of conditions) {
      const history = []
      while (history.length < attempts(condition)) {
        const row = entries[next++]
        assert.ok(row, 'Incomplete answer for ' + id)
        assert.equal(row.id, id)
        assert.equal(row.condition, condition)
        assert.equal(row.attempt, history.length + 1)
        const body = await prompt(id, condition, history)
        assert.equal(hash(body), row.promptHash, id + ' prompt changed')
        if (history.length === 0)
          assert.equal(row.promptHash, condition === 'bare' ? fixed.bare : fixed.examples)
        if (condition === 'examples') shared = row.answer
        if (condition === 'feedback' && row.attempt === 1) {
          assert.equal(row.reused, true)
          assert.equal(row.answer, shared)
        } else {
          assert.ok(!row.reused)
          assert.ok(row.promptTokens > 0 && row.seconds >= 0)
          generations++
        }
        assert.equal(typeof row.answer, 'string')
        const verdict = await check(id, row.answer)
        assert.equal(verdict.ok, row.ok, repo + ' ' + id + ' ' + condition + ' ' + row.attempt)
        if (paired && verdict.ok) {
          const full = await check(id, row.answer, true)
          assert.ok(full.ok, id + ' counterexample outside the measured sample')
        }
        assert.equal(verdict.code, row.code)
        assert.equal(verdict.feedback, row.feedback)
        history.push(row)
        if (row.ok) break
      }
      const last = history.at(-1)
      task[condition] = {
        solved: last.ok,
        rounds: history.length,
        ...(!last.ok ? { failure: last.code } : {}),
      }
    }
    tasks.push(task)
  }
  assert.equal(entries.length, next, 'Extra answer records after the final task')
  const scores = {}
  for (const language of paired ? ['veyra', 'zig', 'moonbit'] : ['veyra']) {
    const group = tasks.filter(t => !paired || t.id.startsWith(language + '/'))
    assert.equal(group.length, 30)
    scores[language] = {}
    for (const condition of conditions) {
      const all = group.map(t => t[condition])
      const solved = all.filter(x => x.solved)
      const mean = rows =>
        rows.length ? +(rows.reduce((s, t) => s + t.rounds, 0) / rows.length).toFixed(3) : null
      const byRound = Array.from(
        { length: attempts(condition) },
        (_, i) => solved.filter(t => t.rounds === i + 1).length,
      )
      scores[language][condition] = {
        solved: solved.length,
        total: all.length,
        percent: +((100 * solved.length) / all.length).toFixed(1),
        meanRounds: mean(all),
        meanSolved: mean(solved),
        byRound,
      }
    }
  }
  const entry = { model: repo, revision, transcript: hash(input), generations, scores, tasks }
  models.push(entry)
  console.log(
    repo,
    generations,
    'model calls',
    ...Object.entries(scores).map(
      ([k, v]) => k + ' ' + conditions.map(key => v[key].solved).join('/'),
    ),
  )
}
const summary = {
  format: paired ? 'veyra.paired.report.1' : 'veyra.exam.report.1',
  compilerHash: calibration.compilerHash,
  calibrationHash: hash(read('calibration.json')),
  conditions,
  models,
}
if (flags.has('--record')) {
  assert.ok(!flags.has('--current'), 'Do not re-label earlier experiments.')
  writeFileSync(join(root, 'report.json'), JSON.stringify(summary, null, 2) + '\n')
} else
  assert.deepEqual(
    JSON.parse(read('report.json')),
    summary,
    'Reported scores differ from the replay',
  )
