import { createCompiler } from '../compiler/browser.mjs'
import binary from './gen/compiler.mjs'

// This module only loads the Veyra compiler. Keep its arenas out of pure
// runtime bundles and reuse them across synchronous builds in one realm.
let shared
export function compilerInstance() {
  if (!shared) {
    const bytes =
      typeof Uint8Array.fromBase64 === 'function'
        ? Uint8Array.fromBase64(binary)
        : Uint8Array.from(atob(binary), char => char.charCodeAt(0))
    shared = createCompiler(bytes)
  }
  return shared
}
