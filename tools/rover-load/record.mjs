// Record one seed locally before any sockets open. During the timed drive
// each socket sends its seat's own quantized controls. Only declared bots
// are ever allowed to leave their input to the race simulation.
import assert from 'node:assert/strict'
import { setImmediate as yieldLoop } from 'node:timers/promises'
import { world } from '../../web/rover-server/racer.mjs'
import { RULES, loadout, rival } from '../../web/rover-pack/arena.mjs'
import { pilots } from '../../web/rover-pack/course/pilot.mjs'
import {
  HZ,
  BOT,
  REST,
  checkOf,
  coarse,
  pack,
  unpack,
  writer,
  putSpan,
  stream,
} from '../../web/rover-pack/wire.mjs'

export const seed = 124

export async function record({ seats, grid, period }) {
  const settings = {
    track: 0,
    laps: 1,
    skill: 1,
    seats,
    grid,
    fill: grid > seats,
    sky: 'gold',
    parts: 'own',
    coins: true,
    turbo: true,
    listed: false,
  }
  const desc = {
    rules: RULES,
    mode: 'race',
    track: 0,
    laps: 1,
    seed,
    skill: 1,
    turbo: true,
    sky: 'gold',
    items: { cells: true, nuts: false },
  }
  const game = world()
  const track = game.track(desc)
  const players = Array.from({ length: seats }, (_, i) =>
    loadout({
      skin: i % 8,
      kind: 'courier',
      build: { engine: 'electric', turbine: 1, tire: 'road' },
    }),
  )
  const mine = players[Math.floor(seats / 2)]
  for (let k = 1; k <= grid - seats; k++)
    players.push(
      rival({
        region: track.region,
        skill: 1,
        k,
        seed,
        old: false,
        track,
        mine,
        grid: { count: grid - seats },
      }).loadout,
    )
  const race = game.race({ ...desc, players })
  const controls = pilots(track, race, { skill: 2 })
  const input = players.map((_, i) => (i < seats ? {} : null))
  const checks = new Map()
  const lines = Array.from({ length: seats }, () => stream(REST))
  const words = lines.map(() => new Uint32Array(90 * HZ).fill(REST))
  let end = Infinity
  for (let t = 0; t < end; t++) {
    if (t >= words[0].length - HZ) throw Error('Fixture failed to finish in time')
    if (t % 64 === 0) await yieldLoop()
    for (let i = 0; i < seats; i++) {
      if (t % 2 === 0) {
        const word = race.cars[i].finished ? REST : coarse(pack(controls(i, 2)))
        assert.notEqual(word, BOT)
        lines[i].set(t, word)
        unpack(word, input[i])
      }
      words[i][t] = lines[i].last
    }
    race.step(input)
    race.harm?.events()
    race.harm?.struck()
    if (race.tick % 240 === 0) checks.set(race.tick, checkOf(race.save()))
    if (!Number.isFinite(end) && race.cars.slice(0, seats).every(c => c.finished > 0))
      end = race.tick + Math.ceil(1.2 * HZ)
  }
  const write = writer()
  const packets = lines.map(line => {
    const list = []
    for (let t = 0; t < end + HZ; t += period)
      list.push(putSpan(write.clear().byte(6).byte(0), line, t, t + period).done())
    return list
  })
  const finish = race.cars.slice(0, seats).map(c => c.finished)
  return { settings, desc, players, checks, words, packets, finish }
}
