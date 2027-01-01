import { today, left } from './calendar.mjs'
import { grantEvent } from './driver.mjs'
import { markVisit } from './visits.mjs'
import { clientAccount } from './mini/identity.mjs'

// Commit the visit, receipt, XP and money as one existing local save group.
// Restore exactly what was there if the tab is stale or storage is full.
export function localVisit(book, wallet, day, save) {
  const old = { visits: book.visits, history: book.history, xp: book.xp }
  const credits = wallet.credits
  if (!markVisit(book, wallet, day, grantEvent)) return false
  try {
    if (save()) return true
  } catch {
    /* A later menu can retry a failed save. */
  }
  Object.assign(book, old)
  wallet.credits = credits
  return false
}

export function visitSession(host, pack, marker) {
  const { garage, profile, net } = pack
  const now = () => host.now?.() ?? Date.now()
  let timer
  let lastServerDay
  function confirm(head) {
    if (!Number.isSafeInteger(head?.visitAt)) return
    lastServerDay = today(head.visitAt)
    clearTimeout(timer)
    if (!document.hidden) timer = setTimeout(wake, left(head.visitAt) + 120)
  }
  function local(confirmed = false) {
    if (clientAccount) return // a Mini App career always uses the server's UTC calendar
    if (
      document.hidden ||
      garage.first ||
      garage.switching ||
      !garage.store ||
      pack.sync?.linked ||
      garage.store.stale ||
      profile.visits?.last >= today(now()) ||
      ['race', 'loading', 'pause', 'photo', 'replay'].includes(host.screen())
    )
      return
    // A live profile without a local journal may be linked on another
    // device. Do not award locally until the server confirms the guest.
    if (!confirmed && pack.sync && net.me?.tag && net.state.features.progress) return
    try {
      if (garage.store.getItem(marker) || !garage.store.current()) return
    } catch {
      return
    }
    const me = host.profile()
    if (!localVisit(profile, me, today(now()), () => garage.keep())) return
    const wallet = host.ui.querySelector('.funds.wallet')
    if (wallet) {
      const total = wallet.querySelector('.money')
      if (total) total.outerHTML = pack.money(me.credits)
      wallet.setAttribute('aria-label', me.credits + ' credits. How to earn credits')
    }
    pack.visitChanged?.()
  }
  function wake() {
    clearTimeout(timer)
    if (document.hidden) return
    timer = setTimeout(wake, left(now()) + 100)
    local()
    if (net?.me?.tag && net.state.features.progress) pack.sync?.visit()
  }
  // On compact screens the summary may be right at the fold. Reveal the
  // week only when the owner deliberately opens it, never on sign-in.
  host.ui.addEventListener('click', event => {
    const card = event.target.closest?.('.daily-visit summary')?.parentElement
    if (!card || card.open) return
    requestAnimationFrame(() => {
      const panel = card.closest('.pilot-data')
      if (
        card.open &&
        card.isConnected &&
        panel &&
        card.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom
      )
        card.scrollIntoView({ block: 'start', inline: 'nearest' })
    })
  })
  document.addEventListener('visibilitychange', wake)
  addEventListener('pageshow', wake)
  queueMicrotask(wake)
  return {
    local,
    confirm,
    day: () => (pack.sync?.linked && lastServerDay ? lastServerDay : today(now())),
  }
}
