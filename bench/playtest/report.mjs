// Compare identical playtest requests across a full catalog and a scoped one.
// Read only the emitted text and the transport frames. No model or network requests.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync as read, writeFileSync as write, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packageKit, offlineInstall } from '../../tools/npm/clean-test.mjs'
import { cases, routes, run } from './cases.mjs'

const file = name => fileURLToPath(new URL(name, import.meta.url))
const options = process.argv.slice(2)
assert.ok(options.length <= 1, 'Choose one mode.')
const mode = options[0] ?? '--check'
assert.ok(
  ['--check', '--record', '--replay'].includes(mode),
  'Choose --check, --record or --replay.',
)
const archive = packageKit()
const install = mkdtempSync(join(tmpdir(), 'veyra-playtest-'))
const output = file('report.json'),
  transcript = file('messages.json')
const json = data => JSON.stringify(data, null, 2) + '\n'
const records = []
try {
  archive.place(join(install, 'kit'))
  write(
    join(install, 'package.json'),
    json({ name: 'local-playtest', private: true, type: 'module' }),
  )
  offlineInstall(
    install,
    [
      '--save-exact',
      ...['veyra', 'engine', 'mcp', 'studio'].map(key => './kit/' + archive.get(key).archive),
    ],
    { cached: true },
  )
  for (const entry of cases) {
    const traces = []
    for (const route of routes) traces.push(await run(install, entry, route))
    const [inspection, guard, focused, edit] = traces
    assert.deepEqual(inspection.result, guard.result)
    assert.deepEqual(guard.result, focused.result)
    assert.equal(focused.result.revision, edit.result.revision)
    assert.deepEqual(guard.messages, focused.messages)
    // The full and reduced servers must identify themselves differently.
    // Normalize this one envelope value for equivalence, keeping raw bytes for costs.
    const normalized = focused.frames.map((frame, i) => {
      if (!(i % 2)) return frame
      const packet = JSON.parse(frame)
      const info = packet.result._meta['io.modelcontextprotocol/serverInfo']
      assert.equal(info.name, 'veyra-playtest-rules')
      info.name = 'veyra-playtest'
      return JSON.stringify(packet) + '\n'
    })
    assert.deepEqual(guard.frames, normalized)
    records.push(...traces, await run(install, entry, 'negative'))
  }
} finally {
  rmSync(install, { recursive: true, force: true })
}
if (mode !== '--record')
  assert.equal(read(transcript, 'utf8'), json(records), 'A stored playtest exchange changed.')
if (mode === '--replay') {
  const report = JSON.parse(read(output))
  const hash = createHash('sha256').update(json(records)).digest('hex')
  assert.equal(hash, report.transcript)
  const { tokenizer, counts } = report
  assert.deepEqual(report, summarize(tokenizer, counts))
  console.log(
    'Replayed',
    records.length,
    'sessions, including a rejected edit for each game. Used the recorded token counts.',
  )
} else {
  const processResult = spawnSync(
    'python3',
    ['-I', file('../prompts/tokenizer.py'), resolve('.tmp/agent-tokens')],
    {
      input: JSON.stringify(records.flatMap(texts)),
      encoding: 'utf8',
      timeout: 45000,
      maxBuffer: 4 << 20,
    },
  )
  if (processResult.error) throw processResult.error
  if (processResult.status) throw Error(processResult.stderr.slice(-1200))
  const { counts, ...tokenizer } = JSON.parse(processResult.stdout)
  const report = summarize(tokenizer, counts)
  if (mode === '--record') {
    write(transcript, json(records))
    write(output, json(report))
  } else assert.equal(read(output, 'utf8'), json(report), 'Token counts changed.')
  console.table(report.totals)
}
function texts(record) {
  return [record.catalog, ...record.messages, ...record.startup, ...record.frames]
}
function summarize(tokenizer, counts) {
  assert.equal(counts.length, records.flatMap(texts).length)
  assert.ok(counts.every(n => Number.isSafeInteger(n) && n > 0))
  const rows = []
  let index = 0
  const cost = parts => {
    const tokens = counts.slice(index, index + parts.length)
    index += parts.length
    return {
      tokens: tokens.reduce((a, b) => a + b, 0),
      bytes: parts.reduce((a, b) => a + Buffer.byteLength(b), 0),
    }
  }
  for (const r of records) {
    const catalog = cost([r.catalog]),
      exchange = cost(r.messages),
      wire = cost([...r.startup, ...r.frames])
    rows.push({
      id: r.id,
      route: r.route,
      calls: r.frames.length / 2,
      tools: JSON.parse(r.catalog).length,
      catalog,
      exchange,
      wire,
      cold: catalog.tokens + exchange.tokens,
      result: r.result,
    })
  }
  const totals = {}
  for (const route of routes) {
    const sample = rows.filter(r => r.route === route)
    const sum = f => sample.reduce((s, r) => s + f(r), 0)
    totals[route] = {
      calls: sum(r => r.calls),
      cold: sum(r => r.cold),
      exchange: sum(r => r.exchange.tokens),
      protocol: sum(r => r.wire.tokens),
      bytes: sum(r => r.wire.bytes),
    }
  }
  return {
    transcript: createHash('sha256').update(json(records)).digest('hex'),
    tokenizer,
    totals,
    rows,
    counts,
  }
}
