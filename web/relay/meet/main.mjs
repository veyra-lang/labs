import { $, set, setup } from '../shared.mjs'
import { ticket, isTicket } from '../../../packages/relay/lib/room.mjs'
import { decorate } from './icons.mjs'
import { paint } from './postcard.mjs'
import { offer, answer, readOffer } from './pair.mjs'
import { createDevices } from './devices.mjs'
import { createMesh } from './mesh.mjs'
import { createSession } from './session.mjs'
import { createView } from './view.mjs'

decorate()
const names = ['Coral Bay', 'Alpine Lake', 'Amber Valley']
let scene = 0,
  mode = __RELAY_SERVER__ ? 'server' : 'tab',
  invitation = null,
  recovery = null
let stage = 'entry',
  waiting = 'connecting',
  problem = '',
  config,
  session,
  view,
  pendingAnswer,
  pendingOffer
let generation = 0,
  proposal = 0,
  toastTimer,
  confirmAction
const message = key =>
  ({
    denied: 'The host declined your request.',
    removed: 'The host removed you from the meeting.',
    ended: 'The meeting has ended.',
    expired: 'The seat has expired. Ask the host for another invitation.',
    taken: 'This room is already active. Return to its original tab.',
    locked: 'The host has locked the room.',
    paused: 'Waiting for the host to return.',
    full: 'All six seats are taken.',
    lobbyFull: 'The waiting room is full. Try again shortly.',
    missing: 'Room unavailable. A tab link requires the same browser profile and an open host tab.',
    name: 'Enter a name to show in the room.',
    invalid: 'Check the name or invitation and try again.',
    input: 'Use the entire invitation link from this site.',
    answer: 'That reply does not match this invitation. Check the code.',
    unsupported: 'This feature is unavailable. Use a current browser over HTTPS or loopback.',
    device: 'The device is unavailable or permission was declined. You can still use a postcard.',
    screen: 'Screen sharing did not start.',
    virtual: 'This browser cannot send a landscape.',
    presenting: 'Someone is already presenting.',
    muted: 'The host disabled your microphone.',
    permission: 'This action is unavailable.',
    unavailable: 'The participant is no longer connected.',
    rate: 'Please wait a moment before trying again.',
    worker: 'The tab server could not start. Check browser permissions.',
    unreachable: 'The room did not respond. Open a new invitation to reconnect.',
    directLost: 'Direct connection closed. Ask the host to create a fresh invitation.',
    rtc: 'The browser could not establish a direct connection. Try the tab link in the same browser or use your own server.',
    copied: 'Copied',
    selected: 'The text is selected. Use your device’s Copy command.',
    preparing: 'Preparing a direct connection…',
    connecting: 'Connecting…',
  })[key] || 'Could not complete the action.'

function notice(reason) {
  clearTimeout(toastTimer)
  set('toast', message(reason))
  $('toast').hidden = false
  toastTimer = setTimeout(() => {
    $('toast').hidden = true
  }, 4800)
}
function change(next) {
  stage = next
  document.body.dataset.step = next
  for (const id of ['entry', 'waiting', 'room']) $(id).hidden = next !== id
}
function link(hash) {
  const url = new URL(location.href)
  url.hash = hash
  return url.href
}
function parseHash(hash) {
  if (hash.startsWith('#pair=')) {
    const pair = readOffer(hash.slice(6))
    return pair ? { mode: 'direct', room: pair.room, pair } : null
  }
  const match = /^#room=(tab|server)-([a-f0-9]{32})$/.exec(hash)
  if (match && (match[1] !== 'server' || __RELAY_SERVER__))
    return { mode: match[1], room: match[2] }
  return null
}
function save(state, hash) {
  try {
    history.replaceState(state, '', link(hash))
  } catch {}
}
function restore() {
  invitation = parseHash(location.hash)
  const saved = history.state?.veyraRoom
  recovery =
    invitation &&
    saved?.room === invitation.room &&
    saved.mode === invitation.mode &&
    isTicket(saved.key) &&
    typeof saved.owner === 'boolean'
      ? saved
      : null
  if (invitation) mode = invitation.mode
  if (location.hash && !invitation) problem = 'input'
}
function entry() {
  const guest = !!invitation && !recovery?.owner
  const manual = mode === 'direct'
  const server = mode === 'server'
  const resume = !!recovery
  set('entry-mode', guest ? 'Guest invitation' : server ? 'Server hosted' : 'Browser hosted')
  set(
    'entry-title',
    resume
      ? 'Return to the room'
      : guest
        ? 'Join a meeting'
        : server
          ? 'Your meeting room'
          : 'A room in your tab',
  )
  set(
    'entry-description',
    resume && recovery.owner && !server
      ? 'Restart the tab server and approve your guests again. Devices stay off.'
      : manual
        ? 'Prepare a reply and share it with your host. Connection details are included, so only use an invitation you trust.'
        : guest
          ? 'Your host will let you in. Camera and microphone stay off until you switch them on.'
          : server
            ? 'Invite up to five guests with a link. The server keeps the room open through brief disconnects.'
            : 'Host up to five guests in this browser. You decide who comes in and who can speak.',
  )
  set(
    'join-label',
    resume
      ? 'Return to meeting'
      : manual
        ? 'Prepare reply'
        : guest
          ? 'Request to join'
          : 'Start meeting',
  )
  set('link-label', invitation ? 'Start a new meeting' : 'I have an invitation')
  $('hosting').hidden = !!invitation || !__RELAY_SERVER__
  $('mode-tab').setAttribute('aria-pressed', String(!server))
  $('mode-server').setAttribute('aria-pressed', String(server))
  $('alias').placeholder = 'Enter a display name'
  $('alias').setAttribute('aria-invalid', String(problem === 'name'))
  $('entry-error').hidden = !problem
  set('entry-error', problem ? message(problem) : '')
  set('art-name', names[scene])
}
function waitingView() {
  const code = waiting === 'reply',
    pending = waiting === 'waiting'
  $('reply').hidden = !code
  set(
    'waiting-title',
    code ? 'Send your reply' : pending ? 'Waiting for the host' : 'Joining the room',
  )
  set(
    'waiting-text',
    code
      ? 'Give this code to your host privately. Keep this page open for approval.'
      : pending
        ? 'Your request was delivered. Your microphone and camera are off.'
        : message(waiting),
  )
}
function restart() {
  save(null, '')
  invitation = null
  recovery = null
  mode = __RELAY_SERVER__ ? 'server' : 'tab'
  change('entry')
  entry()
}
function cancelOffer() {
  proposal++
  const current = pendingOffer
  pendingOffer = null
  current?.stop()
  $('manual').hidden = true
  $('quick-link').hidden = false
  $('make-invite').disabled = false
  $('pair').disabled = false
  $('offer').value = $('answer').value = ''
  $('invite-feedback').hidden = true
}
function finish(reason = '', notify = true) {
  generation++
  cancelOffer()
  const pending = pendingAnswer
  pendingAnswer = null
  pending?.stop()
  session?.stop(notify)
  view?.clear()
  session = view = config = null
  $('reply-code').value = ''
  $('toast').hidden = true
  $('alias').value = ''
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close()
  problem = reason
  restart()
}
function confirm(action, name, fn) {
  const ending = action === 'end'
  set('confirm-title', ending ? 'End this meeting?' : 'Remove participant?')
  set(
    'confirm-body',
    ending
      ? 'Everyone will leave and this invitation will expire.'
      : name + ' will leave the room and need fresh approval to return.',
  )
  set('confirm-action', ending ? 'End for all' : 'Remove')
  confirmAction = fn
  $('confirm').showModal()
}
$('confirm-action').onclick = () => {
  $('confirm').close()
  confirmAction?.()
}
function feedback(reason) {
  set('invite-feedback', message(reason))
  $('invite-feedback').hidden = false
}
async function copy(id) {
  const field = $(id)
  let result = 'copied'
  try {
    await navigator.clipboard.writeText(field.value)
  } catch {
    field.focus()
    field.select()
    result = 'selected'
  }
  if ($('invites').open) feedback(result)
  else notice(result)
}
for (const [id, target] of [
  ['copy-link', 'room-link'],
  ['copy-offer', 'offer'],
  ['copy-reply', 'reply-code'],
])
  $(id).onclick = () => copy(target)
function invite() {
  cancelOffer()
  const tab = config.mode === 'tab'
  const url = link('room=' + config.mode + '-' + config.room)
  $('pair-start').hidden = !tab
  set(
    'invite-description',
    tab
      ? 'Open this link in another tab of this browser profile. Approve the request in People.'
      : location.hostname === '127.0.0.1'
        ? 'This server is local. Use the same device, or expose your own HTTPS origin to invite other devices.'
        : 'Anyone with this link can request admission. You decide who comes in.',
  )
  set('room-link-label', tab ? 'Link for this browser' : 'Meeting link')
  $('room-link').value = url
  $('open-tab').href = url
  $('invites').showModal()
}
$('invites').addEventListener('close', cancelOffer)
$('back-pair').onclick = cancelOffer
$('make-invite').onclick = async () => {
  const token = ++proposal,
    host = session
  $('make-invite').disabled = true
  feedback('preparing')
  let id
  try {
    const pending = await offer(
      config.room,
      pair => {
        if (token !== proposal || host !== session) {
          pair.close()
          return
        }
        pendingOffer = null
        host.addPair(pair)
        $('invites').close()
      },
      opened => {
        if (opened) host.removePair(id)
        else if (token === proposal) {
          cancelOffer()
          feedback('rtc')
        }
      },
    )
    id = pending.id
    if (token !== proposal || host !== session) {
      pending.stop()
      return
    }
    pendingOffer = pending
    $('quick-link').hidden = true
    $('manual').hidden = false
    $('offer').value = link('pair=' + pending.code)
    $('invite-feedback').hidden = true
  } catch {
    if (token === proposal) {
      cancelOffer()
      feedback('rtc')
    }
  }
}
$('pair').onclick = async () => {
  if (!pendingOffer) return
  $('pair').disabled = true
  feedback('connecting')
  try {
    await pendingOffer.accept($('answer').value)
  } catch {
    $('pair').disabled = false
    feedback('answer')
  }
}

function begin(options) {
  const token = ++generation
  config = options
  waiting = options.mode === 'direct' ? 'preparing' : 'connecting'
  change('waiting')
  waitingView()
  const send = message => session?.send(message) ?? false
  const devices = createDevices({
    send,
    notice,
    update: () => {
      if (token === generation) view?.deviceChange()
    },
  })
  const mesh = createMesh({
    send,
    update: () => {
      if (token === generation) view?.media()
    },
  })
  view = createView({
    mode: options.mode,
    devices,
    mesh,
    send,
    notice,
    confirm,
    invite,
    leave: () => finish(),
    scene,
  })
  function open(direct) {
    if (token !== generation) {
      direct?.close()
      return
    }
    waiting = 'connecting'
    waitingView()
    session = createSession(
      { ...options, direct },
      {
        ticket(key) {
          if (options.mode === 'direct') {
            save(null, '')
            return
          }
          const { room, mode, owner } = options
          save({ veyraRoom: { room, mode, owner, key } }, 'room=' + mode + '-' + room)
        },
        event(event) {
          if (token !== generation) return
          if (event.type === 'waiting') {
            change('waiting')
            waiting = event.paused ? 'paused' : 'waiting'
            waitingView()
          } else {
            if (event.type === 'state' && stage !== 'room') change('room')
            view.receive(event)
          }
        },
        offline(seconds) {
          if (token !== generation) return
          view.suspend(seconds)
          if (stage === 'waiting') {
            waiting = 'connecting'
            waitingView()
          }
        },
        end(reason) {
          if (token === generation) finish(reason, false)
        },
      },
    )
  }
  if (options.mode === 'direct') {
    answer(
      options.pair,
      pair => {
        pendingAnswer = null
        open(pair)
      },
      opened => {
        if (token === generation) finish(opened ? 'directLost' : 'rtc', false)
      },
    )
      .then(reply => {
        if (token !== generation) {
          reply.stop()
          return
        }
        pendingAnswer = reply
        $('reply-code').value = reply.code
        waiting = 'reply'
        waitingView()
      })
      .catch(() => {
        if (token === generation) finish('rtc', false)
      })
  } else open()
}

$('alias').oninput = () => {
  if (problem === 'name' && $('alias').value.trim()) {
    problem = ''
    entry()
  }
}
$('enter').onsubmit = event => {
  event.preventDefault()
  const name = $('alias').value.trim()
  if (!name) {
    problem = 'name'
    entry()
    $('alias').focus()
    return
  }
  begin({
    name,
    owner: recovery?.owner ?? !invitation,
    mode,
    room: invitation?.room ?? ticket(),
    pair: invitation?.pair,
    key: recovery?.key ?? '',
  })
}
$('cancel').onclick = () => finish()
$('mode-tab').onclick = () => {
  mode = 'tab'
  entry()
}
$('mode-server').onclick = () => {
  mode = 'server'
  entry()
}
$('use-link').onclick = () => {
  problem = ''
  if (invitation) {
    restart()
    return
  }
  $('invitation').value = ''
  $('paste-error').hidden = true
  $('paste').showModal()
}
$('accept-link').onclick = () => {
  let found
  try {
    const url = new URL($('invitation').value.trim())
    const normalized = value => value.replace(/index\.html$/, '')
    if (
      url.origin === location.origin &&
      normalized(url.pathname) === normalized(location.pathname)
    )
      found = parseHash(url.hash)
  } catch {}
  if (!found) {
    set('paste-error', message('input'))
    $('paste-error').hidden = false
    return
  }
  invitation = found
  mode = found.mode
  recovery = null
  $('paste').close()
  entry()
  $('alias').focus()
}
function art(next) {
  scene = (next + names.length) % names.length
  paint($('postcard'), scene)
  set('art-name', names[scene])
}
$('prev').onclick = () => art(scene - 1)
$('next').onclick = () => art(scene + 1)
restore()
art(0)
change('entry')
setup(() => {
  entry()
  waitingView()
  view?.refresh()
})
window.addEventListener('pagehide', () => {
  generation++
  session?.stop(false)
  view?.clear()
  pendingOffer?.stop()
  pendingAnswer?.stop()
})
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload()
})
