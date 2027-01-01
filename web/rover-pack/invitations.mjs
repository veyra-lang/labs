import { avatar } from './avatar.mjs'
import { roomLink } from './invite.mjs'
import { esc } from './hud.mjs'

const unavailable = {
  busy: 'Leave your current room first.',
  full: 'The last place was taken.',
  closed: 'The room is no longer open.',
  room: 'Return to the room and try again.',
  friend: 'Invites are for mutual friends. Share a link instead.',
  joined: 'This driver has joined.',
  profile: 'Reconnect to your driver profile.',
  slow: 'Wait a little before inviting again.',
  changed: 'The race settings changed.',
  expired: 'This invitation expired.',
  offline: 'Reconnect to invite a friend.',
}
const message = why => unavailable[why] ?? 'Could not reach the race server.'
const allowed = new Set([
  'home',
  'online',
  'player',
  'circuits',
  'circuit',
  'garage',
  'standings',
  'award',
])
export function invites(host, pack) {
  const { ui, icon } = host
  const { net, acts } = pack
  if (!net?.invitation) return
  const pending = new Map(),
    outgoing = new Map()
  const status = () => net.state.link === 'on' && net.state.features.invites
  const nameOf = code => net.room?.code === code && net.room?.status === 'waiting'
  const rows = new Map()
  let dialog = null,
    banner = null,
    refresh,
    expiry,
    active
  let minimized = false,
    nativeSerial = 0
  function valid(code) {
    const room = net.room
    return (
      nameOf(code) &&
      room.private &&
      room.starting === null &&
      room.players[room.me] &&
      room.players.length < room.set?.seats
    )
  }
  function notice(text) {
    if (dialog?.open) dialog.querySelector('[role=status]').textContent = text
    else host.notice(text)
  }
  function updateRows() {
    const room = net.room
    const native = dialog?.querySelector('[data-steam-invite]')
    if (native) native.hidden = !!room?.set?.listed
    for (const [tag, node] of rows) {
      const there = room?.players.some(p => p.tag === tag)
      const sent = outgoing.get(tag)
      let text = there ? 'In room' : sent?.label || 'Invite'
      const button = node.querySelector('button')
      button.disabled = !!there || !status() || !valid(room?.code) || !!sent
      if (button.textContent !== text) button.textContent = text
    }
  }
  async function send(code, row) {
    if (!valid(code) || !status() || outgoing.has(row.tag)) return
    const seen = { code, label: 'Sending…' }
    outgoing.set(row.tag, seen)
    updateRows()
    try {
      const res = await net.invitation({ action: 'send', code, tag: row.tag })
      if (seen !== outgoing.get(row.tag)) return
      if (!res.ok) throw res
      seen.label = res.online === false ? 'Queued' : 'Sent'
      seen.ticket = res.ticket
      seen.until = Date.now() + res.ttl
      notice(
        res.online === false
          ? 'Will appear if they reconnect within 2 minutes.'
          : 'Invitation sent to ' + row.name + '.',
      )
    } catch (e) {
      if (seen === outgoing.get(row.tag)) {
        outgoing.delete(row.tag)
        notice(message(e.why))
      }
    }
    updateRows()
  }
  async function picker() {
    const room = net.room
    if (!room || dialog || ui.querySelector('dialog[open]')) return
    const code = room.code
    if (!status() || !valid(code)) return
    const box = (dialog = document.createElement('dialog'))
    box.className = 'friend-picker'
    box.setAttribute('aria-labelledby', 'pick-title')
    box.innerHTML = `<header><h2 id="pick-title">Invite friends</h2>
      <button type="button" data-close-invite aria-label="Close">Done</button></header>
      <p>${esc(room.circuit?.name || host.list[room.track]?.name || 'Race')} · ${room.players.length} / ${room.set.seats} drivers</p>
      ${pack.steam && !room.set?.listed ? `<button class="steam-entry" type="button" data-steam-invite>${icon('online')}Invite via Steam${icon('arrow')}</button>` : ''}
      <div class="invite-list scroll" aria-busy="true"></div>
      <div role="status" aria-live="polite">Getting friends…</div>
      <footer><button type="button" data-share-link>${icon('save')} Copy link</button><button type="button" data-share-qr>QR code</button></footer>`
    const list = box.querySelector('.invite-list')
    box.onkeydown = e => e.stopPropagation()
    box.onclick = e => {
      e.stopPropagation()
      const button = e.target.closest('button')
      if (!button || button.disabled) return
      if (button.hasAttribute('data-close-invite')) box.close()
      if (
        button.hasAttribute('data-steam-invite') &&
        pack.steam &&
        !net.room?.set?.listed &&
        valid(code)
      ) {
        void pack.steam.invite(button, code).then(ok => {
          if (box !== dialog || !box.open) return
          if (ok) box.close()
          else notice('Steam overlay unavailable.')
        })
        return
      }
      if (button.hasAttribute('data-share-link') || button.hasAttribute('data-share-qr')) {
        box.close()
        if (!nameOf(code)) return
        if (button.hasAttribute('data-share-link') && navigator.clipboard?.writeText)
          void navigator.clipboard.writeText(roomLink(location.href, code)).then(
            () => host.notice('Link copied'),
            () => acts['room-qr'](),
          )
        else acts['room-qr']()
      }
    }
    box.onclose = () => {
      if (box === dialog) {
        dialog = null
        rows.clear()
      }
      box.remove()
      paint()
    }
    ui.append(box)
    box.showModal()
    try {
      const friends = (await net.friends()).filter(f => f.mutual)
      if (box !== dialog || !box.open || !valid(code)) return
      friends.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
      for (const f of friends) {
        const row = document.createElement('div')
        const label = f.online ? (f.circuit != null ? 'Racing' : 'Online') : 'Away'
        row.innerHTML =
          avatar(f) +
          `<div><strong dir="auto">${esc(f.name)}</strong><small class="${f.online ? 'live' : ''}">${label} · #${esc(f.tag)}</small></div>
          <button type="button" data-invite-driver="${esc(f.tag)}" aria-label="Invite ${esc(f.name)}">Invite</button>`
        row.querySelector('button').onclick = () => void send(code, f)
        list.append(row)
        rows.set(f.tag, row)
      }
      updateRows()
      if (!friends.length) {
        list.innerHTML = `<div class="invite-empty">${icon('plus')}<b>No mutual friends yet</b><span>Follow each other to send in-game invitations, or share the room link below.</span></div>`
      }
      notice(friends.length ? 'Invitations last 2 minutes. Places stay open.' : '')
    } catch (e) {
      if (box === dialog && box.open) notice(message(e.why))
    } finally {
      list.removeAttribute('aria-busy')
    }
  }
  async function respond(invite, action) {
    if (active || !pending.has(invite.ticket)) return
    active = invite.ticket
    banner?.querySelectorAll('button').forEach(b => (b.disabled = true))
    try {
      if (invite.native) {
        pending.delete(invite.ticket)
        if (
          action === 'accept' &&
          invite.expires > Date.now() &&
          !net.room &&
          net.me?.tag === invite.to &&
          allowed.has(host.screen()) &&
          !document.hidden &&
          status()
        )
          acts['join-room'](invite.code)
        return
      }
      const response = await net.invitation({ action, ticket: invite.ticket })
      if (!response.ok) throw response
      pending.delete(invite.ticket)
      if (
        action === 'accept' &&
        !net.room &&
        net.me?.tag === invite.to &&
        allowed.has(host.screen())
      )
        acts['join-room'](response.code)
    } catch (e) {
      if (e.why !== 'offline' && e.why !== 'busy') pending.delete(invite.ticket)
      notice(message(e.why))
    } finally {
      active = null
      paint()
    }
  }
  function dismiss() {
    banner?.remove()
    banner = null
    clearTimeout(refresh)
  }
  function paint() {
    if (dialog && !dialog.isConnected) {
      dialog = null
      rows.clear()
    }
    if (dialog && !valid(net.room?.code)) dialog.close()
    else if (dialog) updateRows()
    const now = Date.now()
    for (const [k, t] of pending) if (t.expires <= now) pending.delete(k)
    for (const [k, t] of outgoing) if (t.until <= now) outgoing.delete(k)
    const first = pending.values().next().value
    clearTimeout(expiry)
    if (!first) {
      minimized = false
      return dismiss()
    }
    expiry = setTimeout(paint, Math.max(10, first.expires - now + 5))
    if (
      !allowed.has(host.screen()) ||
      net.room ||
      pack.garage?.first ||
      document.hidden ||
      !status() ||
      net.me?.tag !== first.to ||
      ui.querySelector('dialog[open],.card-veil')
    )
      return dismiss()
    if (
      banner?.isConnected &&
      banner.dataset.ticket === first.ticket &&
      banner.dataset.count === String(pending.size)
    ) {
      for (const b of banner.querySelectorAll('button')) b.disabled = !!active
      return
    }
    dismiss()
    const node = (banner = document.createElement('aside'))
    node.className = 'friend-invite'
    node.dataset.ticket = first.ticket
    node.dataset.count = String(pending.size)
    node.setAttribute('aria-label', 'Race invitation')
    const by = first.native
      ? `<i class="steam-call">${icon('online')}</i>
      <span aria-live="polite"><b>Steam invitation</b><small><span>Room code</span> · <bdi dir="ltr" translate="no">${esc(first.code)}</bdi></small></span>`
      : `${avatar(first.from)}
      <span aria-live="polite"><b>${esc(first.from.name)} invited you</b>
      <small>${esc(host.list[first.track]?.name || 'Custom circuit')} · ${first.laps} ${first.laps === 1 ? 'lap' : 'laps'}${pending.size > 1 ? ' · +' + (pending.size - 1) + ' more' : ''}</small></span>
      `
    node.innerHTML = `<button type="button" data-invite-toggle aria-expanded="${!minimized}">${by}
      ${icon('arrow')}</button><div><button type="button" data-rsvp="decline">Decline</button>
      <button type="button" data-rsvp="accept">Join ${icon('arrow')}</button></div>`
    node.onclick = e => {
      e.stopPropagation()
      const key = e.target.closest('button')
      if (!key || key.disabled) return
      if (key.dataset.rsvp) void respond(first, key.dataset.rsvp)
      else {
        minimized = !minimized
        clearTimeout(refresh)
        key.setAttribute('aria-expanded', String(!minimized))
      }
    }
    node.onkeydown = e => e.stopPropagation()
    ui.append(node)
    if (!minimized)
      refresh = setTimeout(() => {
        if (node !== banner || node.matches(':hover,:focus-within')) return
        minimized = true
        node.firstElementChild.setAttribute('aria-expanded', 'false')
      }, 16000)
  }
  pack.steamInvite = (code, to) => {
    if (!pack.steam || !/^[A-Z2-9]{5}$/.test(code) || net.room?.code === code) return
    for (const [ticket, invite] of pending)
      if (invite.native) {
        if (invite.code === code && invite.expires > Date.now()) return
        pending.delete(ticket)
      }
    const ticket = 'steam-' + ++nativeSerial
    pending.set(ticket, { ticket, native: true, code, to, expires: Date.now() + 120000 })
    minimized = false
    paint()
  }
  acts['room-invite'] = picker
  const observe = new MutationObserver(paint)
  observe.observe(ui, { childList: true })
  document.addEventListener('visibilitychange', paint)
  net.on(e => {
    if (e.type === 'invitation') {
      if (net.me?.tag !== e.to) return
      const fresh = !pending.has(e.ticket)
      pending.set(e.ticket, { ...e, expires: Date.now() + e.ttl })
      if (fresh) {
        minimized = false
        if (!net.room && allowed.has(host.screen()) && !document.hidden) host.jingle('fit')
      }
    } else if (e.type === 'invitation-end') {
      const was = pending.delete(e.ticket)
      if (
        was &&
        active !== e.ticket &&
        e.reason !== 'joined' &&
        banner?.dataset.ticket === e.ticket &&
        unavailable[e.reason]
      )
        notice(message(e.reason))
    } else if (e.type === 'invitation-status') {
      const row = outgoing.get(e.tag)
      if (row?.code === e.code && (!row.ticket || row.ticket === e.ticket)) {
        if (e.reason === 'accepted' || e.reason === 'declined') {
          row.label = e.reason === 'accepted' ? 'Accepted' : 'Declined'
          row.until = Date.now() + 45000
        } else outgoing.delete(e.tag)
      }
    } else if (e.type === 'room') {
      for (const [k, t] of outgoing) if (t.code !== net.room?.code) outgoing.delete(k)
    } else if (e.type === 'me') {
      for (const [k, t] of pending) if (t.to !== net.me?.tag) pending.delete(k)
    } else if (e.type !== 'link') return
    paint()
  })
}
