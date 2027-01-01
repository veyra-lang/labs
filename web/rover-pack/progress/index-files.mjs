// One allowlist for IndexedDB, transfer imports and the server manifest.
export const allowed =
  /^(?:pics|(?:pic|art)-[\w-]{1,80}|ghost-(?:daily|c?\d{1,14}(?:@\d{1,12})?)|(?:world-|run-c)\d{1,14})$/
export const hashName = s => typeof s === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(s)
export function validManifest(files) {
  if (
    !files ||
    typeof files !== 'object' ||
    Array.isArray(files) ||
    Object.getPrototypeOf(files) !== Object.prototype
  )
    return false
  const names = Object.keys(files)
  return (
    names.length <= 440 &&
    names.every(
      k =>
        (allowed.test(k) || k === 'sounds' || k === 'circuits' || k === 'choices') &&
        hashName(files[k]),
    )
  )
}
