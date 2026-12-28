// Reuse only the generated JS for an identical .vey file in the same
// retained production builder. The bundler still resolves every import,
// rebuilds the project and validates its outputs on every call.
export function moduleLoader(compile, retain = false) {
  const files = new Map()
  const limit = 8 * 1024 * 1024
  let bytes = 0,
    compiled = 0,
    reused = 0
  function remove(name) {
    const value = files.get(name)
    if (!value) return
    bytes -= value.bytes
    files.delete(name)
  }
  return {
    begin() {
      compiled = 0
      reused = 0
    },
    async load(source, name) {
      const previous = files.get(name)
      if (previous?.source === source) {
        files.delete(name)
        files.set(name, previous)
        reused++
        return previous.contents
      }
      const contents = await compile(source, name)
      compiled++
      if (retain) {
        remove(name)
        // Budget string storage as two bytes per UTF-16 code unit. The
        // separate entry cap bounds host object overhead for tiny files.
        const cost = 2 * (source.length + contents.length + name.length)
        if (cost <= limit) {
          while (files.size >= 128 || bytes + cost > limit) remove(files.keys().next().value)
          files.set(name, { source, contents, bytes: cost })
          bytes += cost
        }
      }
      return contents
    },
    finish(inputs) {
      for (const name of files.keys()) if (!Object.hasOwn(inputs, name)) remove(name)
      return { compiled, reused, retainedBytes: bytes }
    },
    clear() {
      files.clear()
      bytes = 0
    },
  }
}
