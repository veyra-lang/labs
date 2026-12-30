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
export { daily, loan, LOANERS, RACES } from '../../rover-pack/calendar.mjs'
`

/** `sim` is the text of game/sim.mjs. */
export async function fingerprint(sim) {
  const { outputFiles } = await build({
    stdin: { contents: DRIVES + sim, resolveDir: path.join(here, 'game'), loader: 'js' },
    bundle: true,
    minify: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    legalComments: 'none',
    logLevel: 'silent',
  })
  return createHash('sha256')
    .update(outputFiles[0].contents)
    .update(fs.readFileSync(path.join(here, '../rover-pack/files/rover.wasm')))
    .digest('hex')
    .slice(0, 16)
}
