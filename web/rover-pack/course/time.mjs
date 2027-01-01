// node web/rover-pack/course/time.mjs
//
// Drives a race of six on every circuit and writes par.mjs: the target of a race is the
// time of a middling winner. Run it after a circuit has changed; a test asks for it.
import { readFileSync, writeFileSync } from 'node:fs'
import { rover } from '../sim/rover.mjs'
import { COURSE_COUNT } from './catalog.mjs'
import { circuit, version } from './index.mjs'
import { live } from './live.mjs'
import { known, note } from './plans.mjs'

const GRIP = [
  [1.06, 0.94, 0.82, 0.53, 0.42, 0.48, 0.29, 0.72, 0.89],
  [0.91, 0.86, 0.81, 0.78, 0.87, 0.65, 0.34, 0.68, 0.94],
  [0.87, 0.83, 0.77, 0.51, 0.58, 0.92, 0.78, 0.64, 0.81],
]
const binary = new WebAssembly.Module(readFileSync(new URL('../files/rover.wasm', import.meta.url)))

/** The tires that suit a circuit best. */
export function rubber(track) {
  const cost = GRIP.map(row => track.nodes.reduce((sum, a) => sum + 1 / row[a.surface], 0))
  return cost.indexOf(Math.min(...cost))
}

const lines = []
for (let id = 0; id < COURSE_COUNT; id++) {
  if (!known(id)) continue
  const track = circuit(id)
  const laps = note(id).laps
  const kit = { skin: 0, tires: rubber(track), motor: 0, battery: 0, gear: 0.5, springs: 0.5 }
  const wins = [3, 5].map(seed => {
    const options = { players: Array(6).fill({ ...kit, bias: 0.5 }), laps, skill: 1, seed }
    const race = live(rover(binary, track, options), track, { skill: 1, seed })
    const none = Array(6).fill(null)
    while (!race.cars.some(c => c.finished) && race.tick < 120 * 400) race.step(none)
    return Math.max(...race.cars.map(c => c.finished || 0))
  })
  const par = Math.round((wins[0] + wins[1]) / 2)
  lines.push(`  ${id}: [${version(id)}, ${par}],`)
  console.log(id, track.name, laps, 'laps', par, 's')
}
writeFileSync(
  new URL('./par.mjs', import.meta.url),
  `// Target times of the races, in seconds, with the version of the road they were driven
// on. Written by time.mjs.
export const PAR = {
${lines.join('\n')}
}
`,
)
