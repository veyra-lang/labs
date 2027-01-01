// Offline inference only. Never evaluate model output as JavaScript, Python or shell text.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs'
const paired = process.argv[5] === '--paired'
const driver = await import(paired ? './paired/cases.mjs' : './cases.mjs')
const { ids, hash, check, prompt, attempts, compilerHash } = driver
import assert from 'node:assert/strict'

const [python, directory, destination] = process.argv.slice(2)
if (!python || !directory || !destination || process.argv.length !== (paired ? 6 : 5))
  throw Error('Use node bench/exam/run.mjs PYTHON LOCAL_MODEL OUTPUT.jsonl [--paired]')
const script = fileURLToPath(new URL('./mlx_local.py', import.meta.url))
const calibration = JSON.parse(
  readFileSync(
    join(
      process.env.EXAM_DIR || fileURLToPath(new URL('.', import.meta.url)),
      paired ? 'paired' : '.',
      'calibration.json',
    ),
  ),
)
assert.equal(calibration.compilerHash, compilerHash)
if (paired) assert.deepEqual(driver.versions(), calibration.tools)
assert.deepEqual(
  calibration.tasks.map(t => t.id),
  ids,
)
for (const task of calibration.tasks) {
  assert.equal(hash(await prompt(task.id, 'bare')), task.bare)
  assert.equal(hash(await prompt(task.id, 'examples')), task.examples)
}
const model = spawn(python, [script, directory], {
  env: {
    HF_HUB_OFFLINE: '1',
    TRANSFORMERS_OFFLINE: '1',
    HF_HUB_DISABLE_TELEMETRY: '1',
    HF_HUB_DISABLE_IMPLICIT_TOKEN: '1',
    PYTHONDONTWRITEBYTECODE: '1',
  },
  stdio: ['pipe', 'pipe', 'inherit'],
})
const lines = createInterface({ input: model.stdout })[Symbol.asyncIterator]()
const exited = once(model, 'exit')
async function read() {
  const next = await lines.next()
  if (next.done) throw Error('MLX exited before answering.')
  return JSON.parse(next.value)
}
try {
  const settings = await read()
  assert.match(settings.revision, /^[0-9a-f]{40}$/)
  const receipt = {
    format: paired ? 'veyra.paired.answers.1' : 'veyra.exam.answers.1',
    compilerHash,
    settings,
  }
  writeFileSync(destination, JSON.stringify(receipt) + '\n', { flag: 'wx' })
  for (const id of ids) {
    const results = {}
    for (const condition of ['bare', 'examples', 'feedback']) {
      const history = []
      while (history.length < attempts(condition)) {
        const body = await prompt(id, condition, history)
        let reply
        if (condition === 'feedback' && !history.length) {
          // Greedy decoding, exact same first prompt, paired comparison.
          assert.equal(results.examples[0].promptHash, hash(body))
          reply = { answer: results.examples[0].answer, reused: true }
        } else {
          model.stdin.write(JSON.stringify(body) + '\n')
          reply = await read()
        }
        const result = await check(id, reply.answer)
        const entry = {
          id,
          condition,
          attempt: history.length + 1,
          promptHash: hash(body),
          ...reply,
          ...result,
        }
        appendFileSync(destination, JSON.stringify(entry) + '\n')
        history.push(entry)
        if (result.ok) break
      }
      results[condition] = history
    }
    console.log(id, ...Object.values(results).map(h => (h.at(-1).ok ? h.length : '-')))
  }
  model.stdin.end()
  const [code] = await exited
  assert.equal(code, 0)
} finally {
  if (model.exitCode === null) model.kill()
}
