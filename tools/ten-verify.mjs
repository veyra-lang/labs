import { execFileSync } from 'node:child_process'
import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { topics } from '../web/ten/catalog.mjs'
import { compile, instantiate, prepareFlow } from '../src/index.mjs'

const cli = process.argv[2] || 'build/veyra'
const command = (...args) => execFileSync(cli, args, { encoding: 'utf8' }).trim()
let checks = 0
for (const item of topics) {
  const path = 'examples/ten/' + item.key + '.vey'
  const source = read(path, 'utf8')
  const flags = item.key === 'lamps' ? ['--threads', '3'] : []
  const result = command('test', path)
  assert.match(result, /tests passed/)
  const checksRun = +result
    .split('\n')
    .at(-1)
    .match(/\((\d+) assertions?\)/)[1]
  checks += checksRun
  const expected = +command('run', path, ...flags)
  const v = compile(source, { tests: true })
  assert.equal(v.engine, 'veyrac')
  const scheme = instantiate(v)
  const answer = scheme.call('main')
  assert.ok(Math.abs(answer - expected) < 1e-6 && Math.abs(answer - item.test) < 1e-6, item.key)
  for (const test of scheme.manifest.tests) instantiate(scheme.module).call(test.name)
  if (item.key === 'lamps') {
    const model = instantiate(v)
    const flow = await prepareFlow(model, 'frame', { backend: 'workers', workers: 3 })
    try {
      model.call('reset')
      await flow.run()
      for (const key of ['lamp.position', 'lamp.speed', 'lamp.brightness'])
        assert.deepEqual(model.arrays[key], scheme.arrays[key])
    } finally {
      flow.dispose()
    }
  }
  console.log(item.key, 'main()', answer, 'checks', checksRun)
}
console.log(topics.length, 'native and WebAssembly programs passed.', checks, 'native assertions.')
