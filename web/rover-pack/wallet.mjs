// Credits and XP have different uses. Record the cash lines where they are
// paid, then show that exact receipt, even when coming back from a replay.
import {
  jobOf,
  FINISH_PAY,
  DAILY_PAY,
  MEDAL_PAY,
  LEVEL_PAY,
  placePay,
  levelOf,
  streakNow,
  streakPay,
} from './driver.mjs'
import { today } from './calendar.mjs'
import { esc } from './hud.mjs'
import { money } from './decals.mjs'

const number = n => n.toLocaleString('en-US')
export const balance = credits =>
  `<button class="funds wallet" data-act="wallet" aria-label="${credits} credits. How to earn credits">${money(credits)}<b>?</b></button>`

export function receipt(reward) {
  if (reward?.notice) return `<p class="quiet">${esc(reward.notice)}</p>`
  if (!reward?.payout?.length) return ''
  const job = reward.job
  const hint = reward.unlocks?.length
    ? 'Unlocked · ' + reward.unlocks.join(' · ')
    : job
      ? `${esc(job.name)} · ${number(job.count)} / ${number(job.goal)}`
      : 'How you earned it'
  const main = reward.payout
    .slice(0, 2)
    .map(row => esc(row.name))
    .join(' · ')
  return `<button class="earnings" data-act="wallet" aria-label="Race earnings, ${number(reward.credits)} credits. Full breakdown">
    <strong>${money(reward.credits, 'gain')}</strong>
    <span class="pay-preview">${main}${reward.payout.length > 2 ? ' +' + (reward.payout.length - 2) + ' more' : ''}<small>${hint}</small></span><i aria-hidden="true">›</i>
  </button>`
}
function jobCard(p) {
  const j = jobOf(p)
  return `<section class="next-part active-job">
    <div><b>${esc(j.name)}</b> ${money(j.pay, 'gain')}</div>
    <progress max="${j.goal}" value="${j.count}" aria-label="${esc(j.name)}"></progress>
    <p>${number(j.count)} / ${number(j.goal)} · Next goal starts automatically</p>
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
  return `<div class="wallet-intro"><h2>Earn credits</h2>${money(credits)}</div>${jobCard(p)}
    ${
      goal
        ? `<section class="next-part">
       <div><b>${esc(goal.name)}</b> ${money(goal.price)}</div>
       <progress max="${goal.price}" value="${Math.min(credits, goal.price)}" aria-label="Saved for ${esc(goal.name)}"></progress>
       <p>${remaining ? number(remaining) + ' more for this ' + (goal.rover ? 'rover' : 'upgrade') : 'Ready to buy in Garage'}</p>
    </section>`
        : ''
    }
    <ul class="pay-list">
      ${line('race', 'Solo finish', `First place pays ${placePay(1)} in total, second ${placePay(2)}, third ${placePay(3)}.`, money(FINISH_PAY, 'gain'))}
      ${line('bolt', 'Each gold coin', 'Gold counts once per lap. Finish to keep it. Each red coin gives 80 XP the first time you find it.', money(1, 'gain'))}
      ${line('clock', 'Time attack', `Finish a lap. A personal best pays 55 instead. Medal upgrades pay up to ${MEDAL_PAY.at(-1)} extra.`, money(15, 'gain'))}
      ${line('flag', 'Daily challenge', `${done ? 'First finish claimed.' : 'First finish today.'} Improve medals for up to ${DAILY_PAY.at(-1)} more.`, done ? 'Claimed' : money(dayPay, 'gain'))}
      ${line('online', 'Online finish', 'A win pays 65 in total. No rewards with autopilot.', money(30, 'gain'))}
      ${level < 60 ? line('star', 'Level ' + (level + 1), number(need - rest) + ' XP to go.', money(LEVEL_PAY, 'gain')) : ''}
    </ul>`
}

function details(host, race, p) {
  const { reward, settled } = race
  const lines = reward.payout
    .map(item => `<li><span>${esc(item.name)}</span><b>${money(item.credits, 'gain')}</b></li>`)
    .join('')
  const gained =
    settled?.lines
      .map(item => `<li><span>${esc(item.name)}</span><b>+${item.xp} XP</b></li>`)
      .join('') || ''
  return `<div class="wallet-intro"><h2>Race earnings</h2><strong>${money(reward.credits, 'gain')}</strong></div>
    <ul class="pay-list breakdown">${lines}<li class="balance-now"><span>Balance</span>${money(host.profile().credits)}</li></ul>
    ${jobCard(p)}
    ${gained ? `<h3>Experience</h3><ul class="pay-list breakdown">${gained}</ul>` : ''}`
}

export function wallet(host, pack) {
  pack.acts.wallet = () => pack.wallet()
  pack.wallet = item => {
    const { ui } = host
    if (ui.querySelector('dialog[open]')) return
    const receipt = host.screen() === 'award' && host.race()?.reward?.payout?.length
    const dialog = document.createElement('dialog')
    dialog.className = 'wallet-sheet'
    dialog.setAttribute('aria-label', receipt ? 'Race earnings' : 'Earn credits')
    const locked = !!pack.net?.room || !!pack.garage.first || host.screen() === 'award'
    const lap = host.screen() === 'circuit'
    dialog.innerHTML = `<section class="wallet-scroll">${receipt ? details(host, host.race(), pack.profile) : guide(host, pack, item || pack.garage.next())}</section>
      <footer><button type="button" class="${receipt ? 'action' : 'tab'}" autofocus>Done</button>
       ${receipt || locked ? '' : `<button type="button" class="action" data-earn>${lap ? 'Start lap' : 'Solo race'} ${host.icon('arrow')}</button>`}</footer>`
    dialog.onkeydown = event => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        dialog.close()
      }
    }
    dialog.onclick = event => {
      event.stopPropagation()
      const key = event.target.closest('button')
      if (!key && event.target !== dialog) return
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
