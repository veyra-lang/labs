// A pending request does not grant access to online presence or private paint.
export const actionsOf = {
  none: ['request', 'Add friend'],
  outgoing: ['cancel', 'Cancel request'],
  incoming: ['accept', 'Accept request'],
  friends: ['remove', 'Remove friend'],
}
export const changedText = {
  request: 'Friend request sent',
  cancel: 'Request cancelled',
  accept: 'Friend added',
  decline: 'Request declined',
  remove: 'Friend removed',
}

export function countInbox(host, pack) {
  const { me, state } = pack.net ?? {}
  const n = state?.link === 'on' ? (me?.requests || 0) + (me?.challenges || 0) : 0
  for (const el of host.ui.querySelectorAll('[data-inbox]')) {
    el.hidden = n === 0
    el.textContent = n > 99 ? '99+' : String(n)
    el.setAttribute('aria-label', n + ' pending friend requests and challenges')
  }
}
export function social(host, pack) {
  let last = -Infinity
  pack.acts.inbox = () => pack.screens.tables('friends')
  pack.acts.challenges = () => pack.acts['shelf-tab']('calls')
  pack.net.on(e => {
    if (!['link', 'me', 'social'].includes(e.type)) return
    countInbox(host, pack)
    if (e.type !== 'social') return
    const message = {
      request: 'sent a friend request',
      accept: 'accepted your request',
      challenge: 'beat your time',
    }[e.reason]
    if (
      !message ||
      !e.from ||
      document.hidden ||
      !['home', 'garage', 'player', 'tables', 'online', 'workshop'].includes(host.screen()) ||
      host.ui.querySelector('dialog[open]') ||
      performance.now() - last < 4000
    )
      return
    last = performance.now()
    host.notice(e.from + ' ' + message, 2900)
  })
}
