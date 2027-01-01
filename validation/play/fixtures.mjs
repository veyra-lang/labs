import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read } from 'node:fs'
import { join } from 'node:path'
import { loadProject, compileGame } from '../../engine/packages/engine/cli/project.mjs'
import { selectPlayer } from '../../engine/packages/engine/cli/play.mjs'
import { gameSources } from '../../engine/packages/engine/play/source.mjs'
import { Simulation } from '../../engine/packages/engine/app/simulation.mjs'
import { createCompiler } from '../../labs/compiler/browser.mjs'
import { emitUnits } from '../../labs/src/units.mjs'

export const digest = raw => createHash('sha256').update(raw).digest('hex')
export const local = name => read(new URL(name, import.meta.url))
export const web = ['veyra', 'checked', 'engine', 'cpp', 'rust']
export const native = ['veyra', 'checked', 'cpp', 'rust']
export const names = ['player', 'idle', 'changes']
export const stateBytes = 1961 * 4
export const lock = JSON.parse(local('../../labs/language.lock.json'))
const root = join(import.meta.dirname, '../../engine/packages/engine/cli/templates/2d')
const game = loadProject(root)
export const units = gameSources(game.project)
const compilerBytes = local('../../labs/compiler/veyrac.wasm')
assert.equal(digest(compilerBytes), lock.wasmSha256)
const cc = createCompiler(compilerBytes)
const original = compileGame(game)
const layout = original.manifest
const vars = layout.globals.filter(e => !e.name.startsWith('$'))
assert.equal(vars.length, 17)
assert.equal(layout.arrays.length, 23)
assert.ok(layout.arrays.every(e => e.bytes === e.size * 4 && ['int', 'real'].includes(e.ty)))
assert.equal(vars.length * 4 + layout.arrays.reduce((v, e) => v + e.bytes, 0), stateBytes)
const fresh = () => new Simulation(game.project, original.bytes, { fuel: game.fuel })
const config = {
  veyra: { simd: true, fuel: false, checked: false },
  checked: { simd: true, fuel: false, checked: true },
  engine: {},
}
export function gameCode() {
  const programs = {}
  const start = new WebAssembly.Instance(new WebAssembly.Module(original.bytes)).exports
  for (const id of web.slice(0, 3)) {
    const built = compileGame(game, config[id])
    assert.deepEqual(built.manifest.arrays, layout.arrays)
    assert.deepEqual(
      built.manifest.globals.filter(e => !e.name.startsWith('$')),
      vars,
    )
    if (id === 'engine') assert.deepEqual(built.bytes, original.bytes)
    programs[id + '.wasm'] = Buffer.from(built.bytes)
    if (id === 'engine') continue
    const opts = { module: true, checked: id === 'checked' }
    const source = emitUnits(cc, units, opts, 'program').code
    let reset = '',
      snapshot = 'static uint32_t outputWords[1961];\n'
    for (const [i, v] of vars.entries()) {
      const value = start[v.name].value
      assert.ok(Number.isInteger(value) && !Object.is(value, -0))
      reset += 'g' + i + '=' + value + ';\n'
      snapshot += 'memcpy(outputWords+' + i + ',vy_global(' + i + '),4);\n'
    }
    let offset = vars.length
    for (const [i, v] of layout.arrays.entries()) {
      reset += 'memset(vy_column(' + i + '),0,' + v.bytes + ');\n'
      snapshot += 'memcpy(outputWords+' + offset + ',vy_column(' + i + '),' + v.bytes + ');\n'
      offset += v.size
    }
    assert.equal(offset * 4, stateBytes)
    const glue =
      '\nvoid restart(void){\n' +
      reset +
      'vx_playReset();}\n' +
      'void step(int32_t input){vx_playStep(input);}\n' +
      'const void *observe(void){\n' +
      snapshot +
      'return outputWords;}\n'
    programs[id + '.c'] = Buffer.from(source + glue)
  }
  return programs
}
export function files() {
  const names = [
    'protocol.md',
    'rules.cpp',
    'rules.rs',
    'fixtures.mjs',
    'build.mjs',
    'run.mjs',
    'runner.c',
  ]
  const entries = names.map(k => [k, digest(local(k))])
  for (const name of ['game.json', 'rules.vey', 'bot.mjs', 'motion.vey'])
    entries.push(['project/' + name, digest(read(join(root, name)))])
  for (const module of units) entries.push(['unit/' + module.name, digest(module.source)])
  return Object.fromEntries(entries)
}
function words(ex) {
  const buf = Buffer.allocUnsafe(stateBytes)
  let offset = 0
  for (const v of vars) {
    const x = ex[v.name].value
    if (v.ty === 'int') buf.writeInt32LE(x, offset)
    else buf.writeFloatLE(x, offset)
    offset += 4
  }
  for (const v of layout.arrays) {
    buf.set(new Uint8Array(ex.memory.buffer, v.offset, v.bytes), offset)
    offset += v.bytes
  }
  return buf
}

export async function traces() {
  const player = await selectPlayer(game, { seed: 1 })
  const items = []
  for (const key of names) {
    const sim = fresh(),
      commands = [],
      frames = [words(sim.vm.exports)]
    const bot = key === 'player' ? player.open(sim) : null
    let bits = 341217,
      command = 0
    while (sim.result === 'running') {
      assert.ok(sim.tick < 2700)
      if (bot) command = bot(sim.tick)
      if (key === 'changes' && sim.tick % 30 === 0) {
        bits ^= bits << 13
        bits ^= bits >>> 17
        bits ^= bits << 5
        command = bits & 31
      }
      assert.equal(command, command | 0)
      commands.push(command)
      assert.ok(sim.step(command))
      frames.push(words(sim.vm.exports))
    }
    const data = Int32Array.from(commands)
    const blob = Buffer.concat(frames)
    const eventCount = sim.vm.exports.playCount.value
    const info = {
      key,
      ticks: commands.length,
      result: sim.result,
      events: eventCount,
      hash: sim.hash,
      commands: digest(Buffer.from(data.buffer)),
      states: digest(blob),
      bytes: blob.length,
    }
    if (key === 'player') {
      assert.equal(info.ticks, 1204)
      assert.equal(info.hash, '27267b29')
      assert.equal(info.result, 'won')
    }
    items.push({ info, commands: data, frames, blob })
  }
  return items
}
export function tape(items) {
  return Buffer.concat(
    items.flatMap(({ commands, blob }) => [
      Buffer.from(Uint32Array.of(commands.length).buffer),
      Buffer.from(commands.buffer),
      blob,
    ]),
  )
}
function stateLabel(word) {
  if (word < vars.length) return vars[word].name
  word -= vars.length
  for (const v of layout.arrays) {
    if (word < v.size) return v.name + '[' + word + ']'
    word -= v.size
  }
  throw new Error('Bad state index')
}
export function compareState(actual, expected, label) {
  assert.equal(actual.length, stateBytes)
  if (expected.equals(actual)) return
  const word = Math.floor(expected.findIndex((v, i) => actual[i] !== v) / 4)
  const show = b => b.readUInt32LE(word * 4).toString(16)
  assert.fail(
    label + ' ' + stateLabel(word) + ' expected 0x' + show(expected) + ' got 0x' + show(actual),
  )
}
export function webModules(folder, manifest) {
  return web.map(id => {
    const bytes = read(join(folder, id + '.wasm'))
    assert.equal(digest(bytes), manifest.artifacts[id + '.wasm'])
    const module = new WebAssembly.Module(bytes)
    assert.deepEqual(WebAssembly.Module.imports(module), [])
    const ex = new WebAssembly.Instance(module).exports
    if (id === 'cpp' || id === 'rust') {
      return {
        id,
        reset: ex.restart,
        step: ex.step,
        read: () => Buffer.from(ex.memory.buffer, ex.observe(), stateBytes),
      }
    }
    const mem = new Uint8Array(ex.memory.buffer)
    const snapshot = mem.slice()
    const globals = vars.map(v => [ex[v.name], ex[v.name].value])
    const fuel = ex.$fuel
    assert.equal(!!fuel, id === 'engine')
    const reset = () => {
      for (const [g, x] of globals) g.value = x
      mem.set(snapshot)
      if (fuel) fuel.value = game.fuel
      ex.playReset()
    }
    return { id, reset, step: ex.playStep, read: () => words(ex), fuel, limit: game.fuel }
  })
}
export function verifyAll(modules, items) {
  let total = 0
  for (const vm of modules)
    for (const { commands, frames, info } of items) {
      vm.reset()
      for (let i = 0; i <= commands.length; i++) {
        if (i > 0) {
          if (vm.fuel) vm.fuel.value = vm.limit
          vm.step(commands[i - 1])
        }
        compareState(vm.read(), frames[i], vm.id + ' ' + info.key + ' ' + i)
        total++
      }
    }
  return total
}
