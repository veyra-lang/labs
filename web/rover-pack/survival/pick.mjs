// node web/rover-pack/survival/pick.mjs
//
// Looks which circuits suit the survival rule and writes list.mjs. Worth a run
// after circuits were added or built again; an older list still works, because
// the rule takes fewer laps when a circuit has become longer.
import { writeFileSync } from 'node:fs'
import { circuit } from '../course/index.mjs'
import { known } from '../course/plans.mjs'
import { WINTER, winter } from '../winter.mjs'
import { lapsFor, raceTime, suits } from './road.mjs'

const lines = []
for (const id of [...Array(50).keys(), WINTER.id]) {
  if (id !== WINTER.id && !known(id)) continue
  const track = id === WINTER.id ? winter() : circuit(id)
  const laps = lapsFor(track, 6)
  const good = suits(track)
  if (good) lines.push(`  ${id}: ${laps},`)
  const time = raceTime(track, laps).toFixed(0)
  console.log(`${id} ${track.name}: ${laps} laps, about ${time} s${good ? '' : ' - left out'}`)
}
writeFileSync(
  new URL('./list.mjs', import.meta.url),
  `// Circuits that suit the survival rule, with their laps for six rovers:
// { id: laps }. Written by pick.mjs from the circuits themselves.
export const CIRCUITS = {
${lines.join('\n')}
}
`,
)
