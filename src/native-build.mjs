import { compileC } from './native.mjs'
import { linkNative } from './native-link.mjs'
export { linkNative }
export function buildNative(input, path, settings = {}) {
  const sources = Array.isArray(input)
    ? input.map(file => file.name)
    : settings.file
      ? [settings.file]
      : []
  return linkNative(compileC(input, settings), path, { ...settings, sources })
}
