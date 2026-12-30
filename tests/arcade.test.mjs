import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { code } from '../web/arcade/compile.mjs'
import { machine, allArenas, options } from '../web/arcade/runtime.mjs'
import { room } from '../web/arcade/room.mjs'
import { readArena } from '../web/goldsrc/import.mjs'
import { createArenaMesh } from '../web/goldsrc/mesh.mjs'
import { owls, stayUp } from '../web/arcade/owls.mjs'
import { dailyMarks, nightPlan } from '../web/arcade/dusk.mjs'
import { dailyWaves, nightMarks } from '../web/arcade/shifts.mjs'
import { Vec3, Raycaster } from '../packages/engine/render/index.mjs'

const source = code()
const compiler = createCompiler(read('compiler/veyrac.wasm'))
const binary = new WebAssembly.Module(
  compiler.compile(source, { metadata: true, maxBytes: 64 << 20 }).bytes,
)
const maps = await allArenas(readArena)
const fresh = (map = 0, mode = 0, count = 8, seed = 78) => {
  const vm = machine(binary)
  vm.start(options({ map, mode, count, seed }), maps)
  return vm
}
test('Fizz Riot Veyra rules run in independent scalar and optimized WebAssembly instances', () => {
  for (const optimize of [false, true]) {
    const bytes = compiler.compile(source, {
      metadata: true,
      tests: true,
      maxBytes: 64 << 20,
      optimize,
      simd: optimize,
    }).bytes
    const compiled = new WebAssembly.Module(bytes)
    const meta = JSON.parse(
      new TextDecoder().decode(WebAssembly.Module.customSections(compiled, 'veyra')[0]),
    )
    assert.ok(meta.tests.length >= 15)
    for (const item of meta.tests) {
      const e = new WebAssembly.Instance(compiled, { math: Math }).exports
      assert.doesNotThrow(() => e[item.name](), item.title)
    }
  }
})
test('a human starts facing a usable path on either side of every map', async () => {
  const vm = machine(binary)
  const { s, a, e } = vm
  const p = a.player
  assert.deepEqual([options().level, options().count], [0, 6])
  for (let map = 0; map < 6; map++) {
    const mesh = map < 4 ? null : await createArenaMesh(maps[map])
    const checked = new Set()
    for (let seed = 10; seed < 138; seed++) {
      vm.start(options({ map, seed }), maps)
      for (let seat = 0; seat < 2; seat++) {
        assert.ok(e.seat(seat, true, 0, 0))
        const origin = new Vec3(p.x[seat], e.eye(seat), p.z[seat])
        const id = origin.toArray().join()
        if (checked.has(id)) continue
        checked.add(id)
        const yaw = p.yaw[seat]
        const look = new Vec3(Math.sin(yaw), 0, -Math.cos(yaw))
        const distance = e.ray(...origin.toArray(), ...look.toArray(), 100)
        assert.ok(distance >= 4, 'Blocked spawn at ' + id + ' on ' + map)
        if (mesh) {
          const near = new Raycaster(origin, look, 0, 4)
          assert.equal(near.intersectObject(mesh).length, 0, 'Visible wall at ' + id + ' on ' + map)
        }
      }
      if (checked.size === s.spawnCount) break
    }
    assert.equal(checked.size, s.spawnCount)
    mesh?.geometry.dispose()
    mesh?.material.dispose()
  }
})
test('all six maps admit a player at every spawn and every objective', () => {
  assert.notEqual(maps[4].identity, maps[5].identity)
  for (let map = 0; map < 6; map++) {
    const { s, a, e } = fresh(map)
    assert.equal(s.area, map)
    if (map >= 4) assert.equal(s.spawnCount, maps[map].spawns.length)
    for (const [name, n] of [
      ['site', 6],
      ['spawn', s.spawnCount],
      ['launch', s.padCount],
      ['collectible', s.itemCount],
    ]) {
      const g = a[name]
      for (let i = 0; i < n; i++)
        assert.equal(e.fits(g.x[i], g.y[i], g.z[i], 1.75, 0.46), 1, map + ' ' + name + ' ' + i)
    }
  }
})
test('the common movement controller climbs each marked ladder and enters low vents', () => {
  for (const map of [4, 5]) {
    const { s, a, e } = fresh(map, 0, 2)
    assert.equal(s.crossingCount, maps[map].links.length)
    const p = a.player
    for (const [n, [x, y, z, tx, ty, tz]] of maps[map].links.entries()) {
      assert.ok(e.begin(map, 0, 1, 2, 90, 17))
      assert.ok(e.seat(0, true, 0, 0))
      assert.ok(e.seat(1, true, 1, 1))
      p.x[0] = x
      p.y[0] = y
      p.z[0] = z
      let arrived = false
      for (let tick = 0; tick < 280; tick++) {
        e.command(0, tick, 1, 0, Math.atan2(tx - x, z - tz), 0.1, 0, -1)
        e.tick()
        assert.ok(e.fits(p.x[0], p.y[0], p.z[0], e.height(0), 0.01))
        if (Math.abs(p.y[0] - ty) < 0.22 && Math.hypot(tx - p.x[0], tz - p.z[0]) < 0.31) {
          arrived = true
          break
        }
      }
      assert.ok(arrived, 'map ' + map + ' ladder ' + n)
    }
  }
})
test('prediction-free room snapshots converge after a two-seat firefight', () => {
  const settings = options({ mode: 0, count: 2, map: 1, seed: 42 }),
    world = room(binary, settings, maps)
  const clients = [fresh(1, 0, 2, 42), fresh(1, 0, 2, 42)],
    updates = [[], []]
  for (const id of [0, 1]) {
    assert.ok(
      world.add(id, { skin: id, team: id }, message => {
        if (message instanceof Uint8Array) assert.ok(clients[id].apply(message, 1))
        else updates[id].push(message)
      }),
    )
  }
  assert.equal(
    world.add(2, {}, () => {}),
    false,
  )
  assert.equal(world.receive(1, { type: 'start' }), false)
  assert.equal(world.receive(0, { type: 'start' }), true)
  const { a, s } = world.simulation,
    p = a.player
  for (const i of [0, 1]) {
    p.x[i] = -23 + i * 4
    p.y[i] = 0
    p.z[i] = 2
    p.protection[i] = 0
    p.shield[i] = 20
  }
  const command = { forward: 0, side: 0, yaw: Math.PI * 0.5, pitch: -0.085, keys: 1, gun: 0 }
  const first = clients[0].packet(1, command)
  assert.ok(world.receive(0, first))
  assert.equal(world.receive(0, first), false)
  assert.equal(world.receive(0, first.slice(1)), false)
  assert.equal(world.receive(0, clients[0].packet(2, { ...command, forward: 2 })), false)
  assert.equal(world.receive(1, { type: 'hit', x: 200, score: 400 }), false)
  assert.equal(s.scoreA, 0)
  const old = world.simulation.snapshot(1)
  for (let n = 0; n < 40; n++) {
    world.receive(0, clients[0].packet(n + 3, command))
    world.pulse(1000 + n * 34)
  }
  assert.ok(p.shots[0] > 0)
  for (const client of clients) {
    assert.equal(client.s.scoreA, 1)
    assert.equal(client.s.scoreB, 0)
    assert.equal(client.a.player.alive[1], 0)
    assert.equal(client.a.player.falls[1], 1)
    assert.equal(client.a.player.pops[0], 1)
    assert.equal(client.apply(old, 1), false)
    assert.equal(client.apply(world.simulation.snapshot(1), 2), false)
  }
  assert.deepEqual(clients[0].snapshot(1), clients[1].snapshot(1))
  world.remove(0)
  assert.equal(updates[1].at(-1).owner, true)
  assert.equal(world.simulation.a.player.human[0], 0)
})
test('free-for-all rematches, timed results and persistent progress remain separate', () => {
  const vm = fresh(0, 1, 2),
    { e, s, a } = vm
  e.seat(0, true, 1, 0)
  e.seat(1, true, 2, 0)
  e.clock.value = s.duration - 1
  a.player.score[0] = 3
  a.player.pops[0] = 3
  e.tick()
  assert.equal(s.result, 0)
  const reward = e.settle(0)
  assert.ok(reward > 0)
  assert.equal(e.settle(0), 0)
  assert.equal(a.progress[2], 1)
  assert.equal(a.progress[0], reward)
  vm.start(options({ map: 3, mode: 6 }), maps)
  assert.equal(a.progress[0], reward)
  assert.equal(s.clock, 0)
  assert.equal(s.result, -2)
  assert.equal(a.player.pops[0], 0)
})
test('all eight modes start on every layout and have valid motion and a finite time limit', () => {
  for (let map = 0; map < 6; map++) {
    for (let mode = 0; mode < 8; mode++) {
      const { a, s, e } = fresh(map, mode)
      for (let t = 0; t < 42; t++) e.tick()
      assert.equal(s.clock, 42)
      const p = a.player
      for (let i = 0; i < s.population; i++)
        if (p.alive[i]) {
          assert.ok(e.fits(p.x[i], p.y[i], p.z[i], e.height(i), 0.01), [map, mode, i].join('/'))
        }
      e.clock.value = s.duration - 1
      e.tick()
      assert.notEqual(s.result, -2, 'time limit ' + map + '/' + mode)
    }
  }
})
test('a random map request visits each of the six levels', () => {
  const { e } = fresh()
  const values = new Set()
  for (let n = 0; n < 90; n++) values.add(e.randomMap(n * 139480223))
  assert.deepEqual([...values].sort(), [0, 1, 2, 3, 4, 5])
})

test('After dark lets a newcomer in and keeps a skilled player busy', () => {
  const vm = machine(binary)
  const middle = list => list.toSorted((x, y) => x - y)[list.length >> 1]
  const waves = Object.fromEntries(
    Object.keys(owls).map(name => [
      name,
      Array.from({ length: 12 }, (_, i) => {
        assert.ok(vm.e.startNight(i % 4, 1000 + i * 7919, 1, 0, 0))
        const run = stayUp(vm, owls[name], { seed: i + 1 })
        assert.equal(vm.s.result, 1)
        for (const field of ['x', 'y', 'z', 'vx', 'vy', 'vz'])
          assert.ok(vm.a.player[field].every(Number.isFinite))
        return run.cleared
      }),
    ]),
  )
  assert.ok(waves.newcomer.every(n => n >= 1))
  assert.ok(middle(waves.newcomer) >= nightMarks[0] - 1)
  assert.ok(middle(waves.newcomer) < middle(waves.regular))
  assert.ok(middle(waves.regular) < middle(waves.skilled))
  assert.ok(waves.skilled.every(n => n < 25))
})
test('A newcomer can finish a daily night, a regular usually does', () => {
  const vm = machine(binary),
    days = 14
  const share = name => {
    let done = 0
    for (let i = 0; i < days; i++) {
      const plan = nightPlan('daily', { day: 20803 + i })
      vm.e.startNight(plan.map, plan.seed, 1, 0, 0)
      done += stayUp(vm, owls[name], { seed: i + 1, until: dailyWaves }).cleared >= dailyWaves
    }
    return done / days
  }
  const newcomer = share('newcomer'),
    regular = share('regular')
  assert.ok(newcomer >= 0.25 && newcomer <= 0.75, 'newcomer ' + newcomer)
  assert.ok(regular >= 0.75, 'regular ' + regular)
})
test('A daily night has the same street, guests and syrups at any pace', () => {
  const vm = machine(binary)
  for (let day = 20817; day < 20821; day++) {
    const plan = nightPlan('daily', { day })
    const marks = dailyMarks(vm, plan)
    assert.ok(marks[0] > 0 && marks[0] < marks[1] && marks[1] < marks[2])
    const lists = ['newcomer', 'skilled'].map(name => {
      vm.e.startNight(plan.map, plan.seed, 1, 0, 0)
      const seen = [[...vm.a.guests].slice(0, vm.s.coming)]
      const run = stayUp(vm, owls[name], { seed: 3, until: 1 })
      if (run.cleared) seen.push([...vm.a.tray])
      return seen
    })
    const both = Math.min(lists[0].length, lists[1].length)
    assert.deepEqual(lists[0].slice(0, both), lists[1].slice(0, both))
  }
})
