// Credits and XP have different uses. Record the cash lines where they are
// paid, then show that exact receipt, even when coming back from a replay.
import {
  jobOf,
  grantEvent,
  DAILY_PAY,
  MEDAL_PAY,
  LEVEL_PAY,
  levelOf,
  streakNow,
  streakPay,
} from './driver.mjs'
import { today, DAY } from './calendar.mjs'
import { esc } from './hud.mjs'
import { money } from './decals.mjs'
import { CLAIMS, claimId } from './map-claims.mjs'

import { VISIT_CREDITS, VISIT_XP } from './visits.mjs'
const number = n => n.toLocaleString('en-US')
export const balance = credits =>
  `<button class="funds wallet" data-act="wallet" aria-label="${credits} credits. How to earn credits">${money(credits)}<b>?</b></button>`

import { receipt as payLine, animateReceipt } from './tally.mjs'
export { receipt } from './tally.mjs'
function jobCard(p) {
  const j = jobOf(p)
  const partial = j.metres
    ? `<div class="job-meter"><progress max="${j.metres}" value="${j.distance}" aria-label="Distance"></progress><span>${number(j.distance)} / ${number(j.metres)} m</span></div>`
    : ''
  return `<section class="next-part active-job">
    <div><b>${esc(j.name)}</b> ${money(j.pay, 'gain')}</div>
    <div class="job-meter"><progress max="${j.goal}" value="${j.count}" aria-label="${esc(j.name)}"></progress>
      <span>${number(j.count)} / ${number(j.goal)}</span></div>${partial}
  </section>`
}

function guide(host, pack, goal) {
  const credits = host.profile().credits
  const p = pack.profile
  const at = today(host.now())
  const done = p.days.last === at
  const dayPay = streakPay(streakNow(p, at) + 1)
  const { level, rest, need } = levelOf(p.xp)
  const remaining = goal && Math.max(0, goal.price - credits)
  const line = (icon, title, sub, amount) =>
    `<li>${host.icon(icon)}<div><b>${title}</b><p>${sub}</p></div><strong>${amount}</strong></li>`
  return `<div class="wallet-intro"><h2>Earn credits</h2>${money(credits)}</div>${historyList(host, p)}${jobCard(p)}
    ${
      goal
        ? `<section class="next-part">
       <div><b>${esc(goal.name)}</b> ${money(goal.price)}</div>
       <progress max="${goal.price}" value="${Math.min(credits, goal.price)}" aria-label="Saved for ${esc(goal.name)}"></progress>
       <p>${remaining ? number(remaining) + ' to go' : 'Ready to buy'}</p>
    </section>`
        : ''
    }
    <ul class="pay-list">
      ${line('race', 'Solo race', 'Distance, grid size, difficulty and place. Survival keeps distance pay and coins on elimination.', 'See Setup')}
      ${line('bolt', 'Gold coin', 'One credit each. Red coins give 80 XP the first time.', money(1, 'gain'))}
      ${line('clock', 'Time attack', 'Timed laps and medal upgrades.', money(MEDAL_PAY.at(-1), 'gain') + ' max medal')}
      ${line('flag', 'Daily challenge', `${done ? '' : 'First finish · '}Medals up to +${DAILY_PAY.at(-1)}.`, done ? 'Claimed' : money(dayPay, 'gain'))}
      ${line('flag', 'Daily visit', 'From day 2 · UTC · +' + VISIT_XP + ' XP', money(VISIT_CREDITS, 'gain'))}
      ${line('online', 'Ranked race', 'Bonus for a ranked finish. No payout on autopilot.', 'Bonus')}
      ${level < 60 ? line('star', 'Level ' + (level + 1), number(need - rest) + ' XP to go.', money(LEVEL_PAY, 'gain')) : ''}
    </ul>`
}

const modes = {
  trial: 'Time attack',
  daily: 'Daily challenge',
  bots: 'Solo race',
  quick: 'Quick play',
  online: 'Online',
  championship: 'Championship',
  visit: 'Daily visit',
  map: 'Community Maps',
}
const visitDate = r =>
  esc(
    new Intl.DateTimeFormat(globalThis.document?.documentElement?.lang || 'en', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(r.visitDay * DAY),
  )
function title(host, r) {
  if (r.mode === 'visit' && r.visitDay) return 'Daily visit · ' + visitDate(r)
  const track =
    r.mode === 'map' ? '#' + r.track : r.mode === 'visit' ? '' : host.list[r.track]?.name
  return esc([track, modes[r.mode]].filter(Boolean).join(' · '))
}
function historyList(host, p) {
  if (!p.history?.length) return ''
  return `<details class="pay-history"><summary>Latest earnings <span>${money(p.history[0].credits, 'gain')} · +${number(p.history[0].gained)} XP</span></summary>
 ${p.history
   .map(
     (
       r,
       i,
     ) => `<button type="button" data-past="${i}"><span>${title(host, r)}<small>${r.time ? host.time(r.time / 1000) + ' · ' : ''}Balance ${number(r.balance)}</small></span>
 <span>${r.credits ? money(r.credits, 'gain') : ''}<small>+${number(r.gained)} XP</small></span></button>`,
   )
   .join('')}</details>`
}
function details(host, r) {
  const rows = new Map()
  for (const line of [...r.payout, ...r.lines]) {
    const pair = rows.get(line.name) || { credits: 0, xp: 0 }
    pair.credits += line.credits || 0
    pair.xp += line.xp || 0
    rows.set(line.name, pair)
  }
  const lines = [...rows]
    .map(
      ([label, pair]) =>
        `<li><span>${esc(label)}</span><b>${pair.credits ? money(pair.credits, 'gain') : ''}</b><b>${pair.xp ? '+' + number(pair.xp) + ' XP' : ''}</b></li>`,
    )
    .join('')
  const lv = levelOf(r.total)
  return `<div class="wallet-intro"><h2>${r.mode === 'visit' ? 'Daily visit' : 'Race earnings'}</h2>${r.credits ? money(r.credits, 'gain') : ''}</div>
 <p class="pay-title">${r.mode === 'visit' && r.visitDay ? visitDate(r) + ' · UTC' : title(host, r)} ${r.time ? '· ' + host.time(r.time / 1000) : ''}</p>
 <ul class="pay-list breakdown">${lines}
 <li class="pay-sum"><span>Total</span><b>${r.credits ? money(r.credits, 'gain') : ''}</b><b>+${number(r.gained)} XP</b></li></ul>
 <div class="balance-now" data-bank-balance><span>Balance</span><b>${number(r.balance - r.credits)} → ${money(r.balance)}</b></div>
 <div class="balance-now"><span>Level ${lv.level}</span><b>${number(r.total - r.gained)} → ${number(r.total)} XP</b></div>
 ${lv.level < 60 ? `<p class="pay-title">${number(lv.need - lv.rest)} XP to level ${lv.level + 1}</p>` : ''}
 ${r.items.length ? `<h3>Unlocked</h3><p class="pay-title">${esc(r.items.join(' · '))}</p>` : ''}`
}

export function wallet(host, pack) {
  pack.onMapFinish = ({ mapReward, mapFinish }, race) => {
    if (!mapReward) return
    const id =
      mapReward.local && claimId(mapFinish?.proof) ? mapFinish.track + ':' + mapFinish.proof : null
    // Save the proof with the balance and XP. A reload between that
    // commit and removing the queued lap cannot apply it a second time.
    if (id && pack.profile.mapClaims?.includes(id)) return
    const me = host.profile()
    const row = mapReward.local
      ? grantEvent(pack.profile, me.credits, mapReward.award)
      : mapReward.row
    if (!row) return
    if (mapReward.local) {
      if (id) pack.profile.mapClaims = [id, ...(pack.profile.mapClaims ?? [])].slice(0, CLAIMS)
      host.credit(row.balance - me.credits)
      pack.save()
    }
    if (!race || race !== host.race()) return
    race.reward = { ...race.reward, credits: row.credits, payout: row.payout, receipt: row }
    if (host.screen() !== 'award') return
    const node = host.ui.querySelector('[data-map-pay]')
    if (node) {
      node.innerHTML = payLine(race.reward)
      animateReceipt(host, race)
    }
  }
  pack.acts.wallet = () => pack.wallet()
  pack.wallet = item => {
    const { ui } = host
    if (ui.querySelector('dialog[open]')) return
    const receipt = host.screen() === 'award' && host.race()?.reward?.receipt
    const dialog = document.createElement('dialog')
    dialog.className = 'wallet-sheet'
    dialog.setAttribute('aria-label', receipt ? 'Race earnings' : 'Earn credits')
    const locked = !!pack.net?.room || !!pack.garage.first || host.screen() === 'award'
    const lap = host.screen() === 'circuit'
    dialog.innerHTML = `<section class="wallet-scroll">${receipt ? details(host, receipt) : guide(host, pack, item || pack.garage.next())}</section>
      <footer><button type="button" class="${receipt ? 'action' : 'tab'}" autofocus>Done</button>
       ${receipt || locked ? '' : `<button type="button" class="action" data-earn>${lap ? 'Start lap' : 'Solo race'} ${host.icon('arrow')}</button>`}</footer>`
    const contents = dialog.querySelector('.wallet-scroll')
    let previous = null
    const back = () => {
      if (!previous) return false
      contents.replaceChildren(...previous.nodes)
      contents.scrollTop = previous.y
      previous.button.focus({ preventScroll: true })
      previous = null
      return true
    }
    dialog.onkeydown = event => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        if (!back()) dialog.close()
      }
    }
    dialog.onclick = event => {
      event.stopPropagation()
      const key = event.target.closest('button')
      if (!key && event.target !== dialog) return
      if (key?.hasAttribute('data-past')) {
        const row = pack.profile.history?.[Number(key.dataset.past)]
        if (!row) return
        previous = { y: contents.scrollTop, button: key, nodes: [...contents.childNodes] }
        contents.innerHTML = `<button type="button" class="pay-back" data-pay-back>← Wallet</button>${details(host, row)}`
        contents.scrollTop = 0
        contents.querySelector('[data-pay-back]').focus({ preventScroll: true })
        return
      }
      if (key?.hasAttribute('data-pay-back')) return back()
      dialog.close()
      if (key?.hasAttribute('data-earn')) {
        if (lap) return pack.acts.start()
        pack.garage.rest()
        const start = ui.querySelector('[data-act="solo-go"],[data-act="race-now"]')
        if (start) start.click()
        else pack.acts['race-now']()
      }
    }
    dialog.onclose = () => dialog.remove()
    ui.append(dialog)
    dialog.showModal()
  }
}
