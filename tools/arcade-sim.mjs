// Play real bot-only matches from start to finish, including the bonus levels.
import { compileArcade } from '../web/arcade/compile.mjs'
import { machine, options, allArenas } from '../web/arcade/runtime.mjs'
import { readArena } from '../web/goldsrc/import.mjs'
import assert from 'node:assert/strict'
const maps = await allArenas(readArena)
const game = machine(await compileArcade())
const { a, s, e } = game,
  p = a.player
const cases = []
for (const seed of process.argv.length > 2 ? process.argv.slice(2).map(Number) : [710]) {
  for (let map = 0; map < 6; map++)
    for (let mode = 0; mode < 8; mode++) {
      game.start(options({ seed, map, mode, count: 8, seconds: 150 }), maps)
      const start = performance.now()
      const seen = new Set()
      let station = 0,
        carried = 0,
        trips = 0
      for (let n = 0; n < s.duration + 60 * 25 && s.result === -2; n++) {
        e.tick()
        station = Math.max(station, s.charge)
        if (s.carrier >= 0) carried++
        if (n % 60 === 0) {
          for (let j = 0; j < s.population; j++)
            if (p.alive[j]) {
              assert.ok(
                e.fits(p.x[j], p.y[j], p.z[j], e.height(j), 0.02),
                'player outside level ' + [seed, map, mode, s.clock, j],
              )
              const k = e.sectorAt(p.x[j], p.z[j])
              assert.ok(k >= 0)
              seen.add(k)
              if (p.climbing[j]) trips++
            }
        }
      }
      assert.notEqual(s.result, -2)
      assert.ok(seen.size > 25, 'motion ' + [map, mode])
      const elapsed = performance.now() - start
      const sum = k => p[k].slice(0, s.population).reduce((a, b) => a + b, 0)
      cases.push({
        seed,
        map,
        mode,
        winner: s.result,
        seconds: +(s.clock / 60).toFixed(2),
        teamScore: [s.scoreA, s.scoreB],
        pops: sum('pops'),
        objectives: sum('deliveries'),
        station,
        carried,
        trips,
        visited: seen.size,
        meanTickMs: +(elapsed / s.clock).toFixed(4),
      })
    }
}
console.log(JSON.stringify({ matches: cases.length, cases }, null, 2))
