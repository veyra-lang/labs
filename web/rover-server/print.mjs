// The fingerprint of the simulation: the same on a page and a server if, and only
// if, they drive the same race. It covers the code of everything that moves a
// rover or a bot: circuits, pilots, upgrades, damage, weather, the challenge of
// the day, and rover.wasm.
// Comments, menus and pictures do not change it.
//
// build.mjs puts it into the page, extract.mjs into game/print.mjs. Both need
// esbuild, which a running server does not have, so the server reads the file.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const here = path.dirname(fileURLToPath(import.meta.url))
const DRIVES = `
export { arena, equal, loadout, trial } from '../../rover-pack/arena.mjs'
export * from '../../rover-pack/rules.mjs'
export { rover } from '../../rover-pack/sim/rover.mjs'
export { build } from '../../rover-pack/course/build.mjs'
export { pack, unpack } from '../../rover-pack/wire.mjs'
export { daily, dayKit, loan, LOANERS, RACES } from '../../rover-pack/calendar.mjs'
`

/** The code that is counted, and from which files. `sim` is the text of game/sim.mjs. */
export async function counted(sim) {
  const { outputFiles, metafile } = await build({
    stdin: { contents: DRIVES + sim, resolveDir: path.join(here, 'game'), loader: 'js' },
    bundle: true,
    minify: true,
    metafile: true,
    write: false,
    absWorkingDir: path.join(here, '..'),
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    legalComments: 'none',
    logLevel: 'silent',
  })
  const [{ inputs }] = Object.values(metafile.outputs)
  const files = Object.keys(inputs).filter(f => inputs[f].bytesInOutput)
  return { code: outputFiles[0].contents, files }
}
const WASM = path.join(here, '../rover-pack/files/rover.wasm')
export async function fingerprint(sim, wasm = fs.readFileSync(WASM)) {
  const { code } = await counted(sim)
  return createHash('sha256').update(code).update(wasm).digest('hex').slice(0, 16)
}
