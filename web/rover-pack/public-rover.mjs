// The public card has no equipment inventory, slot ids, private files,
// damage history or user-supplied labels. Keep old partial cards partial.
import { KINDS } from './kinds.mjs'
import { tidy as buildOf } from './upgrades.mjs'
import { tidy as flagOf } from './flag.mjs'
import { checkPaint, pack as encode, stillWebp, tidy } from './paint/art.mjs'

export function visibleKit(source) {
  const g = source ?? {}
  const out = { skin: Number.isInteger(g.skin) && g.skin >= 0 && g.skin < 8 ? g.skin : 0 }
  if (KINDS.some(k => k.id === g.kind)) out.kind = g.kind
  if (g.build && typeof g.build === 'object' && !Array.isArray(g.build))
    out.build = buildOf(g.build)
  const flag = flagOf(g.flag)
  if (flag) out.flag = flag
  if (Number.isInteger(g.level) && g.level >= 1 && g.level <= 60) out.level = g.level
  return out
}

export const standardCode = code => checkPaint({ code, pics: [] })?.code ?? ''
export function standardStickers(design) {
  const clean = tidy(design)
  return clean ? encode({ items: clean.items.filter(s => s.id[0] !== '#'), bare: clean.bare }) : ''
}

// Media in a public profile is a single explicitly published, flattened
// texture. The full picture tray never crosses the public profile API.
export const MAX_WRAP = 48 * 1024
export const WRAP_SIZES = [1024, 768, 512, 384]
export function checkedWrap(value) {
  const pic = stillWebp(value, MAX_WRAP)
  return pic && WRAP_SIZES.includes(pic.width) && pic.width === pic.height * 2 ? pic.src : null
}
