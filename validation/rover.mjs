// Recompile the source, then check race state against the supplied release.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fingerprint } from '../labs/web/rover-server/print.mjs'
import { PRINT } from '../labs/web/rover-server/game/print.mjs'
import { compile } from '../labs/src/index.mjs'
import { game } from '../labs/tests/rover-online-kit.mjs'
import { rover, hashOf } from '../labs/web/rover-pack/sim/rover.mjs'

const path = 'labs/web/rover-pack/'
const list = ['base', 'road', 'touch', 'wheels', 'drive', 'loose', 'pilot', 'step']
const inputs = list.map(unit => ({
  name: unit + '.vey',
  source: readFileSync(path + 'sim/' + unit + '.vey', 'utf8'),
}))
const original = process.argv[2]
  ? readFileSync(process.argv[2])
  : readFileSync(path + 'files/rover.wasm')
const normal = compile(inputs).bytes
const idOf = bytes => createHash('sha256').update(bytes).digest('hex')
assert.equal(idOf(original), '7fe1b03b85b8407d34f7cbc4347e97675323dc190025ae30853413cf374f7260')
assert.equal(PRINT, '6352b3c7586aa724')
const sim = readFileSync('labs/web/rover-server/game/sim.mjs','utf8')
assert.equal(await fingerprint(sim,original), PRINT)
const candidate = await fingerprint(sim,normal)
assert.notEqual(candidate, PRINT)
console.log('Rover 2.8.0',PRINT,'candidate',candidate,idOf(normal))
if (process.argv[3]) assert.equal(idOf(readFileSync(process.argv[3])),idOf(normal))
const safe = compile(inputs, { checked: true }).bytes
const scalar = compile(inputs, { simd: false }).bytes
const mods = [original, normal, safe, scalar].map(b => new WebAssembly.Module(b))
console.log(
  'bytes',
  [original, normal, safe, scalar].map(b => b.length),
)
for (const [id, n] of [
  [12, 6],
  [39, 6],
  [7, 1],
  [3, 31],
  [1, 201],
]) {
  const track = game.track({ track: id })
  const config = { players: Array.from({ length: n }, () => ({})), seed: 32767, skill: 1, laps: 1 }
  const races = mods.map(m => rover(m, track, config))
  let checkpoints = 0,
    replay
  const times = races.map(() => 0)
  for (let round = 1; round <= 30; round++) {
    for (let j = 0; j < races.length; j++) {
      const i = (j + round) % races.length
      const start = performance.now()
      for (let t = 0; t < 120; t++) races[i].step()
      times[i] += performance.now() - start
    }
    const snap = races[0].save()
    for (let i = 1; i < races.length; i++)
      assert.ok(
        Buffer.from(snap).equals(races[i].save()),
        'mismatch on track ' + id + ' tick ' + round * 120 + ' variant ' + i,
      )
    if (round === 10) replay = snap
    checkpoints++
  }
  const final = races[0].save()
  for (const r of races.slice(1)) {
    r.load(replay)
    for (let t = 1200; t < 3600; t++) r.step()
    assert.ok(Buffer.from(r.save()).equals(final), 'restored replay mismatch')
  }
  console.log(
    JSON.stringify({ id, n, checkpoints, final: hashOf(final), times: times.map(Math.round) }),
  )
}
