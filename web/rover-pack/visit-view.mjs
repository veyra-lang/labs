import { DAY, week, today } from './calendar.mjs'
import { VISIT_CREDITS, VISIT_XP, visitGifts, visitState } from './visits.mjs'
import { esc } from './hud.mjs'
import { money } from './decals.mjs'

export function visitView(host, pack) {
  const current = visitState(pack.profile.visits)
  const day = pack.visits?.day?.() ?? today(host.now?.() ?? Date.now())
  const booked = current.last >= day
  const stamp = booked ? current.last : day
  const count = current.streak
  const lang = globalThis.document?.documentElement?.lang || 'en'
  const short = new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' })
  const anchor = week(stamp) * 7 - 3
  const marks = Array.from({ length: 7 }, (_, i) => {
    const date = anchor + i
    const active = week(current.last) === week(stamp) && current.mask & (1 << i)
    const skip = date === current.skipped
    return `<li class="${active ? 'logged' : skip ? 'skipped' : ''}" ${date === stamp ? 'aria-current="date"' : ''}>
      <span>${esc(short.format(date * DAY))}</span><b>${active ? '✓' : skip ? '↷' : '·'}</b></li>`
  }).join('')
  const gifts = visitGifts
    .map(g => {
      const colors = g.colors || [g.color, g.color]
      return `<li class="${current.best >= g.visit ? 'won' : ''}"><i style="--start:${colors[0]};--end:${colors.at(-1)}"></i>
      <b>${g.visit}</b><span>${esc(g.label)}</span>${host.icon(current.best >= g.visit ? 'check' : 'lock')}</li>`
    })
    .join('')
  const subtotal = count === 1 ? '1 day' : count + ' days'
  const pending = pack.sync?.linked && !booked
  return `<details class="daily-visit">
    <summary>${host.icon('flag')}<span>Daily visit</span><b>${!count && pending ? 'Sync pending' : subtotal}</b>${host.icon('arrow')}</summary>
    <section>
      ${pending && count ? '<p>Sync pending</p>' : ''}<p>Open the game each day (UTC). No race needed.</p>
      <ol class="visit-week">${marks}</ol>
      <p>One missed day is covered each week, starting Monday.</p>
      <div class="visit-pay"><span>From day 2</span>${money(VISIT_CREDITS, 'gain')}<b>+${VISIT_XP} XP</b></div>
      <ol class="visit-gifts">${gifts}</ol>
      <small>Garage · Style</small>
    </section>
  </details>`
}
