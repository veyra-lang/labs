// Load the same subpaths as the published studio without installing a copy
// of the monorepo. Installed-package tests deliberately skip this hook.
import { registerHooks } from 'node:module'

const modules = new Map([
  ['@veyra-lang/engine/audio', 'audio.mjs'],
  ['@veyra-lang/engine/scene', 'scene.mjs'],
  ['@veyra-lang/engine/mesh', 'mesh/index.mjs'],
  ['@veyra-lang/engine/play', 'play/index.mjs'],
  ['@veyra-lang/engine/tiles', 'tiles/index.mjs'],
  ['@veyra-lang/engine/rollback', 'rollback/index.mjs'],
  ['@veyra-lang/engine/playtest', 'playtest/index.mjs'],
  ['@veyra-lang/engine/assets', 'assets/index.mjs'],
])
registerHooks({
  resolve(specifier, context, next) {
    const file = modules.get(specifier)
    if (!file) return next(specifier, context)
    return {
      shortCircuit: true,
      url: new URL('../../packages/engine/' + file, import.meta.url).href,
    }
  },
})
