// Run the same actions from a current URL and a bookmarked URL with an
// ignored two-letter segment. Leave unrelated fragments and queries intact.
export function pathFor(path, mode) {
  const legacy = mode === 'legacy'
  if (path.startsWith('studio/') && path.includes('#'))
    return path.replace(/\/$/, '') + (legacy ? '/zz' : '')
  if (!legacy) return path
  const hash = path.indexOf('#')
  const base = hash === -1 ? path : path.slice(0, hash)
  return base + (base.includes('?') ? '&' : '?') + 'lang=zz' + (hash === -1 ? '' : path.slice(hash))
}
