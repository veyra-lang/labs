// Replay one recording with the same edit in every route. Never write into a project.
import { readFileSync as read } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { withStdio } from '../prompts/study.mjs'

const directory = fileURLToPath(new URL('.', import.meta.url))
const hash = data => createHash('sha256').update(data).digest('hex')
export const cases = JSON.parse(read(join(directory, 'cases.json')))
export const routes = ['inspect', 'only', 'rules', 'edit']
export async function run(root, spec, route) {
  const { id, goal, target, find, replacement, added, unitNames } = spec
  const working = join(directory, 'games', id)
  const sources = [...unitNames, 'win.json', 'miss.json', 'project.json']
  const inputs = () =>
    Object.fromEntries(sources.map(name => [name, hash(read(join(working, name)))]))
  const before = inputs()
  const executable = join(root, 'node_modules', '@veyra-lang')
  const lang = route === 'edit'
  const profile = route === 'rules'
  const verify = route === 'negative'
  const command = lang
    ? [
        join(executable, 'mcp', 'cli.mjs'),
        '--stdio',
        '--edit',
        '--source',
        'rules.vey',
        ...unitNames.slice(0, -1).flatMap(name => ['--with', name]),
      ]
    : [
        join(executable, 'studio', 'agent', 'cli.mjs'),
        '--stdio',
        ...(profile ? ['--rules'] : []),
        '--recording',
        'win.json',
      ]
  const record = await withStdio(
    goal,
    working,
    command,
    lang ? 2 : profile ? 3 : 6,
    async (call, catalog) => {
      const ask = async (name, args = {}) => {
        const response = await call(name, args)
        assert.equal(response.ok, true, JSON.stringify(response))
        return response
      }
      const change = { target, find, replacement, tests: added }
      if (lang) {
        const choice = await ask('veyra_focus', { goal, target })
        const reply = await ask('veyra_patch', { ...change, revision: choice.revision })
        assert.equal(reply.written, false)
        assert.equal(reply.checks.distinguished, 1)
        return { revision: choice.revision, checks: reply.checks }
      }
      if (profile)
        assert.deepEqual(catalog.tools.map(t => t.name).sort(), [
          'game_compare',
          'game_rule',
          'game_summary',
        ])
      const summary = await ask('game_summary')
      const match = await ask('game_rule', { goal })
      const rank = match.functions.findIndex(fn => fn.target === target)
      assert.ok(rank >= 0)
      const focus = await ask('game_rule', { goal, target })
      const { revision } = focus
      const patch = { ...change, revision }
      if (verify) {
        // A score-only query hides the deliberate drift. A whole-state guard must detect it.
        const bad = { target, revision, replacement: spec.wrong, tests: added }
        const narrow = await ask('game_compare', { ...patch, fields: ['score'] })
        assert.deepEqual(await ask('game_compare', { ...bad, fields: ['score'] }), narrow)
        const rejected = await call('game_compare', { ...bad, only: ['score'] })
        assert.equal(rejected.ok, false)
        assert.equal(rejected.diagnostic.code, 'V_REPLAY_EXPECTATION')
        assert.equal(rejected.unexpected, 1)
        assert.equal(rejected.firstUnexpected.name, spec.unexpected)
        if (id === 'bells') assert.equal(rejected.firstUnexpected.ticks, 1)
        return rejected.firstUnexpected
      }
      const keys = Object.keys(summary.final)
      const changes = []
      let checked = 0
      function confirm(reply, list, count) {
        assert.deepEqual(reply.stoppedAt, [null, null])
        assert.equal(reply.checks.distinguished, 1)
        for (const row of list) changes.push({ name: row.name, first: row.first, ticks: row.ticks })
        checked += count
      }
      if (route === 'inspect') {
        for (let first = 0; first < keys.length; first += 16) {
          const fields = keys.slice(first, first + 16)
          const reply = await ask('game_compare', first === 0 ? patch : { ...patch, fields })
          assert.deepEqual(reply.fields, fields)
          confirm(reply, reply.changedFields, fields.length)
        }
      } else {
        const reply = await ask('game_compare', { ...patch, only: ['score'] })
        confirm(reply, reply.changes, reply.fieldsChecked)
      }
      assert.deepEqual(
        changes.map(r => r.name),
        ['score'],
      )
      assert.equal(checked, keys.length)
      return { revision, rank: rank + 1, changes, checked, ticks: summary.ticks }
    },
  )
  assert.deepEqual(before, inputs())
  return { id, route, ...record }
}
