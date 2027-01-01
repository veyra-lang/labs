import { levelOf } from './driver.mjs'
import { money } from './decals.mjs'
import { esc } from './hud.mjs'

const num = n => n.toLocaleString('en-US')
const levelLabel = ({ level, rest, need }) =>
  level >= 60 ? 'Max level' : num(need - rest) + ' XP to level ' + (level + 1)
const progress = lv => (lv.level >= 60 ? 1 : Math.max(0, lv.rest / lv.need))
const seen = new WeakSet()

// Show the full result even when a frame is delayed or animations are off.
// Only the running balance, level and bar animate. The two gains stay visible.
export function receipt(reward) {
  const item = reward?.receipt
  if (!item || !(item.credits || item.gained)) return ''
  const { credits, gained, balance, total, items } = item
  const from = levelOf(total - gained),
    to = levelOf(total)
  const up = to.level > from.level
  return `<button type="button" class="race-pay${up ? ' promoted' : ''}" data-act="wallet" aria-label="Race earnings. ${num(credits)} credits, balance ${num(balance)}. ${num(gained)} XP. ${levelLabel(to)}. ${esc(items.join(', '))} Full breakdown">
   <span class="pay-columns">
     ${credits ? `<span class="pay-cash"><b>${money(credits, 'gain')}</b><small>${num(balance - credits)} <span aria-hidden="true">→</span> <em data-pay-bank>${num(balance)}</em></small></span>` : ''}
     ${gained ? `<span class="pay-xp"><b>+${num(gained)} <span>XP</span></b><small><em data-pay-xp>${num(total)}</em> XP total</small></span>` : ''}
     <span class="pay-expand" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M8 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="3.5"/></svg></span>
   </span>
   ${
     gained
       ? `<span class="pay-meter"><span class="pay-level" data-pay-level>${up ? 'Level up · ' : 'Level '}${to.level}</span>
   <span class="pay-rail"><span class="pay-start" style="--share:${up ? 0 : progress(from)}"></span><span data-pay-bar style="--share:${progress(to)}"></span></span>
   <span data-pay-next>${levelLabel(to)}</span></span>`
       : ''
   }
   ${items.length ? `<span class="pay-gifts"><b>New</b><span>${esc(items.join(' · '))}</span></span>` : ''}
 </button>`
}

export function animateReceipt(host, race) {
  const item = race?.reward?.receipt
  if (!item || seen.has(item) || host.screen() !== 'award' || host.race() !== race) return
  const node = host.ui.querySelector('.race-pay')
  if (!node) return
  seen.add(item)
  if (host.settings().reduced || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { credits, gained, balance, total } = item
  const from = levelOf(total - gained)
  const end = levelOf(total)
  const get = k => node.querySelector('[data-pay-' + k + ']')
  const bank = get('bank'),
    xp = get('xp'),
    level = get('level'),
    bar = get('bar'),
    next = get('next')
  const put = (el, s) => {
    if (el && el.textContent !== s) el.textContent = s
  }
  let last = from.level
  const duration = 760 + Math.min(640, 240 * (end.level - from.level))
  const start = performance.now()
  node.classList.add('counting')
  function frame(now) {
    if (!node.isConnected || host.race() !== race) return
    const t = Math.min(1, Math.max(0, (now - start) / duration))
    const ease = t * (2 - t)
    put(bank, num(balance - credits + Math.round(credits * ease)))
    if (xp) {
      const points = total - gained + Math.round(gained * ease)
      const lv = levelOf(points)
      put(xp, num(points))
      if (lv.level !== last) {
        last = lv.level
        level.animate?.(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.14)', color: '#fff' },
            { transform: 'scale(1)' },
          ],
          { duration: 300 },
        )
        bar.parentNode.animate?.([{ backgroundColor: '#efff69' }, { backgroundColor: '#414852' }], {
          duration: 280,
        })
        bar.previousElementSibling.style.setProperty('--share', 0)
      }
      put(level, (lv.level > from.level ? 'Level up · ' : 'Level ') + lv.level)
      put(next, levelLabel(lv))
      bar.style.setProperty('--share', progress(lv))
    }
    if (t < 1) requestAnimationFrame(frame)
    else node.classList.remove('counting')
  }
  frame(start)
}
