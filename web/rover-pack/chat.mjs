// One chat per hosted room. Keep its text out of localStorage, HTML and logs.
import { picker, stickerArt, stickerIcon } from './room-stickers.mjs'
import { avatar } from './avatar.mjs'

export function roomChat(host, pack) {
  const { ui } = host
  const state = () => pack.net?.room
  let code = '',
    rows = [],
    unread = 0,
    muted = false,
    draft = '',
    panel = null
  // Keep a rejected typed line locally, including when the room sheet has
  // closed in the meantime. Nothing goes to persistent storage.
  let pending = []
  const badge = () => {
    const key = ui.querySelector('[data-act=room-chat]')
    if (!key) return
    const text = unread > 9 ? '9+' : String(unread)
    key.querySelector('small').textContent = unread && !muted ? text : ''
    key.setAttribute('aria-label', unread && !muted ? 'Chat, ' + unread + ' unread' : 'Room chat')
  }
  function sync(room) {
    if (room?.code !== code) {
      panel?.close()
      code = room?.code ?? ''
      rows = []
      unread = 0
      draft = ''
      pending = []
      muted = false
    }
    if (room?.starting !== null || room?.status !== 'waiting') panel?.close()
    badge()
  }
  pack.net.on(event => {
    if (event.type === 'room' && !state()) sync(null)
    if (event.type !== 'chat' && event.type !== 'chat-limit') return
    const room = state()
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
    for (const row of event.history || [event.line]) {
      if (!row || rows.some(r => row.id === r.id)) continue
      if (!event.history && row.seat === room.players[room.me]?.id) pending.shift()
      rows.push(row)
      if (rows.length > 32) rows.shift()
      if (panel?.open) append(row)
      else if (!muted && !event.history && row.seat !== room.players[room.me]?.id) unread++
    }
    badge()
  })
  function append(row) {
    const list = panel.querySelector('ol')
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 36
    const mine = state()?.players[state()?.me]?.id === row.seat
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
    if (mine || atEnd) list.scrollTop = list.scrollHeight
  }
  pack.acts['room-chat'] = () => {
    const room = state()
    if (!room?.private || !room.players[room.me] || !pack.net.state.features.chat || panel?.open)
      return
    sync(room)
    const dialog = (panel = document.createElement('dialog'))
    dialog.className = 'room-chat'
    dialog.setAttribute('aria-label', 'Room chat')
    dialog.innerHTML = `<header><h2>Room chat</h2><button data-mute type="button"></button><button type="button" data-close-chat aria-label="Close chat">${host.icon('back')} Done</button></header>
      <ol class="scroll" aria-label="Room messages" aria-live="polite"><li class="chat-empty">Only drivers in this room can read the last 32 messages.</li></ol>
      <section class="emote-grid scroll" aria-label="Rover stickers" hidden></section>
      <div class="chat-shortcuts">${['Ready!', 'One more?', 'Good race!', 'One minute'].map(t => `<button type="button" data-fast>${t}</button>`).join('')}</div>
      <p role="status"></p>
      <form class="friends-row"><button type="button" aria-label="Rover stickers" aria-expanded="false" data-drawer>${stickerIcon}</button><input type="text" enterkeyhint="send" maxlength="160" aria-label="Message" placeholder="Message the room" autocomplete="off"><button type="submit" aria-label="Send message">Send ${host.icon('arrow')}</button></form>`
    const $ = s => dialog.querySelector(s)
    const input = $('input')
    input.value = draft
    const label = () => {
      $('[data-mute]').textContent = muted ? 'Unmute' : 'Mute'
      $('[data-mute]').setAttribute('aria-pressed', String(muted))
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
      if (!open) list.scrollTop = list.scrollHeight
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
        muted = !muted
        label()
      } else if (key?.hasAttribute('data-drawer')) openSheet(grid.hidden)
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
      const auto = list.scrollHeight - list.scrollTop - list.clientHeight < 36
      dialog.toggleAttribute('data-short', v.height < 260)
      dialog.toggleAttribute('data-mini', v.height < 170)
      dialog.style.setProperty('--ime-height', Math.round(v.height) + 'px')
      dialog.style.setProperty('--ime-top', Math.max(0, Math.round(v.offsetTop)) + 'px')
      if (auto && dialog.open) list.scrollTop = list.scrollHeight
    }
    fit()
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    dialog.onclose = () => {
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
      if (code === room.code) draft = input.value
      if (panel === dialog) panel = null
      dialog.remove()
    }
    ui.append(dialog)
    dialog.showModal()
    for (const row of rows) append(row)
    $('ol').scrollTop = $('ol').scrollHeight
    unread = 0
    badge()
    if (!pack.touch?.handheld) input.focus()
  }
  return sync
}
