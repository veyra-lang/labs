// One chat per hosted room. Keep its text out of localStorage, HTML and logs.
import { picker, stickerArt, stickerIcon } from './room-stickers.mjs'
import { avatar } from './avatar.mjs'

export const chatLabel =
  '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H10l-6 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M6 9h12M6 13h8"/></svg><span>Chat</span><small aria-hidden="true"></small>'

/** The server numbers lines monotonically and retains the last 32. A
 * returning seat keeps its unread lines even when the history is replayed. */
export function roomInbox() {
  const rows = [],
    unread = new Set()
  let scope = '',
    last = 0,
    muted = false,
    reconnecting = false
  const key = room =>
    room?.private && room.players[room.me]?.id != null
      ? room.code + '/' + room.players[room.me].id
      : ''
  const mine = (row, room) => {
    const me = room?.players[room.me]
    return !!me && (row.seat === me.id || (!!me.tag && row.tag === me.tag))
  }
  return {
    rows,
    mine,
    get scope() {
      return scope
    },
    get muted() {
      return muted
    },
    get count() {
      return muted ? 0 : unread.size
    },
    toggle() {
      muted = !muted
    },
    read() {
      unread.clear()
    },
    disconnected() {
      if (scope) reconnecting = true
    },
    bind(room) {
      const id = key(room)
      if (id === scope) return false
      scope = id
      rows.length = last = 0
      unread.clear()
      muted = false
      reconnecting = false
      return true
    },
    receive(room, event) {
      const fresh = []
      if (!scope || key(room) !== scope || room.code !== event.code) return fresh
      const history = Array.isArray(event.history)
      const initial = history && !last && !reconnecting
      reconnecting = false
      for (const row of history ? event.history : [event.line]) {
        if (!Number.isSafeInteger(row?.id) || row.id <= last) continue
        last = row.id
        const own = mine(row, room)
        const alert = !muted && !initial && !own
        if (alert) unread.add(row.id)
        rows.push(row)
        if (rows.length > 32) unread.delete(rows.shift().id)
        fresh.push({ row, own, alert })
      }
      return fresh
    },
  }
}

const garageScreens = new Set(['garage', 'rover', 'upgrades', 'style', 'repair', 'modules'])
export function roomChat(host, pack) {
  const { ui } = host
  const state = () => pack.net?.room
  const inbox = roomInbox()
  let draft = '',
    panel = null,
    pending = [],
    queued = null,
    toast = null,
    expiry,
    reading = 0
  const garage = () => pack.inGarage?.() && garageScreens.has(host.screen())
  const allowed = room =>
    room?.private &&
    room.players[room.me] &&
    room.status === 'waiting' &&
    room.starting === null &&
    pack.net.state.features.chat &&
    (host.screen() === 'lobby' || garage())
  const blocked = () =>
    document.hidden ||
    document.querySelector(
      'dialog[open]:not(.room-chat),[aria-modal=true]:not(.room-chat),.card-box',
    )
  const atEnd = list => list.scrollHeight - list.scrollTop - list.clientHeight < 6

  function badge() {
    const n = inbox.count
    const key = ui.querySelector('[data-act=room-chat]')
    if (key) {
      const mark = key.querySelector('small')
      const next = n ? String(n) : ''
      if (mark.textContent !== next) mark.textContent = next
      key.classList.toggle('chat-hot', !!n)
      const title = n
        ? 'Room chat, ' + n + ' unread'
        : inbox.muted
          ? 'Room chat, muted'
          : 'Room chat'
      if (key.getAttribute('aria-label') !== title) key.setAttribute('aria-label', title)
    }
    if (panel?.open) {
      const latest = panel.querySelector('[data-new-lines]')
      latest.hidden = !n
      panel.querySelector('h2').hidden = !!n
      if (n) latest.textContent = n + ' new ↓'
    }
  }
  function read() {
    if (!panel?.open || !panel.isConnected || blocked()) return
    const list = panel.querySelector('ol')
    if (list.hidden || !list.clientHeight || !atEnd(list)) return
    inbox.read()
    queued = null
    badge()
  }
  function checkRead() {
    if (reading || !panel?.open || document.hidden || !inbox.count) return
    reading = requestAnimationFrame(() => {
      reading = 0
      read()
    })
  }
  const dismiss = () => {
    clearTimeout(expiry)
    toast?.remove()
    toast = null
  }
  function position() {
    if (!toast) return
    const target = ui.querySelector(garage() ? '.top' : '.pit-footer')
    if (!target) return
    const box = target.getBoundingClientRect()
    // Stay to the right of room settings and the garage's two-column
    // navigation on a landscape phone. Leave the race buttons untouched.
    let edge = 0
    if (innerWidth > innerHeight)
      for (const item of ui.querySelectorAll(garage() ? '.nav-stack button' : '.room-setup')) {
        edge = Math.max(edge, item.getBoundingClientRect().right)
      }
    const free = innerWidth - edge
    if (edge && free > 156) toast.style.setProperty('--free', Math.round(edge + 10) + 'px')
    else toast.style.removeProperty('--free')
    toast.toggleAttribute('data-narrow', !!edge && free < 310)
    if (garage()) {
      const caption = ui.querySelector('.active-fleet')?.getBoundingClientRect()
      const lower = caption && innerWidth < 680 && innerHeight > innerWidth ? caption.bottom : 0
      toast.style.top = Math.max(lower, box.bottom) + 8 + 'px'
    } else toast.style.bottom = Math.max(10, innerHeight - box.top + 8) + 'px'
  }
  function notify(row) {
    dismiss()
    const node = (toast = document.createElement('button'))
    node.type = 'button'
    node.className = 'chat-preview'
    node.toggleAttribute('data-still', !!host.settings?.().reduced)
    node.setAttribute('aria-live', 'polite')
    node.setAttribute('aria-haspopup', 'dialog')
    const art = stickerArt(row.sticker)
    node.innerHTML =
      avatar(row) +
      '<span><strong dir="auto"></strong><span dir="auto"></span></span>' +
      art +
      host.icon('arrow')
    node.querySelector('strong').textContent = row.name
    node.querySelector('span span').textContent = row.text
    node.onclick = e => {
      e.stopPropagation()
      pack.acts['room-chat']()
    }
    ui.append(node)
    position()
    expiry = setTimeout(dismiss, 4800)
  }

  function paint() {
    if (panel?.open && !panel.isConnected) panel.close()
    if (!inbox.scope) return
    const available = allowed(state())
    const dock = ui.querySelector('.chat-dock')
    if (available && garage() && !dock) {
      const top = ui.querySelector('.top')
      top?.insertAdjacentHTML(
        'beforeend',
        `<button data-act="room-chat" class="tab chat-key chat-dock" aria-haspopup="dialog">${chatLabel}</button>`,
      )
    } else if (!available || !garage()) dock?.remove()
    badge()
    if (!available || blocked() || panel?.open || !inbox.count) {
      dismiss()
      checkRead()
      return
    }
    if (queued) {
      notify(queued)
      queued = null
    }
  }
  // Menus are replaced on screen transitions. Observe only their roots, never
  // the per-frame HUD, chat lines or rover previews.
  const changes = new MutationObserver(paint)
  changes.observe(ui, { childList: true })
  document.addEventListener('visibilitychange', paint)
  addEventListener('resize', position)

  function sync(room) {
    const reconnecting = room?.status === 'reconnecting' || (!room && pack.net.state.link !== 'on')
    if (reconnecting) inbox.disconnected()
    else if (inbox.bind(room)) {
      panel?.close()
      dismiss()
      queued = null
      draft = ''
      pending = []
      ui.querySelector('.chat-dock')?.remove()
    }
    if (room?.starting !== null || room?.status !== 'waiting') panel?.close()
    paint()
  }
  pack.net.on(event => {
    if (event.type !== 'room' && event.type !== 'chat' && event.type !== 'chat-limit') return
    const room = state()
    if (event.type === 'room') return sync(room)
    if (!room?.private || event.code !== room.code) return
    sync(room)
    if (event.type === 'chat-limit') {
      const unsent = pending.shift()
      const input = panel?.querySelector('input')
      if (unsent && input && !input.value) input.value = unsent
      if (unsent && !input && !draft) draft = unsent
      if (panel)
        panel.querySelector('[role=status]').textContent =
          'Sending too fast. Try again in a moment.'
      return
    }
    for (const { row, own, alert } of inbox.receive(room, event)) {
      if (own && !event.history) pending.shift()
      if (panel?.open) append(row)
      else if (alert) queued = row
    }
    paint()
  })
  function append(row) {
    const list = panel.querySelector('ol')
    const following = atEnd(list)
    const mine = inbox.mine(row, state())
    panel.querySelector('.chat-empty')?.remove()
    const item = document.createElement('li')
    item.classList.toggle('own', mine)
    item.innerHTML = avatar(row) + '<div><b></b><p></p></div>'
    item.querySelector('b').textContent = mine ? 'You' : row.name
    const art = stickerArt(row.sticker)
    if (art) item.querySelector('p').innerHTML = art
    else item.querySelector('p').textContent = row.text
    list.append(item)
    if (list.children.length > 32) list.firstChild.remove()
    if (!list.hidden && following) list.scrollTop = list.scrollHeight
  }
  pack.acts['room-chat'] = () => {
    const room = state()
    if (!allowed(room) || blocked() || panel?.open) return
    sync(room)
    dismiss()
    const scope = inbox.scope
    const dialog = (panel = document.createElement('dialog'))
    dialog.className = 'room-chat'
    dialog.setAttribute('aria-label', 'Room chat')
    dialog.innerHTML = `<header><h2>Room chat</h2><button data-new-lines type="button" hidden></button><button data-mute type="button"></button><button type="button" data-close-chat aria-label="Close chat">${host.icon('back')} Done</button></header>
      <ol class="scroll" aria-label="Room messages" aria-live="polite"><li class="chat-empty">Only drivers in this room can read the last 32 messages.</li></ol>
      <section class="emote-grid scroll" aria-label="Rover stickers" hidden></section>
      <div class="chat-shortcuts">${['Ready!', 'One more?', 'Good race!', 'One minute'].map(t => `<button type="button" data-fast>${t}</button>`).join('')}</div>
      <p role="status"></p>
      <form class="friends-row"><button type="button" aria-label="Rover stickers" aria-expanded="false" data-drawer>${stickerIcon}</button><input type="text" enterkeyhint="send" maxlength="160" aria-label="Message" placeholder="Message the room" autocomplete="off"><button type="submit" aria-label="Send message">Send ${host.icon('arrow')}</button></form>`
    const $ = s => dialog.querySelector(s)
    const input = $('input')
    input.value = draft
    const label = () => {
      $('[data-mute]').textContent = inbox.muted ? 'Unmute' : 'Mute'
      $('[data-mute]').setAttribute('aria-pressed', String(inbox.muted))
      $('ol').setAttribute('aria-live', inbox.muted ? 'off' : 'polite')
    }
    label()
    const list = $('ol'),
      grid = $('.emote-grid'),
      shortcuts = $('.chat-shortcuts'),
      drawer = $('[data-drawer]')
    function openSheet(open) {
      if (open) {
        input.blur()
        if (!grid.childElementCount) grid.innerHTML = picker()
      }
      grid.hidden = !open
      shortcuts.hidden = open
      list.hidden = open
      drawer.setAttribute('aria-expanded', String(open))
      drawer.setAttribute('aria-label', open ? 'Back to messages' : 'Rover stickers')
      if (!open) {
        list.scrollTop = list.scrollHeight
        checkRead()
      }
    }
    input.onfocus = () => {
      if (!grid.hidden) openSheet(false)
    }
    const submit = (text, sticker) => {
      const line = text
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]/gu, ' ')
        .trim()
      if (!line && !sticker) return
      if (!pack.net.chat(line, sticker)) {
        $('[role=status]').textContent = 'Not sent. Reconnect and try again.'
        return
      }
      $('[role=status]').textContent = ''
      const typed = !sticker && text === input.value
      pending.push(typed ? text : '')
      if (pending.length > 32) pending.shift()
      if (typed) input.value = ''
      if (!grid.hidden) openSheet(false)
    }
    $('form').onsubmit = e => {
      e.preventDefault()
      submit(input.value)
    }
    dialog.onclick = e => {
      e.stopPropagation()
      const key = e.target.closest('button')
      if (e.target === dialog || key?.hasAttribute('data-close-chat')) dialog.close()
      else if (key?.hasAttribute('data-mute')) {
        inbox.toggle()
        if (inbox.muted) queued = null
        label()
        badge()
        checkRead()
      } else if (key?.hasAttribute('data-new-lines')) openSheet(false)
      else if (key?.hasAttribute('data-drawer')) openSheet(grid.hidden)
      else if (key?.hasAttribute('data-emote')) submit('', key.dataset.emote)
      else if (key?.hasAttribute('data-fast')) submit(key.textContent)
    }
    dialog.onkeydown = e => e.stopPropagation()
    dialog.oncancel = e => {
      if (!grid.hidden) {
        e.preventDefault()
        openSheet(false)
      }
    }
    const viewport = window.visualViewport
    const fit = () => {
      const v = viewport
      if (!v || v.scale > 1.01) return
      const auto = atEnd(list)
      dialog.toggleAttribute('data-short', v.height < 260)
      dialog.toggleAttribute('data-mini', v.height < 170)
      dialog.style.setProperty('--ime-height', Math.round(v.height) + 'px')
      dialog.style.setProperty('--ime-top', Math.max(0, Math.round(v.offsetTop)) + 'px')
      if (auto && dialog.open) list.scrollTop = list.scrollHeight
      if (dialog.open) checkRead()
    }
    fit()
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    dialog.onclose = () => {
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
      if (inbox.scope === scope) draft = input.value
      if (panel === dialog) panel = null
      dialog.remove()
    }
    ui.append(dialog)
    dialog.showModal()
    for (const row of inbox.rows) append(row)
    list.scrollTop = list.scrollHeight
    list.onscroll = checkRead
    checkRead()
    if (!pack.touch?.handheld) input.focus()
  }
  return sync
}
