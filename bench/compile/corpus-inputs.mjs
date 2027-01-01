// Keep the verification harness and fixtures separate from timed input hashes.
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

export const playtests = new Map(
  JSON.parse(readFileSync(new URL('../playtest/cases.json', import.meta.url), 'utf8')).map(spec => [
    'bench/playtest/games/' + spec.id,
    spec,
  ]),
)

export function corpusInputs() {
  const paths = [
    'bench/compile/corpus.mjs',
    'bench/compile/scenarios.mjs',
    'packages/engine/cli/project.mjs',
    'packages/engine/cli/templates/2d/game.json',
    'packages/engine/cli/templates/3d/game.json',
    'bench/compile/corpus-inputs.mjs',
    'bench/compile/host.mjs',
    'bench/compile/recorded-games.mjs',
    'bench/playtest/cases.json',
    ...Array.from(playtests).flatMap(([path, { unitNames }]) =>
      ['project.json', 'win.json', 'miss.json', ...unitNames].map(file => path + '/' + file),
    ),
    'web/arcade/compile.mjs',
    'tools/lib/demo-work.mjs',
    'tools/lib/gallery-source.mjs',
    'packages/engine/scene.mjs',
    'packages/engine/templates.mjs',
  ]
  for (const module of [
    'runtime',
    'gen/source',
    'motion',
    'play/references',
    'play/recording',
    'rollback/program',
    'rollback/wire',
    'play/index',
    'play/format',
    'play/source',
    'play/frame',
    'play/arena',
    'play/arena-source',
    'paint/gen/glass',
    'paint/glass',
  ]) {
    const path = 'packages/engine/' + module + '.mjs'
    if (existsSync(new URL('../../' + path, import.meta.url))) paths.push(path)
  }
  return Object.fromEntries(
    paths.map(path => {
      const data = readFileSync(new URL('../../' + path, import.meta.url))
      return [path, createHash('sha256').update(data).digest('hex')]
    }),
  )
}
