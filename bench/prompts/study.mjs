// An actual child process receives exactly the two MCP calls used for each
// edit. Keep the line protocol and the single-copy message view separate.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { createHash } from 'node:crypto'
import { readFileSync as read } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { focus, patchFunction } from '@veyra-lang/veyra/context'

const root = new URL('../../', import.meta.url)
const host = fileURLToPath(new URL('packages/mcp/cli.mjs', root))
const compiler = createCompiler(read(new URL('compiler/veyrac.wasm', root)))
const readText = file => read(new URL(file, root), 'utf8')
const unit = file => ({ name: basename(file), source: readText(file) })
const hash = text => createHash('sha256').update(text).digest('hex')
const prefix = 'io.modelcontextprotocol/'
const meta = { [prefix + 'protocolVersion']: '2026-07-28', [prefix + 'clientCapabilities']: {} }

export async function exchange(item, edit, operation) {
  const flags = [
    '--stdio',
    ...(edit ? ['--edit'] : []),
    '--source',
    item.file,
    ...(item.with ?? []).flatMap(path => ['--with', path]),
  ]
  return withStdio(item.goal, root, [host, ...flags], edit ? 2 : 9, operation)
}

// Use the same message accounting and transport for the compiler and playtest studies.
export async function withStdio(goal, cwd, command, toolCount, operation) {
  const child = spawn(process.execPath, command, {
    cwd,
    env: {},
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const lines = createInterface({ input: child.stdout })
  const frames = []
  const messages = [goal]
  let counter = 0
  async function request(method, data = {}) {
    const before = JSON.stringify({
      jsonrpc: '2.0',
      id: ++counter,
      method,
      params: { ...data, _meta: meta },
    })
    const next = once(lines, 'line', { signal: AbortSignal.timeout(18000) })
    child.stdin.write(before + '\n')
    const [after] = await next
    const answer = JSON.parse(after)
    assert.equal(answer.id, counter)
    assert.equal(answer.error, undefined)
    frames.push(before + '\n', after + '\n')
    return answer.result
  }
  async function call(name, args) {
    const client = { name, arguments: args }
    const result = await request('tools/call', client)
    const text = result.content[0].text
    assert.deepEqual(JSON.parse(text), result.structuredContent)
    messages.push(JSON.stringify(client), text)
    return result.structuredContent
  }
  try {
    const catalog = await request('tools/list')
    assert.equal(catalog.tools.length, toolCount)
    const startup = frames.splice(0)
    const result = await operation(call, catalog)
    return { startup, catalog: JSON.stringify(catalog.tools), frames, messages, result }
  } finally {
    child.stdin.end()
    lines.close()
    child.kill()
  }
}

// A fixed, intentionally simple baseline. Take the entire target and ten
// source lines on both sides. Include the first complete, top-level test
// that directly calls it, merging overlapping ranges in their original order.
// The selected fixtures have unindented declaration headers. The evaluator
// checks that condition rather than relying on an extra language parser.
function neighbourhood(source, ctx, needs = []) {
  const lines = source.split(/\r\n?|\n/)
  const { target, line, endLine } = ctx
  assert.ok(lines[line - 1].includes('fn ' + target + '('))
  const begin = Math.max(0, line - 11),
    end = Math.min(lines.length, endLine + 10)
  const ranges = [[begin, end]]
  const name = new RegExp('(^|[^\\p{L}\\p{N}_])' + target + '\\s*\\(', 'u')
  for (let i = 0; i < lines.length; i++) {
    if (!/^test\s/.test(lines[i])) continue
    let j = i + 1
    if (!lines[i].endsWith('}')) {
      while (j < lines.length && !/^}/.test(lines[j])) j++
      assert.ok(j < lines.length)
      j++
    }
    if (name.test(lines.slice(i, j).join('\n'))) {
      ranges.push([i, j])
      break
    }
    i = j - 1
  }
  // A stronger, hand-assisted baseline gets the preselected declaration
  // checklist for free. Include the exact declaration and its continuation.
  for (const phrase of needs) {
    const at = lines.findIndex(row => row.includes(phrase))
    assert.ok(at >= 0)
    if (ranges.some(([a, b]) => at >= a && at < b)) continue
    let j = at + 1
    while (j < lines.length && /^(?:[ \t]|})/.test(lines[j])) j++
    ranges.push([at, j])
  }
  return lines.filter((_, i) => ranges.some(([a, b]) => i >= a && i < b)).join('\n')
}

function checklist(text, needs) {
  return needs.filter(phrase => {
    const escaped = phrase.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&')
    const end = /[\w]$/.test(phrase) ? '(?![\\p{L}\\p{N}_])' : ''
    return new RegExp(escaped + end, 'u').test(text)
  })
}

export async function inspectCase(item) {
  const { file, target, goal, find, replacement, tests } = item
  const primary = unit(file)
  const dependencies = (item.with ?? []).map(unit)
  const source = primary.source
  const joined = [...dependencies, primary].map(f => f.source).join('\n;\n')
  const reply = { ...(find ? { find } : {}), replacement, tests }
  const limits = {}
  const failures = []
  const record = await exchange(item, true, async call => {
    let receipt = await call('veyra_focus', { target, goal })
    if (receipt.diagnostic?.code === 'V8013') {
      limits.memoryKiB = 65536
      failures.push(receipt.diagnostic.code)
      receipt = await call('veyra_focus', { target, goal, ...limits })
    }
    assert.ok(receipt.ok, item.id + ' ' + JSON.stringify(receipt).slice(0, 200))
    const edit = { target, revision: receipt.revision, ...reply }
    let verdict = await call('veyra_patch', { ...edit, ...limits })
    if (verdict.diagnostic?.code === 'V3004') {
      limits.budget = 10000000
      failures.push(verdict.diagnostic.code)
      verdict = await call('veyra_patch', { ...edit, ...limits })
    }
    assert.ok(verdict.ok, item.id + ' ' + JSON.stringify(verdict).slice(0, 200))
    assert.equal(verdict.written, false)
    assert.equal(verdict.checks.distinguished, 1)
    return { receipt, verdict }
  })
  const { receipt, verdict } = record.result
  const options = {
    compiler,
    file: primary.name,
    dependencies,
    target,
    goal,
    maxBytes: (limits.memoryKiB ?? 16384) * 1024,
    budget: limits.budget,
  }
  const f = await focus(source, options)
  assert.equal(f.revision, receipt.revision)
  assert.equal(f.prompt, receipt.prompt)
  const patched = await patchFunction(source, { ...options, ...reply, revision: f.revision })
  assert.ok(patched.ok)
  assert.deepEqual(JSON.parse(JSON.stringify(patched.checks)), verdict.checks)
  assert.equal(readText(file), source)
  for (const [i, name] of (item.with ?? []).entries())
    assert.equal(readText(name), dependencies[i].source)
  const header = f.prompt.split('\n', 2).join('\n') + '\n'
  const full = header + joined
  const near = header + neighbourhood(source, f)
  const guided = header + neighbourhood(source, f, item.needs)
  const focused = f.prompt
  const needs = item.needs
  assert.deepEqual(checklist(joined, needs), needs)
  assert.deepEqual(checklist(guided, needs), needs)
  return {
    item,
    source,
    options,
    patched,
    context: f,
    failures,
    verdict,
    record,
    input: {
      full,
      near,
      guided,
      focused,
      reply: JSON.stringify(reply),
      verdict: JSON.stringify(verdict),
    },
    coverage: {
      needed: needs.length,
      near: checklist(near, needs).length,
      focused: checklist(focused, needs).length,
    },
    fingerprints: {
      source: hash(joined),
      prompt: hash(focused),
      answer: hash(patched.source),
      wire: hash(record.frames.join('')),
    },
  }
}

// The first extra check constrains velocity. A second one is deliberately
// needed to rule out a new write to position inside otherwise valid code.
export async function sideEffect(sample) {
  const { item, context, source, patched, options } = sample
  assert.equal(item.id, 'prediction')
  const replacement = item.replacement.slice(0, -1) + '    x += .125\n}'
  const proposal = { ...options, revision: context.revision, replacement, tests: item.tests }
  const hidden = await patchFunction(source, proposal)
  assert.equal(hidden.ok, true)
  function replay(text) {
    const { bytes } = compiler.compile(text, { budget: 5000000, metadata: true })
    const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), { math: Math }).exports
    e.anchor(0.5, 0.5, 0, 0)
    e.gust()
    return Object.fromEntries(['x', 'y', 'vx', 'vy'].map(name => [name, e[name].value]))
  }
  const before = replay(source)
  const intended = replay(patched.source)
  const unintended = replay(hidden.source)
  assert.deepEqual(intended, { x: 0.5, y: 0.5, vx: 0, vy: 0 })
  assert.deepEqual(unintended, { x: 0.625, y: 0.5, vx: 0, vy: 0 })
  assert.notEqual(before.vx, 0)
  const guard =
    'test "a gust changes velocity only" { anchor(.5,.5,0,0) gust() assert x == .5 assert y == .5 }'
  const strict = { ...proposal, tests: item.tests + '\n' + guard }
  const rejected = await patchFunction(source, strict)
  assert.equal(rejected.ok, false)
  assert.equal(rejected.diagnostic.code, 'V3003')
  const clean = await patchFunction(source, { ...strict, replacement: item.replacement })
  assert.equal(clean.ok, true)
  return {
    file: item.file,
    calls: ['anchor(.5,.5,0,0)', 'gust()'],
    before,
    intended,
    extraLine: 'x += .125',
    unintended,
    initiallyPassed: true,
    guard,
    stopped: rejected.diagnostic.code,
    expected: rejected.diagnostic.expected,
    actual: rejected.diagnostic.actual,
    guardedEditPassed: true,
  }
}
