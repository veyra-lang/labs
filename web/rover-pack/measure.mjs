// What does each part of the garage save? Measures it with the simulation of the
// game and writes gains.mjs, where the prices come from.
//
//   node web/rover-pack/measure.mjs --site=<folder of the published game> [--every=3] [--dry]
//
// --every=3 takes every third circuit (a minute or two), --every=1 all of them.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { lab } from './lab.mjs'
import { gains, homes, paces } from './dyno.mjs'

const option = (name, usual) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? usual
const site = option('site', process.env.VEYRA_SITE)
if (!site) throw Error('Say where the game is: --site=<folder>')
const every = Number(option('every', 3))
const only = option('only', '')
const { sim, circuit, module, list } = lab(site)
const run = (track, options) => sim(module, track, options)
const tracks = list.filter(c => c.id % every === (every > 1 ? 1 : 0)).map(c => circuit(c.id))
const show = o =>
  Object.entries(o).forEach(([k, v]) => console.log(k.padEnd(9), [v].flat().join(' ')))

const steps = gains(run, tracks, only ? id => only.split(',').includes(id) : undefined)
show(steps)
const at = only ? {} : homes(run, tracks)
show(at)
const speed = only && only !== 'paces' ? {} : paces(run)
show(speed)
if (!only && !process.argv.includes('--dry')) {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'gains.mjs')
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
  // mean speed on a small circuit of each kind of road, in km/h: see ROADS
  paces: {\n${lines(speed)}  },
}
`,
  )
}
