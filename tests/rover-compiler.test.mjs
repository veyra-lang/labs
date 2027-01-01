import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile } from '../src/index.mjs'
import { game } from './rover-online-kit.mjs'
import { MAX_ROVERS, rover } from '../web/rover-pack/sim/rover.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { fingerprint } from '../web/rover-server/print.mjs'

const file = path => read(new URL('../web/' + path, import.meta.url))
const units = 'base road touch wheels drive loose pilot step'.split(' ').map(name => ({
  name: name + '.vey',
  source: file('rover-pack/sim/' + name + '.vey').toString(),
}))

test('a compiler upgrade can replay the shipped simulation without replacing its network identity', async () => {
  const shipped = file('rover-pack/files/rover.wasm')
  assert.equal(await fingerprint(file('rover-server/game/sim.mjs').toString(), shipped), PRINT)
  const programs = [shipped, compile(units).bytes, compile(units, { checked: true }).bytes]
  const modules = programs.map(image => new WebAssembly.Module(image))
  for (const [track, n] of [
    [12, 6],
    [1, MAX_ROVERS],
  ]) {
    const road = game.track({ track })
    const settings = {
      players: Array.from({ length: n }, () => ({})),
      skill: 1,
      seed: 32767,
      laps: 1,
    }
    const races = modules.map(m => rover(m, road, settings))
    const command = i => [{ throttle: 1, steer: i < 75 ? 0.25 : -0.125, brake: i === 104 ? 1 : 0 }]
    let saved
    for (let i = 0; i < 152; i++) {
      for (const r of races) r.step(command(i))
      if (i === 75 || i === 151) {
        const expected = races[0].save()
        for (const r of races.slice(1))
          assert.ok(Buffer.from(r.save()).equals(expected), 'first difference at ' + i)
        if (i === 75) saved = expected
      }
    }
    const final = races[0].save()
    for (const r of races.slice(1)) {
      r.load(saved)
      for (let i = 76; i < 152; i++) r.step(command(i))
      assert.ok(Buffer.from(r.save()).equals(final), 'restart changed outcome')
    }
  }
})
