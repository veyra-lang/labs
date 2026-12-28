// A read-only adapter for the Mac File menu. The native application pulls
// the four compiler outputs from the bundled editor when the user builds.
// Page scripts have no native message handler, path picker or command API.
export function attachMacExport(generate, scope = globalThis) {
  if (scope.location?.protocol !== 'vstudio:' || scope.location.hostname !== 'editor') return
  const files = new Map()
  const names = ['game.c', 'game.h', 'board.c', 'scene.zlib']
  const offer = Object.freeze({
    prepare() {
      files.clear()
      try {
        const out = generate()
        for (const key of names) {
          const bytes = out['desktop/' + key]
          if (!bytes && key === 'scene.zlib') continue
          if (!(bytes instanceof Uint8Array) || !bytes.length)
            throw Error('Missing compiler output for ' + key + '.')
          if (bytes.length > 100 * 1024 * 1024)
            throw Error('This project exceeds the native export limits.')
          files.set(key, bytes)
        }
        return {
          sizes: Object.fromEntries(Array.from(files, ([key, value]) => [key, value.length])),
        }
      } catch (error) {
        files.clear()
        return { problem: String(error?.message || error).slice(0, 600) }
      }
    },
    read(name, offset) {
      const bytes = files.get(name)
      if (!bytes || !Number.isSafeInteger(offset) || offset < 0 || offset >= bytes.length)
        throw Error('Invalid build offset.')
      const end = Math.min(offset + 384 * 1024, bytes.length)
      let s = ''
      for (let i = offset; i < end; i += 8192)
        s += String.fromCharCode(...bytes.subarray(i, Math.min(end, i + 8192)))
      if (end === bytes.length) files.delete(name)
      return btoa(s)
    },
    close() {
      files.clear()
    },
  })
  Object.defineProperty(scope, 'veyraMacExport', { value: offer, enumerable: false })
}
