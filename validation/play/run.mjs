import { execFileSync } from 'node:child_process'
import { readFileSync as read, writeFileSync } from 'node:fs'
import { cpus, loadavg } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import {
  compareState,
  traces,
  tape,
  webModules,
  native,
  web,
  files,
  digest,
  verifyAll,
} from './fixtures.mjs'

const [dir, target, output] = process.argv.slice(2)
assert.ok(dir && ['native', 'web'].includes(target) && output)
const folder = resolve(dir)
const raw = read(join(folder, 'build.json'))
const build = JSON.parse(raw)
assert.deepEqual(files(), build.sources)
for (const [file, sha] of Object.entries(build.artifacts))
  assert.equal(digest(read(join(folder, file))), sha)
const items = await traces()
const input = tape(items)
assert.equal(digest(input), build.tape)
assert.deepEqual(
  build.traces,
  items.map(t => t.info),
)
const participants = target === 'web' ? web : native
const rounds = 40,
  threshold = 2000000,
  warmup = 10
const record = {
  format: 'veyra.play.timing.1',
  compiler: build.compiler,
  build: digest(raw),
  target,
  cpu: cpus()[0].model,
  arch: process.arch,
  os: process.platform,
  version: process.version,
  started: new Date().toISOString(),
  loadBefore: loadavg(),
  rounds,
  warmup,
  threshold,
  unit: 'nanoseconds per batch',
  participants,
}
const now = process.hrtime.bigint

function batch(vm, game, n) {
  const { commands, frames, info } = game
  const step = vm.step,
    fuel = vm.fuel,
    limit = vm.limit
  let total = 0
  for (let i = 0; i < n; i++) {
    vm.reset()
    const begin = now()
    if (fuel) {
      for (let j = 0; j < commands.length; j++) {
        fuel.value = limit
        step(commands[j])
      }
    } else {
      for (let j = 0; j < commands.length; j++) step(commands[j])
    }
    total += Number(now() - begin)
  }
  compareState(vm.read(), frames.at(-1), vm.id + ' ' + info.key)
  assert.ok(Number.isSafeInteger(total) && total > 0)
  return total
}
function measure(modules, t, round, n) {
  const result = [],
    lang = modules.length
  const order = Math.floor(round / lang) % 2 ? -1 : 1
  for (let i = 0; i < lang; i++) {
    const k = (round + t + order * i + lang) % lang
    result[k] = batch(modules[k], items[t], n)
  }
  return result
}

function webTrial() {
  const modules = webModules(folder, build)
  assert.equal(verifyAll(modules, items), build.checked.web)
  const probes = []
  const tasks = items.map(({ info }, i) => {
    const rows = []
    const samples = Object.fromEntries(web.map(k => [k, []]))
    for (let calls = 1; calls <= 65536; calls *= 2) {
      const times = [0, 1, 2].map(r => measure(modules, i, r, calls))
      rows.push(times)
      if (web.every((_, k) => times.filter(r => r[k] >= threshold).length >= 2)) {
        probes.push(rows)
        return { name: info.key, calls, samples }
      }
    }
    throw new RangeError('Batch limit reached')
  })
  for (let r = 0; r < warmup + rounds; r++) {
    for (let j = 0; j < tasks.length; j++) {
      const i = (r + j) % tasks.length
      const elapsed = measure(modules, i, r, tasks[i].calls)
      if (r >= warmup) for (const [k, id] of web.entries()) tasks[i].samples[id].push(elapsed[k])
    }
  }
  assert.equal(verifyAll(modules, items), build.checked.web)
  return { probes, tasks }
}

const data =
  target === 'web'
    ? webTrial()
    : JSON.parse(
        execFileSync('./driver', ['time', ...native.map(k => './' + k + '.dylib')], {
          input,
          cwd: folder,
          timeout: 600000,
        }),
      )
const result = { ...record, ...data, finished: new Date().toISOString(), loadAfter: loadavg() }
writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
console.log(target, process.version, result.started, result.finished)
