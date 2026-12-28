// JSON turns -0 into 0 and nonfinite numbers into null. Use explicit
// spellings on the wire and only decode numeric parameter defaults.
export function jsonNumber(_key, value) {
  if (typeof value !== 'number') return value
  if (Object.is(value, -0)) return '-0'
  return Number.isFinite(value) ? value : String(value)
}
