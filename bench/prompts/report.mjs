// Replays local stdio and tests before attributing a single token to a task.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync as read, writeFileSync as write, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { cases } from './cases.mjs'
import { lessons } from './starter-cases.mjs'
import { exchange, inspectCase, sideEffect } from './study.mjs'
const args = process.argv.slice(2)
const record = args.includes('--record')
const replay = args.includes('--replay')
const project = new URL('../../', import.meta.url)
const vocabulary = args.includes('--tokens')
  ? resolve(args[args.indexOf('--tokens') + 1])
  : fileURLToPath(new URL('.tmp/agent-tokens', project))
const output = new URL('report.json', import.meta.url)
const capture = new URL('trace.json', import.meta.url)
assert.ok(!record || !replay, 'Use --record or --replay separately.')
assert.deepEqual(
  readdirSync(new URL('examples/ten/', project))
    .filter(f => f.endsWith('.vey') && f !== 'tickets-wrong.vey')
    .sort(),
  lessons.map(item => item.file.slice('examples/ten/'.length)).sort(),
)

const samples = []
let general, control, catalog
for (const item of [...cases, ...lessons]) {
  const sample = await inspectCase(item)
  const { frames, messages, startup } = sample.record
  // Repeat the exact arguments with the full catalogue. The two-tool
  // mode must have identical useful results, including the refusal paths.
  const ordinary = await exchange(item, false, async call => {
    for (let i = 1; i < messages.length; i += 2) {
      const { name, arguments: args } = JSON.parse(messages[i])
      const result = await call(name, args)
      assert.deepEqual(result, JSON.parse(messages[i + 1]))
    }
  })
  assert.deepEqual(messages, ordinary.messages)
  if (!general) {
    general = ordinary
    catalog = sample.record
  } else {
    assert.deepEqual(startup, catalog.startup)
    assert.deepEqual(ordinary.startup, general.startup)
  }
  assert.equal(frames.length, 2 * (2 + sample.failures.length))
  sample.generalFrames = ordinary.frames
  samples.push(sample)
  if (item.id === 'prediction') control = await sideEffect(sample)
}
assert.ok(control)
const traced = samples.filter(({ item }) => ['blast', 'rain', 'prediction'].includes(item.id))
const trace = {
  format: 'veyra.prompt-trace.1',
  description:
    'Each frame is one exact JSON-RPC line, alternating client and server. Messages count each response once. Inputs were written by hand.',
  startup: { edit: catalog.startup, all: general.startup },
  cases: traced.map(({ item, record }) => ({
    id: item.id,
    file: item.file,
    messages: record.messages,
    wire: record.frames,
  })),
}
const data = new Set()
function add(...list) {
  for (const line of list) {
    assert.equal(typeof line, 'string')
    data.add(line)
  }
}
for (const s of samples)
  add(...Object.values(s.input), ...s.record.messages, ...s.record.frames, ...s.generalFrames)
for (const example of [catalog, general]) add(example.catalog, ...example.startup)
const all = [...data]
function checkEvidence(saved) {
  const rows = [...saved.projects.rows, ...saved.lessons.rows]
  assert.equal(rows.length, samples.length)
  for (const [i, s] of samples.entries()) {
    const row = rows[i]
    for (const [key, value] of Object.entries({
      id: s.item.id,
      file: s.item.file,
      target: s.item.target,
      kind: s.context.kind,
      revision: s.context.revision,
      hashes: s.fingerprints,
      coverage: s.coverage,
      failures: s.failures,
      tests: s.verdict.checks,
    }))
      assert.deepEqual(row[key], value, s.item.id + ' changed ' + key)
  }
  assert.deepEqual(saved.observation, control)
  assert.deepEqual(JSON.parse(read(capture, 'utf8')), trace)
}
if (replay) {
  checkEvidence(JSON.parse(read(output, 'utf8')))
  console.log(
    samples.length +
      ' changes replayed in both MCP modes. Verified sources, tests, edits and recorded exchanges. Tokens not recounted.',
  )
} else {
  const worker = spawnSync(
    'python3',
    ['-I', fileURLToPath(new URL('tokenizer.py', import.meta.url)), vocabulary],
    {
      input: JSON.stringify(all),
      encoding: 'utf8',
      timeout: 45000,
      maxBuffer: 4 << 20,
    },
  )
  if (worker.error) throw worker.error
  if (worker.status) throw Error(worker.stderr.slice(-1200))
  const { counts, ...tokenizer } = JSON.parse(worker.stdout)
  assert.equal(counts.length, all.length)
  const byText = new Map(all.map((text, i) => [text, counts[i]]))
  const sum = values => values.reduce((n, x) => n + x, 0)
  const tokens = lines => sum(lines.map(line => byText.get(line)))
  const entries = (obj, fn) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v, k)]))
  const catalogs = entries({ edit: catalog, all: general }, example => ({
    definitions: byText.get(example.catalog),
    wire: tokens(example.startup),
  }))
  const describe = s => {
    const { item, context, record, coverage, failures, fingerprints } = s
    const prompt = entries(s.input, text => byText.get(text))
    const messages = record.messages.map(line => byText.get(line))
    let failed = 0
    for (let i = 1; i < messages.length; i += 2) {
      if (JSON.parse(record.messages[i + 1]).ok === false) failed += messages[i] + messages[i + 1]
    }
    return {
      id: item.id,
      file: item.file,
      target: item.target,
      kind: context.kind,
      revision: context.revision,
      hashes: fingerprints,
      tests: s.verdict.checks,
      failures,
      coverage,
      tokens: {
        ...prompt,
        exchange: sum(messages),
        failedAttempts: failed,
        wire: tokens(record.frames),
        wireAll: tokens(s.generalFrames),
      },
    }
  }
  const aggregate = entries => {
    const rows = entries.map(describe)
    function totals(key) {
      return Object.fromEntries(
        Object.keys(rows[0][key]).map(k => [k, sum(rows.map(r => r[key][k]))]),
      )
    }
    const tokens = totals('tokens')
    const common = tokens.reply + tokens.verdict
    const compare = key => ({
      delta: tokens[key] - tokens.focused,
      fewer: rows.filter(r => r.tokens.focused < r.tokens[key]).length,
      tie: rows.filter(r => r.tokens.focused === r.tokens[key]).length,
      more: rows.filter(r => r.tokens.focused > r.tokens[key]).length,
    })
    return {
      count: rows.length,
      originalTests: sum(rows.map(r => r.tests.original)),
      distinguished: sum(rows.map(r => r.tests.distinguished)),
      retries: sum(rows.map(r => r.failures.length)),
      coverage: totals('coverage'),
      tokens,
      matchedMessages: {
        full: tokens.full + common,
        near: tokens.near + common,
        guided: tokens.guided + common,
        focused: tokens.focused + common,
      },
      comparison: { full: compare('full'), near: compare('near'), guided: compare('guided') },
      rows,
    }
  }
  const report = {
    format: 'veyra.prompt-study.1',
    tokenizer,
    scope:
      'Local fixed messages for a known function. Each change includes a human reply and a distinguishing test. No model was queried.',
    catalogs,
    projects: aggregate(samples.slice(0, cases.length)),
    lessons: aggregate(samples.slice(cases.length)),
    observation: control,
  }
  if (record) {
    write(output, JSON.stringify(report, null, 2) + '\n')
    write(capture, JSON.stringify(trace, null, 2) + '\n')
  } else {
    checkEvidence(report)
    assert.deepEqual(JSON.parse(read(output, 'utf8')), report)
  }
  const summary = ({ rows, ...rest }) => rest
  console.log(
    JSON.stringify(
      { catalogs, projects: summary(report.projects), lessons: summary(report.lessons) },
      null,
      2,
    ),
  )
}
