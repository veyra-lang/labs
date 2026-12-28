// Keep the verification harness and fixtures separate from timed input hashes.
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

export function corpusInputs() {
  const paths = [
    'bench/compile/corpus.mjs',
    'bench/compile/corpus-inputs.mjs',
    'bench/compile/host.mjs',
    'bench/compile/recorded-games.mjs',
    'web/arcade/compile.mjs',
    'tools/lib/demo-work.mjs',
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
