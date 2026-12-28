import { $, set, t, setup } from '../shared.mjs'
import { ticket, isTicket } from '../../../packages/relay/lib/room.mjs'
import { decorate } from './icons.mjs'
import { paint } from './postcard.mjs'
import { offer, answer, readOffer } from './pair.mjs'
import { createDevices } from './devices.mjs'
import { createMesh } from './mesh.mjs'
import { createSession } from './session.mjs'
import { createView } from './view.mjs'

decorate()
const names = [
  ['Coral Bay', 'Коралловая бухта'],
  ['Alpine Lake', 'Горное озеро'],
  ['Amber Valley', 'Янтарная долина'],
]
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
    denied: t('The host declined your request.', 'Ведущий отклонил запрос.'),
    removed: t('The host removed you from the meeting.', 'Ведущий исключил вас из встречи.'),
    ended: t('The meeting has ended.', 'Встреча завершена.'),
    expired: t(
      'The seat has expired. Ask the host for another invitation.',
      'Время ожидания истекло. Попросите новое приглашение.',
    ),
    taken: t(
      'This room is already active. Return to its original tab.',
      'Комната уже открыта. Вернитесь в исходную вкладку.',
    ),
    locked: t('The host has locked the room.', 'Ведущий закрыл вход в комнату.'),
    paused: t('Waiting for the host to return.', 'Ждём возвращения ведущего.'),
    full: t('All six seats are taken.', 'Все шесть мест заняты.'),
    lobbyFull: t(
      'The waiting room is full. Try again shortly.',
      'Все места для ожидания заняты. Попробуйте чуть позже.',
    ),
    missing: t(
      'Room unavailable. A tab link requires the same browser profile and an open host tab.',
      'Комната недоступна. Ссылка для вкладки работает в том же профиле браузера, пока открыта вкладка ведущего.',
    ),
    name: t('Enter a name to show in the room.', 'Введите имя, которое увидят участники.'),
    invalid: t(
      'Check the name or invitation and try again.',
      'Проверьте имя или приглашение и попробуйте ещё раз.',
    ),
    input: t(
      'Use the entire invitation link from this site.',
      'Вставьте полную ссылку на встречу с этого сайта.',
    ),
    answer: t(
      'That reply does not match this invitation. Check the code.',
      'Ответ не подходит к приглашению. Проверьте код.',
    ),
    unsupported: t(
      'This feature is unavailable. Use a current browser over HTTPS or loopback.',
      'Функция недоступна. Нужен современный браузер с HTTPS или локальным подключением.',
    ),
    device: t(
      'The device is unavailable or permission was declined. You can still use a postcard.',
      'Устройство недоступно или вы отказали в доступе. Можно показать пейзаж.',
    ),
    screen: t('Screen sharing did not start.', 'Не удалось начать показ экрана.'),
    virtual: t('This browser cannot send a landscape.', 'Этот браузер не может передать пейзаж.'),
    presenting: t('Someone is already presenting.', 'Другой участник уже показывает экран.'),
    muted: t('The host disabled your microphone.', 'Ведущий отключил ваш микрофон.'),
    permission: t('This action is unavailable.', 'Действие недоступно.'),
    unavailable: t('The participant is no longer connected.', 'Участник уже отключился.'),
    rate: t('Please wait a moment before trying again.', 'Повторите через секунду.'),
    worker: t(
      'The tab server could not start. Check browser permissions.',
      'Сервер во вкладке не запустился. Проверьте разрешения браузера.',
    ),
    unreachable: t(
      'The room did not respond. Open a new invitation to reconnect.',
      'Комната не отвечает. Откройте новое приглашение для подключения.',
    ),
    directLost: t(
      'Direct connection closed. Ask the host to create a fresh invitation.',
      'Прямая связь прервалась. Попросите ведущего создать новое приглашение.',
    ),
    rtc: t(
      'The browser could not establish a direct connection. Try the tab link in the same browser or use your own server.',
      'Прямое соединение не удалось. Попробуйте ссылку в этом же браузере или свой сервер.',
    ),
    copied: t('Copied', 'Скопировано'),
    selected: t(
      'The text is selected. Use your device’s Copy command.',
      'Текст выделен. Выберите команду копирования на устройстве.',
    ),
    preparing: t('Preparing a direct connection…', 'Готовим прямое соединение…'),
    connecting: t('Connecting…', 'Подключаемся…'),
  })[key] || t('Could not complete the action.', 'Не удалось выполнить действие.')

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
  set(
    'entry-mode',
    guest
      ? t('Guest invitation', 'Приглашение для гостя')
      : server
        ? t('Server hosted', 'На своём сервере')
        : t('Browser hosted', 'Сервер в браузере'),
  )
  set(
    'entry-title',
    resume
      ? t('Return to the room', 'Вернуться на встречу')
      : guest
        ? t('Join a meeting', 'Войти на встречу')
        : server
          ? t('Your meeting room', 'Ваша комната')
          : t('A room in your tab', 'Встреча во вкладке'),
  )
  set(
    'entry-description',
    resume && recovery.owner && !server
      ? t(
          'Restart the tab server and approve your guests again. Devices stay off.',
          'Запустите сервер во вкладке и снова впустите гостей. Камера и микрофон останутся выключенными.',
        )
      : manual
        ? t(
            'Prepare a reply and share it with your host. Connection details are included, so only use an invitation you trust.',
            'Подготовьте ответ и передайте его ведущему. В нём есть сведения о соединении. Принимайте приглашения только от знакомых людей.',
          )
        : guest
          ? t(
              'Your host will let you in. Camera and microphone stay off until you switch them on.',
              'Ведущий подтвердит вход. Камера и микрофон останутся выключенными, пока вы сами их не включите.',
            )
          : server
            ? t(
                'Invite up to five guests with a link. The server keeps the room open through brief disconnects.',
                'Пригласите до пяти гостей по ссылке. Сервер сохранит комнату при коротком обрыве связи.',
              )
            : t(
                'Host up to five guests in this browser. You decide who comes in and who can speak.',
                'Пригласите до пяти гостей. Вы решаете, кого впустить и кому разрешить включить микрофон.',
              ),
  )
  set(
    'join-label',
    resume
      ? t('Return to meeting', 'Вернуться')
      : manual
        ? t('Prepare reply', 'Подготовить ответ')
        : guest
          ? t('Request to join', 'Попросить впустить')
          : t('Start meeting', 'Создать встречу'),
  )
  set(
    'link-label',
    invitation
      ? t('Start a new meeting', 'Создать другую встречу')
      : t('I have an invitation', 'У меня есть приглашение'),
  )
  $('hosting').hidden = !!invitation || !__RELAY_SERVER__
  $('mode-tab').setAttribute('aria-pressed', String(!server))
  $('mode-server').setAttribute('aria-pressed', String(server))
  $('alias').placeholder = t('Enter a display name', 'Как вас представить')
  $('alias').setAttribute('aria-invalid', String(problem === 'name'))
  $('entry-error').hidden = !problem
  set('entry-error', problem ? message(problem) : '')
  set('art-name', t(...names[scene]))
}
function waitingView() {
  const code = waiting === 'reply',
    pending = waiting === 'waiting'
  $('reply').hidden = !code
  set(
    'waiting-title',
    code
      ? t('Send your reply', 'Передайте ответ')
      : pending
        ? t('Waiting for the host', 'Ждём ведущего')
        : t('Joining the room', 'Подключаемся'),
  )
  set(
    'waiting-text',
    code
      ? t(
          'Give this code to your host privately. Keep this page open for approval.',
          'Передайте этот код лично ведущему. Оставьте страницу открытой и дождитесь допуска.',
        )
      : pending
        ? t(
            'Your request was delivered. Your microphone and camera are off.',
            'Запрос доставлен. Камера и микрофон выключены.',
          )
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
  set(
    'confirm-title',
    ending
      ? t('End this meeting?', 'Завершить встречу?')
      : t('Remove participant?', 'Исключить участника?'),
  )
  set(
    'confirm-body',
    ending
      ? t(
          'Everyone will leave and this invitation will expire.',
          'Все участники выйдут. Приглашение перестанет действовать.',
        )
      : name +
          t(
            ' will leave the room and need fresh approval to return.',
            ' покинет комнату. Для возвращения понадобится новый допуск.',
          ),
  )
  set('confirm-action', ending ? t('End for all', 'Завершить для всех') : t('Remove', 'Исключить'))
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
      ? t(
          'Open this link in another tab of this browser profile. Approve the request in People.',
          'Откройте ссылку в другой вкладке того же профиля браузера. Впустите гостя в разделе участников.',
        )
      : location.hostname === '127.0.0.1'
        ? t(
            'This server is local. Use the same device, or expose your own HTTPS origin to invite other devices.',
            'Сервер работает локально. Откройте ссылку на этом устройстве. Для других устройств нужен ваш сервер с HTTPS.',
          )
        : t(
            'Anyone with this link can request admission. You decide who comes in.',
            'По этой ссылке можно запросить вход. Вы решаете, кого впустить.',
          ),
  )
  set(
    'room-link-label',
    tab
      ? t('Link for this browser', 'Ссылка для этого браузера')
      : t('Meeting link', 'Ссылка на встречу'),
  )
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
  set('art-name', t(...names[scene]))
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
