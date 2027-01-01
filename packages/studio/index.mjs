import { Game, gameSources, gameLimits } from '@veyra-lang/engine/play'
import { gunzipSync } from 'node:zlib'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '@veyra-lang/veyra'
import { readScene, sceneMemory, sceneSources } from '@veyra-lang/engine/scene'
import { gamePage } from './standalone.mjs'

function markup(id) {
  try {
    return gunzipSync(read(new URL('./gen/' + id + '.html.gz', import.meta.url))).toString('utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    throw new Error(
      'Missing Studio template ' +
        id +
        '. In an Engine checkout, run npm run build:studio. For an installed package, reinstall @veyra-lang/studio.',
      { cause: error },
    )
  }
}
export const studioPage = () => markup('studio')
export const startPage = () => markup('start')
export const rollbackPage = () => markup('rollback')
export const gamesPage = () => markup('games')
export function buildGame(input) {
  const choice = typeof input === 'string' ? JSON.parse(input) : input
  if (choice?.format === 'veyra.game.1') {
    const game = new Game(choice)
    try {
      const project = game.project
      game.frame()
      const { bytes } = compile(gameSources(project), {
        maxBytes: gameLimits.bytes,
        fuel: gameLimits.budget,
        optimize: 'speed',
        simd: false,
      })
      return { html: gamePage(markup('flat'), project, bytes), bytes }
    } finally {
      game.dispose()
    }
  }
  const scene = readScene(choice)
  const { bytes } = compile(sceneSources(scene), {
    maxBytes: sceneMemory(scene),
    fuel: 300000,
    optimize: 'speed',
    simd: false,
  })
  const vm = instantiate(bytes)
  vm.call('start')
  if (vm.manifest.growth) throw TypeError('Use fixed capacities for the replayable stage.')
  return { html: gamePage(markup('player'), scene, bytes), bytes }
}
