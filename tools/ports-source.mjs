// Test the source tree before packing the Studio package.
import './lib/studio-source.mjs'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@veyra-lang/engine/runtime')
      return {
        shortCircuit: true,
        url: new URL('../packages/engine/runtime.mjs', import.meta.url).href,
      }
    return next(specifier, context)
  },
})
