import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

let pilot
async function source() {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../web/rover-pack/course/pilot.mjs', import.meta.url))],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'Driver',
  })
  pilot = '(()=>{' + outputFiles[0].text + ';return Driver.pilots})()'
}

export async function driveFinish(p) {
  if (!pilot) await source()
  // Generate steering inputs in the page. This is the same finish path as
  // a player, with no credit, XP, receipt, time or server-row injection.
  const make = await p.evaluateHandle(pilot)
  const r = await p.evaluate(make => {
    const r = rally.race
    const drive = make(r.track, r.local.actual, { skill: 2 })
    r.countdown = 0
    rally.bot = (_, encode) => encode(drive(0))
    let frames = 0
    while (frames++ < 2200 && !r.local.drive(0.1, () => ({}))) {}
    rally.frame(0.02)
    rally.bot = false
    return {
      mode: r.run?.mode,
      count: r.players.length,
      finished: r.run?.finished,
      earned: r.reward?.credits,
    }
  }, make)
  await make.dispose()
  return r
}
