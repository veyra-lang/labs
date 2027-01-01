// What does each part of the garage save? Measures it with the simulation of the
// game and writes gains.mjs, where the prices come from.
//
//   node web/rover-pack/measure.mjs [--every=3] [--only=turbine,v8] [--dry] [--old --site=<folder>]
//
// --every=3 takes every third circuit (two minutes), --every=1 all of them.
// --only=... measures only these: lines and engines by their id, homes (what
// tires and engines save where they are at home), feel (the bars of the
// screen) and paces (tires on every road). Named engines also measure
// the base engine price, preserving the old calibration for other items.
// --old measures the simulation and the circuits that the game had before the
// pack: --site is a folder with that game. --dry writes nothing.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { circuit } from './course/index.mjs'
import { feel, gains, homes, paces } from './dyno.mjs'
import { GAINS } from './gains.mjs'
import { rover } from './sim/rover.mjs'

const option = (name, usual) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? usual
const every = Number(option('every', 3))
const only = option('only', '').split(',').filter(Boolean)
const want = id => !only.length || only.includes(id)
const here = path.dirname(fileURLToPath(import.meta.url))
const ids = Array.from({ length: 50 }, (_, id) => id).filter(
  id => id % every === (every > 1 ? 1 : 0),
)

/** What to measure: { run(track, options), tracks }. */
async function subject() {
  if (process.argv.includes('--old')) {
    const site = option('site', process.env.VEYRA_SITE)
    if (!site) throw Error('Say where the game is: --site=<folder>')
    const { lab } = await import('./lab.mjs')
    const old = lab(site)
    return {
      run: (track, options) => old.sim(old.module, track, options),
      tracks: ids.map(old.circuit),
    }
  }
  const binary = new WebAssembly.Module(fs.readFileSync(path.join(here, 'files/rover.wasm')))
  return { run: (track, options) => rover(binary, track, options), tracks: ids.map(circuit) }
}
const { run, tracks } = await subject()
const tell = (k, v) => console.log(k.padEnd(9), [v].flat().join(' '))
/** One part of the numbers: measured now, or as it was. */
const part = (id, measure) => {
  if (!want(id)) return GAINS[id]
  const found = measure()
  Object.entries(found).forEach(([k, v]) => tell(k, v))
  return found
}

const sums = part('feel', () => feel(run))
const speed = part('paces', () => paces(run))
// A new engine needs its base price as well as the three step prices.
const at = want('homes')
  ? part('homes', () => homes(run, tracks))
  : { ...GAINS.homes, ...homes(run, tracks, want) }
const steps = { ...GAINS.steps, ...gains(run, tracks, want, tell) }
if (!process.argv.includes('--dry')) {
  const file = path.join(here, 'gains.mjs')
  const lines = o =>
    Object.entries(o)
      .map(([k, v]) => `    ${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v},\n`)
      .join('')
  fs.writeFileSync(
    file,
    `// Written by measure.mjs. Do not edit: run it again when parts, circuits or the
// simulation change. Thousandths of a second per lap, mean of ${tracks.length} circuits.
export const GAINS = {
  // against the set every rover starts with, on the circuits that suit it best
  homes: {\n${lines(at)}  },
  // each step against the step before, on a rover of that level
  steps: {\n${lines(steps)}  },
  // the simulation against the sums of figures.mjs: a factor, seconds, seconds
  feel: {\n${lines(sums)}  },
  // mean speed on a small circuit of each kind of road, in km/h: see ROADS
  paces: {\n${lines(speed)}  },
}
`,
  )
}
