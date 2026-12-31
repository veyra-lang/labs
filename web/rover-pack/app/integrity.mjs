import { createHash } from 'node:crypto'

export const integrity = data => 'sha256-' + createHash('sha256').update(data).digest('base64')

/** Recompute the policy for the one inline game script. The page builder
 * and a local preview using its own socket must sign the exact same bytes. */
export function scriptPolicy(html) {
  const start = html.indexOf('<script>')
  const end = html.indexOf('</script>', start)
  const old = /'sha256-[^']+'/
  if (start < 0 || end < 0 || !old.test(html.slice(0, start)))
    throw Error('Expected the game script and its content security policy.')
  return html.replace(old, "'" + integrity(html.slice(start + '<script>'.length, end)) + "'")
}
