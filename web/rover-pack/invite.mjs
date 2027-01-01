import { encode, renderSVG } from 'uqr'
import { esc } from './hud.mjs'
import { invitation, shareSource } from './mini/identity.mjs'

/** The three registration marks, quiet zone and all timing marks are kept.
 * Prefer high error correction. A smaller Q matrix can have a clear
 * centre where a larger H matrix needs an alignment mark. */
export function rallyQR(link, art = '') {
  if (link.length > 128) return renderSVG(link, { border: 4 })
  let matrix = encode(link, { border: 4, ecc: 'H' })
  const clear = ({ size, types }) => {
    const c = (size - 1) / 2
    return types.slice(c - 3, c + 4).every(row => row.slice(c - 3, c + 4).every(v => v === 0))
  }
  if (art && !clear(matrix)) {
    const compact = encode(link, { border: 4, ecc: 'Q' })
    if (clear(compact)) matrix = compact
  }
  const { data, size, types } = matrix
  const mid = (size - 1) / 2
  // Where an alignment mark is close to the centre keep the matrix intact.
  const stamp = art && clear(matrix)
  let path = ''
  for (let y = 4; y < size - 4; y++)
    for (let x = 4; x < size - 4; x++) {
      if (!data[y][x] || types[y][x] === 2) continue
      if (stamp && Math.abs(x - mid) <= 3 && Math.abs(y - mid) <= 3) continue
      path += `M${x} ${y}h1v1h-1z`
    }
  const mark = (x, y) =>
    `<g transform="translate(${x} ${y})"><rect width="7" height="7" rx="1.2"/><rect x="1" y="1" width="5" height="5" rx=".45" fill="#fffef4"/><rect x="2" y="2" width="3" height="3" rx=".5"/></g>`
  const badge = stamp
    ? `<g transform="translate(${mid - 2.5} ${mid - 2.5})"><rect width="6" height="6" rx="1" fill="#edff00"/><g style="color:#101214" transform="translate(.5 .5) scale(.20833)">${art.replace(/<\/?svg[^>]*>/g, '')}</g></g>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" aria-hidden="true" fill="#101214"><rect width="${size}" height="${size}" fill="#fffef4"/><path d="${path}"/>${mark(4, 4)}${mark(size - 11, 4)}${mark(4, size - 11)}${badge}</svg>`
}

/** Share just the room, never the lap, circuit or local options we opened. */
export function roomLink(href, code) {
  const mini = invitation('room', code)
  if (mini) return mini
  const link = new URL(shareSource(href))
  link.hash = ''
  link.search = ''
  link.searchParams.set('room', code)
  return link.href
}

/** Local QR and selectable fields still work when a LAN page cannot use
 * the system clipboard or share sheet. Nothing is sent to a QR service. */
export function showInvite(host, link, code = '', room = null) {
  const { ui } = host
  if (ui.querySelector('.invite-sheet')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'invite-sheet' + (code ? ' grid-ticket' : '')
  if (!dialog.showModal) return host.notice(code ? 'Room code ' + code : link, 7000)
  dialog.setAttribute('aria-labelledby', 'invite-label')
  const track = host.list[room?.track]
  const title = track?.name || room?.circuit?.name || 'Rover Rally'
  dialog.innerHTML = `<div class="invite-content">
    ${code ? `<header class="ticket-hero"><img src="${host.asset(track ? host.shot(track.id) : 'pack/online.jpg')}" alt=""><div><span>${host.icon('race')} Rover Rally · ${room?.set?.listed ? 'Public' : 'Private'}</span><strong>${esc(title)}</strong></div></header>` : ''}
    <figure aria-hidden="true"></figure>
    <section>
      <h2 class="subhead" id="invite-label">${code ? 'Room code' : 'Beat my lap'}</h2>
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
    figure.innerHTML = rallyQR(link, host.icon('race'))
  } else figure.hidden = true
  const note = $('.note')
  if (code) $('.invite-code').value = code
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  note.textContent = local
    ? 'Local preview · Use Wi-Fi mode for other devices.'
    : figure.hidden
      ? 'Hold the link to copy it.'
      : code
        ? 'Scan or enter this code in Online.'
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
