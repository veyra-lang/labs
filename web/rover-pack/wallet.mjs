// Credits and XP have different uses. Record the cash lines where they are
// paid, then show that exact receipt, even when coming back from a replay.
import {
  COINS_PER_CREDIT,
  COIN_LIMIT,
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
  if (!reward?.payout?.length) return ''
  const lines = reward.payout.map(({ name, credits }) => `${esc(name)} <b>+${number(credits)}</b>`)
  return `<button class="earnings" data-act="wallet">
    <strong>+${money(reward.credits)}</strong>
    <span>${lines.join(' · ')}</span><i aria-hidden="true">›</i>
  </button>`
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
  return `<div class="wallet-intro"><h2>Earn credits</h2>${money(credits)}</div>
    ${
      goal
        ? `<section class="next-part">
       <div><b>${esc(goal.name)}</b> ${money(goal.price)}</div>
       <progress max="${goal.price}" value="${Math.min(credits, goal.price)}" aria-label="Saved for ${esc(goal.name)}"></progress>
       <p>${remaining ? number(remaining) + ' more to buy this upgrade' : 'Ready to buy in Garage'}</p>
    </section>`
        : ''
    }
    <ul class="pay-list">
      ${line('race', 'Solo race', `Finish for credits. First place pays ${placePay(1)}, second ${placePay(2)}, third ${placePay(3)}.`, money(placePay(p.solo.rule === 'survival' ? 6 : p.solo.count)) + '+')}
      ${line('bolt', 'Track coins', `In solo races, every ${COINS_PER_CREDIT} coins earn 1 credit. Big coins earn XP once.`, 'up to ' + money(COIN_LIMIT))}
      ${line('clock', 'Time attack', `15 per lap or 55 for a personal best. Better medals pay the difference, up to ${MEDAL_PAY.at(-1)}.`, money(15) + '+')}
      ${line('flag', 'Daily challenge', `${done ? 'First finish claimed.' : 'First finish today earns ' + dayPay + '.'} Improve medals for up to ${DAILY_PAY.at(-1)} more.`, done ? 'Claimed' : money(dayPay) + '+')}
      ${line('online', 'Online', 'Finish for 30. Win for 65.', money(30) + '+')}
      ${level < 60 ? line('star', 'Level ' + (level + 1), number(need - rest) + ' XP to go.', money(LEVEL_PAY)) : ''}
    </ul>`
}

function details(host, race) {
  const { reward, settled } = race
  const lines = reward.payout
    .map(item => `<li><span>${esc(item.name)}</span><b>+${money(item.credits)}</b></li>`)
    .join('')
  const gained =
    settled?.lines
      .map(item => `<li><span>${esc(item.name)}</span><b>+${item.xp} XP</b></li>`)
      .join('') || ''
  return `<div class="wallet-intro"><h2>Race earnings</h2><strong>+${money(reward.credits)}</strong></div>
    <ul class="pay-list breakdown">${lines}<li class="balance-now"><span>Balance</span>${money(host.profile().credits)}</li></ul>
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
    dialog.innerHTML = `<section class="wallet-scroll">${receipt ? details(host, host.race()) : guide(host, pack, item || pack.garage.next())}</section>
      <footer><button type="button" class="${receipt ? 'action' : 'tab'}" autofocus>Done</button>
       ${receipt ? '' : `<button type="button" class="action" data-earn>Solo race ${host.icon('arrow')}</button>`}</footer>`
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
