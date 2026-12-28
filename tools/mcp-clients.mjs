// Optional interoperability run. Install both client SDKs in a disposable
// prefix and pass its path here. Neither SDK is a Veyra runtime dependency.
import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { version } from '../src/index.mjs'

const dir = resolve(process.argv[2] ?? '.')
const cli = resolve(process.argv[3] ?? 'packages/mcp/cli.mjs')
const require = createRequire(join(dir, 'fixture.cjs'))
for (const generation of ['legacy', 'modern']) {
  const legacy = generation === 'legacy'
  const { Client } = require(
    legacy ? '@modelcontextprotocol/sdk/client/index.js' : '@modelcontextprotocol/client',
  )
  const { StdioClientTransport } = require(
    legacy ? '@modelcontextprotocol/sdk/client/stdio.js' : '@modelcontextprotocol/client/stdio',
  )
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [cli],
    cwd: dir,
    env: {},
    stderr: 'pipe',
  })
  const protocol = new Set()
  const send = transport.send.bind(transport)
  transport.send = (msg, options) => {
    const wire =
      msg.params?._meta?.['io.modelcontextprotocol/protocolVersion'] ?? msg.params?.protocolVersion
    if (wire) protocol.add(wire)
    return send(msg, options)
  }
  const client = new Client(
    { name: 'veyra-interoperability', version },
    { capabilities: {}, ...(legacy ? {} : { versionNegotiation: { mode: 'auto' } }) },
  )
  try {
    await client.connect(transport)
    const result = await client.listTools()
    assert.equal(result.tools.length, 9)
    const call = async (name, args = {}) => {
      const response = await client.callTool({ name, arguments: args })
      const body = JSON.parse(response.content[0].text)
      assert.deepEqual(body, response.structuredContent)
      assert.equal(!!response.isError, !body.ok)
      return body
    }
    const ids = await call('veyra_examples')
    assert.ok(ids.examples.length >= 34)
    const demo = await call('veyra_examples', { id: 'game' })
    assert.ok((await call('veyra_check', { source: demo.source })).ok)
    const reference = await call('veyra_guide', { topic: 'guard' })
    assert.ok(reference.lowering && reference.meaning)
    const original = 'pub fn main(n: int = 0) -> int = n + 4 test "sum" { assert main(1) == 5 }'
    const compact = await call('veyra_focus', {
      source: original,
      target: 'main',
      goal: 'Cap the sum at 20.',
    })
    assert.ok(compact.prompt.includes('n + 4'))
    const patch = await call('veyra_patch', {
      source: original,
      target: 'main',
      revision: compact.revision,
      replacement: '= min(n + 4, 20)',
      tests: 'test "limit" { assert main(18) == 20 }',
    })
    assert.equal(patch.checks.distinguished, 1)
    assert.equal(patch.written, false)
    const proposed = original.replace('n + 4', 'n + 6').replace('== 5', '== 7')
    assert.equal((await call('veyra_review', { original, proposed })).phase, 'original tests')
    assert.ok((await call('veyra_format', { source: original })).source.includes('n + 4'))
    const report = await call('veyra_trace', { source: original, args: [5] })
    assert.equal(report.result, 9)
    const diff = await call('veyra_compare', { original, proposed, entry: 'main', inputs: [[2]] })
    assert.equal(diff.first.before, 6)
    assert.equal(diff.first.after, 8)
    assert.equal((await call('veyra_check', { source: 'pub fn unfinished(' })).ok, false)
    assert.deepEqual([...protocol], [legacy ? '2025-11-25' : '2026-07-28'])
    console.log(
      generation,
      'versions',
      Array.from(protocol),
      '·',
      ids.examples.length,
      'starters · all nine tools passed',
    )
  } finally {
    await client.close()
  }
  const editing = new Client(
    { name: 'veyra-edits', version },
    { capabilities: {}, ...(legacy ? {} : { versionNegotiation: { mode: 'auto' } }) },
  )
  try {
    await editing.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [cli, '--edit', '--source', resolve('examples/prediction.vey')],
        cwd: dir,
        env: {},
        stderr: 'pipe',
      }),
    )
    const { tools } = await editing.listTools()
    assert.deepEqual(
      tools.map(t => t.name),
      ['veyra_focus', 'veyra_patch'],
    )
    const args = { target: 'gust', goal: 'Remove the gust.' }
    const context = await editing.callTool({ name: 'veyra_focus', arguments: args })
    const response = await editing.callTool({
      name: 'veyra_patch',
      arguments: {
        target: 'gust',
        revision: context.structuredContent.revision,
        replacement: '{vx=0.0 vy=0.0}',
        tests: 'test "calm" { gust() assert vx==0.0 && vy==0.0 }',
      },
    })
    assert.equal(response.structuredContent.checks.distinguished, 1)
    console.log(generation, 'two-tool catalogue and attached-file checks passed')
  } finally {
    await editing.close()
  }
}
