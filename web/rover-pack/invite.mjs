import { renderSVG } from 'uqr'

/** Share just the room, never the lap, circuit or local options we opened. */
export function roomLink(href, code) {
  const link = new URL(href)
  link.hash = ''
  link.search = ''
  link.searchParams.set('room', code)
  return link.href
}

/** Local QR and selectable fields still work when a LAN page cannot use
 * the system clipboard or share sheet. Nothing is sent to a QR service. */
export function showInvite(host, link, code = '') {
  const { ui } = host
  if (ui.querySelector('.invite-sheet')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'invite-sheet'
  if (!dialog.showModal) return host.notice(code ? 'Room code ' + code : link, 7000)
  dialog.setAttribute('aria-labelledby', 'invite-label')
  dialog.innerHTML = `<div class="invite-content">
    <figure aria-hidden="true"></figure>
    <section>
      <h2 class="subhead" id="invite-label">${code ? 'Join room' : 'Beat my lap'}</h2>
      ${code ? '<input readonly class="invite-code" aria-label="Room code">' : ''}
      <p class="note"></p>
      <input readonly class="invite-link" aria-label="Invitation link">
      <div class="copy-buttons">
        <button type="button" class="tab" data-copy>Copy link</button>
        <button type="button" class="action" autofocus>Done</button>
      </div>
    </section>
  </div>`
  const $ = selector => dialog.querySelector(selector)
  const figure = $('figure')
  if (link.length <= 1200) {
    figure.innerHTML = renderSVG(link, { border: 4 })
  } else figure.hidden = true
  const note = $('.note')
  if (code) $('.invite-code').value = code
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  note.textContent = local
    ? 'This link works on this computer only. Use Wi-Fi mode to play on another device.'
    : figure.hidden
      ? 'Hold the link to copy it.'
      : code
        ? 'Scan the code with another device, then tap Join.'
        : 'Scan to open the lap on another device.'
  const field = $('.invite-link')
  field.value = link
  const copy = $('[data-copy]')
  copy.hidden = !navigator.clipboard?.writeText
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(link)
      copy.textContent = 'Copied'
    } catch {
      field.focus()
      field.select()
      note.textContent = 'Hold the selected link to copy it.'
    }
  }
  for (const input of dialog.querySelectorAll('input')) input.onclick = () => input.select()
  dialog.onkeydown = event => {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      dialog.close()
    }
  }
  dialog.onclick = event => {
    event.stopPropagation()
    if (event.target === dialog || event.target.closest('.action')) dialog.close()
  }
  dialog.onclose = () => dialog.remove()
  ui.append(dialog)
  dialog.showModal()
}
