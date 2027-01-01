// Time the public Simulation.step API with the same rules module on both
// sides, including fuel, end conditions and state / event validation.
import { execFileSync } from 'node:child_process'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { cpus, loadavg } from 'node:os'
import assert from 'node:assert/strict'
import { Simulation } from '../../engine/packages/engine/app/simulation.mjs'
import { loadProject } from '../../engine/packages/engine/cli/project.mjs'
import { median } from '../../labs/bench/independent/stats.mjs'
import { digest, traces } from './fixtures.mjs'

const [mode, file, stage = 'first'] = process.argv.slice(2)
assert.ok(['verify', 'check', 'time'].includes(mode))
const root = fileURLToPath(new URL('../../engine/', import.meta.url))
const base = 'a6f93a5c520528e44dd1cdf71f1fa1fa00ea7654'
const orig = path =>
  execFileSync('git', ['-C', root, 'show', base + ':packages/engine/' + path], { encoding: 'utf8' })
const revised = path => read(join(root, 'packages/engine', path), 'utf8')
const track = loadProject(join(root, 'packages/engine/cli/templates/2d'))
const work = join(import.meta.dirname, stage)
const variants = ['engine', 'veyra', 'checked']
const image = Object.fromEntries(variants.map(key => [key, read(join(work, key + '.wasm'))]))
const inputs = {
  base,
  stage,
  modules: Object.fromEntries(variants.map(key => [key, digest(image[key])])),
  sources: Object.fromEntries(
    ['app/simulation.mjs', 'play/frame.mjs', 'app/state.mjs', 'play/format.mjs'].map(name => [
      name,
      [digest(orig(name)), digest(revised(name))],
    ]),
  ),
}
const items = await traces()
const profiles = items.flatMap((item, i) =>
  variants.map((profile, j) => ({ item, profile, idx: 3 * i + j })),
)
const participants = ['old', 'new']
const threshold = 2_000_000,
  rounds = 40,
  warmup = 10
const profile = ({ item, profile }) => profile + '-' + item.info.key
const ready = probes => [0, 1].every(i => median(probes.map(v => v[i])) >= threshold)
function verify(r) {
  assert.equal(r.format, 'veyra.play.host.1')
  assert.deepEqual(r.inputs, inputs)
  assert.equal(r.rounds, rounds)
  assert.equal(r.warmup, warmup)
  assert.equal(r.threshold, threshold)
  assert.equal(r.tasks.length, profiles.length)
  assert.deepEqual(
    r.traces,
    items.map(t => t.info),
  )
  for (const [index, row] of r.tasks.entries()) {
    assert.equal(row.name, profile(profiles[index]))
    assert.deepEqual(Object.keys(row.samples), participants)
    assert.equal(row.calls, 2 ** (row.probes.length - 1))
    for (const [j, trials] of row.probes.entries()) {
      assert.equal(trials.length, 3)
      for (const trial of trials)
        assert.ok(trial.length === 2 && trial.every(t => t > 0 && Number.isSafeInteger(t)))
      assert.equal(ready(trials), j === row.probes.length - 1)
    }
    const times = participants.map(key => {
      const data = row.samples[key]
      assert.ok(data.length === rounds && data.every(t => t > 0 && Number.isSafeInteger(t)))
      return median(data) / row.calls / 1000
    })
    console.log(row.name, ...times.map(t => t.toFixed(3)), (times[1] / times[0]).toFixed(4))
  }
}
if (mode === 'verify') {
  verify(JSON.parse(read(file)))
} else {
  const temp = join(root, '.tmp')
  mkdirSync(temp, { recursive: true })
  const old = mkdtempSync(join(temp, 'sim-old-'))
  try {
    for (const name of ['app/state.mjs', 'play/format.mjs']) assert.equal(orig(name), revised(name))
    const rewrite = (src, name) =>
      src.replace(
        "'./" + name.split('/').at(-1) + "'",
        JSON.stringify(pathToFileURL(join(root, 'packages/engine', name)).href),
      )
    write(join(old, 'frame.mjs'), rewrite(orig('play/frame.mjs'), 'play/format.mjs'))
    write(
      join(old, 'simulation.mjs'),
      rewrite(orig('app/simulation.mjs'), 'app/state.mjs').replace(
        "'../play/frame.mjs'",
        "'./frame.mjs'",
      ),
    )
    const { Simulation: Original } = await import(pathToFileURL(join(old, 'simulation.mjs')))
    const sims = [Original, Simulation].map(Host =>
      Object.fromEntries(
        variants.map(id => {
          const game = new Host(track.project, image[id], { fuel: track.fuel })
          return [id, { game, start: game.snapshot() }]
        }),
      ),
    )
    function compare() {
      for (const { profile: id, item } of profiles) {
        const pair = sims.map(side => side[id])
        for (const { game, start } of pair) game.restore(start)
        for (const command of item.commands) {
          for (const { game } of pair) assert.ok(game.step(command))
          for (const key of ['hash', 'values', 'events', 'result', 'state'])
            assert.deepEqual(pair[0].game[key], pair[1].game[key])
        }
        for (const { game } of pair) {
          assert.equal(game.hash, item.info.hash)
          assert.equal(game.step(7), false)
          const prev = game.vm
          game.reset()
          assert.notEqual(prev, game.vm)
          assert.equal(game.tick, 0)
        }
      }
    }
    compare()
    if (mode === 'time') {
      const now = process.hrtime.bigint
      const measure = ({ profile: id, item, idx }, r, calls) => {
        const result = []
        for (let j = 0; j < 2; j++) {
          const k = (idx + j + r) & 1
          const { game, start } = sims[k][id]
          const cmds = item.commands
          let total = 0
          for (let repeat = 0; repeat < calls; repeat++) {
            game.restore(start)
            const begin = now()
            for (let t = 0; t < cmds.length; t++) game.step(cmds[t])
            total += Number(now() - begin)
          }
          assert.equal(game.hash, item.info.hash)
          result[k] = total
        }
        return result
      }
      const begin = new Date().toISOString(),
        load = loadavg()
      const tasks = profiles.map(row => {
        const probes = []
        for (let n = 1; n <= 65536; n *= 2) {
          const times = [0, 1, 2].map(i => measure(row, i, n))
          probes.push(times)
          if (ready(times))
            return { name: profile(row), calls: n, probes, samples: { old: [], new: [] } }
        }
        throw Error('Batch too short')
      })
      for (let r = 0; r < rounds + warmup; r++) {
        for (let j = 0; j < tasks.length; j++) {
          const k = (j + r) % tasks.length
          const times = measure(profiles[k], r, tasks[k].calls)
          if (r >= warmup)
            for (const [index, name] of participants.entries())
              tasks[k].samples[name].push(times[index])
        }
      }
      const record = {
        format: 'veyra.play.host.1',
        inputs,
        begin,
        end: new Date().toISOString(),
        loadBefore: load,
        loadAfter: loadavg(),
        rounds,
        warmup,
        threshold,
        unit: 'nanoseconds per batch',
        machine: cpus()[0].model,
        node: process.version,
        traces: items.map(t => t.info),
        tasks,
      }
      compare()
      verify(record)
      write(file, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' })
    } else console.log('Two hosts and three profiles agree at every tick.')
  } finally {
    rmSync(old, { recursive: true, force: true })
  }
}
