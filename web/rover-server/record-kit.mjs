// Authorise the physical build that started this lap. A linked garage
// may since have changed its selected rover or fitted a different set of
// tires. All parts must belong to one compatible instance. Never combine
// purchases from two instances, and never consult a profile's public image.
import { kindOf } from '../rover-pack/kinds.mjs'
import { loadout } from '../rover-pack/arena.mjs'
import { tidy, code } from '../rover-pack/upgrades.mjs'
import { open } from '../rover-pack/shop.mjs'
import { withoutModule } from '../rover-pack/modules.mjs'
import { DAILY_GRID, LOANERS } from '../rover-pack/calendar.mjs'

export function recordKit(progress, player, key, raw, event, requiresSave = false) {
  const fail = why => ({ why })
  if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) return fail('time')
  const kind = kindOf(raw)
  if (raw?.kind !== undefined && kind !== raw.kind) return fail('time')
  const kit = loadout(raw)
  const modern = !!event && event.day >= DAILY_GRID
  const loan = !!event && !!LOANERS[event.loaner]
  const head = progress?.head(player)
  if (head && !progress.allowed(player, key)) return fail('who')
  if (!head && requiresSave) return fail('garage')
  const supplied = raw?.build
  if (supplied !== undefined) {
    const clean = tidy(supplied)
    if (
      !supplied ||
      typeof supplied !== 'object' ||
      Array.isArray(supplied) ||
      Object.entries(supplied).some(
        ([id, value]) => !Object.hasOwn(clean, id) || value !== clean[id],
      )
    )
      return fail('time')
    // Time trial and Daily do not use modules. Never include one in the
    // public ghost as if it could have affected the server's calculation.
    kit.build = withoutModule(clean)
  }
  // The daily loaner is built by dayKit on the server. Other modern
  // challenges use a fixed tune on an owned chassis.
  if (head && !loan) {
    if (!modern && !kit.build) return fail('garage')
    const state = progress.current(player)?.state
    if (!state) return fail('garage')
    const expected = modern ? null : code(kit.build)
    const valid = Object.values(state.garage.fleet).some(g => {
      if (g.kind !== kind) return false
      if (modern) return true
      const fitted = open({ ...g, build: kit.build }).build
      return code(fitted) === expected
    })
    if (!valid) return fail('garage')
  }
  // Local installations that have never synced only have the game's
  // physical limits. They remain eligible without losing historic records.
  return { kit }
}
