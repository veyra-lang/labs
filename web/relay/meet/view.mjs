import { $, t, set } from '../shared.mjs'
import { icon } from './icons.mjs'

const mobile = matchMedia('(max-width:760px)')
const initials = name => Array.from(name.trim())[0]?.toLocaleUpperCase() || '•'
const micLabel = m =>
  m.muted
    ? t('Muted by host', 'Отключён ведущим')
    : m.media & 1
      ? t('Mic on', 'Микрофон включён')
      : t('Mic off', 'Микрофон выключен')
function node(tag, className, text) {
  const element = document.createElement(tag)
  element.className = className
  if (text !== undefined) element.textContent = text
  return element
}
function action(name, what, label, fn, style = '') {
  const button = node('button', style)
  button.dataset.op = what
  button.innerHTML = icon(name)
  button.title = label
  button.setAttribute('aria-label', label)
  button.onclick = fn
  return button
}
function source(media, stream, blocked) {
  if (media.srcObject === stream) return
  media.srcObject = stream
  if (stream)
    media.play().catch(() => {
      if (media.srcObject === stream) blocked?.()
    })
}
function tile(key, share) {
  const item = node('article', 'tile')
  item.dataset.key = key
  item.dataset.kind = share ? 'screen' : 'person'
  item.innerHTML =
    '<video autoplay muted playsinline></video><audio autoplay></audio>' +
    '<div class="tile-content"><strong></strong><span></span></div>' +
    '<div class="tile-label"><i></i><bdi></bdi></div><div class="raised" hidden>' +
    icon('hand') +
    '</div>'
  if (share) {
    const button = action('expand', 'expand', t('Enlarge', 'Увеличить'), () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
      else if (item.requestFullscreen)
        item.requestFullscreen().catch(() => item.classList.toggle('large'))
      else item.classList.toggle('large')
    })
    item.append(button)
  }
  return item
}
function clearTile(item) {
  for (const media of item.querySelectorAll('video,audio')) source(media, null)
  item.remove()
}
function badge(member) {
  const el = node('div', 'avatar', initials(member.name))
  el.dataset.tint = String((member.id - 1) % 6)
  el.setAttribute('aria-hidden', 'true')
  return el
}

export function createView({ mode, send, devices, mesh, notice, confirm, invite, leave, scene }) {
  let state = null,
    me = null,
    side = mobile.matches ? '' : 'people',
    unread = 0,
    offline = false,
    away = 0,
    draft = ''
  const tiles = new Map()
  const chat = $('chat-log')
  const live = () => me && !state?.paused && !offline
  const label = p => p.name + (p.id === me?.id ? t(' (you)', ' (вы)') : '')
  function openPanel(name, focus = false) {
    side = name
    if (side === 'chat') unread = 0
    $('side').hidden = !side
    $('people-panel').hidden = side !== 'people'
    $('chat-panel').hidden = side !== 'chat'
    $('room').dataset.panel = side || 'closed'
    for (const id of ['people', 'chat']) {
      $(id).setAttribute('aria-pressed', String(side === id))
      $('tab-' + id).setAttribute('aria-pressed', String(side === id))
    }
    $('unread').hidden = $('chat-count').hidden = !unread
    set('chat-count', unread)
    const lobby = state?.lobby?.length ?? 0
    $('knocking').hidden = !lobby || side === 'people'
    set('knock-label', t('Waiting for admission · ', 'Ждут допуска · ') + lobby)
    if (side === 'chat') {
      chat.scrollTop = chat.scrollHeight
      if (focus && !mobile.matches) $('text').focus()
    } else if (focus && name) $('tab-people').focus()
  }

  function roster() {
    const owner = me.host
    $('access').hidden = !owner
    $('lock').disabled = !live()
    $('lock-icon').innerHTML = icon(state.locked ? 'lock' : 'unlock')
    set(
      'lock-text',
      state.locked ? t('Unlock room', 'Разрешить вход') : t('Lock room', 'Закрыть вход'),
    )
    $('lock').setAttribute('aria-pressed', String(state.locked))
    $('lobby').hidden = !state.lobby.length
    set('member-count', state.people.length + ' / 6')
    const previous = document.activeElement
    const focused = previous?.dataset?.op
    const parent = previous?.closest('li')?.dataset.member
    function fill(el, list, lobby) {
      el.replaceChildren()
      for (const person of list) {
        const li = node('li', 'person')
        li.dataset.member = String(person.id)
        li.append(badge(person))
        const details = node('div', 'detail')
        details.append(node('bdi', '', label(person)))
        const hint = person.online
          ? lobby
            ? t('Waiting', 'В ожидании')
            : person.host
              ? t('Host', 'Ведущий')
              : person.hand
                ? t('Hand raised', 'Поднята рука')
                : micLabel(person)
          : t('Reconnecting', 'Возвращается')
        details.append(node('small', '', hint))
        li.append(details)
        if (owner && !person.host) {
          const target = person.id
          if (lobby) {
            const accept = action(
              'check',
              'admit',
              t('Admit ', 'Впустить ') + person.name,
              () => send({ type: 'admit', target }),
              'admit',
            )
            accept.disabled = !person.online || !live()
            li.append(accept)
          } else {
            const mute = action(
              person.muted ? 'mic' : 'silent',
              'mute',
              (person.muted
                ? t('Allow microphone for ', 'Разрешить микрофон для ')
                : t('Mute ', 'Отключить микрофон для ')) + person.name,
              () => send({ type: 'mute', target, value: person.muted ? 0 : 1 }),
              person.muted ? 'silenced' : '',
            )
            mute.disabled = !live()
            li.append(mute)
          }
          const remove = action(
            'close',
            'remove',
            (lobby ? t('Decline ', 'Отказать ') : t('Remove ', 'Исключить ')) + person.name,
            () => {
              if (lobby) send({ type: 'remove', target })
              else confirm('remove', person.name, () => send({ type: 'remove', target }))
            },
            'kick',
          )
          remove.disabled = !live()
          li.append(remove)
        } else {
          const mark = node('i', 'status-icon')
          mark.innerHTML = icon(person.hand ? 'hand' : person.media & 1 ? 'mic' : 'silent')
          mark.setAttribute(
            'aria-label',
            person.hand ? t('Hand raised', 'Поднята рука') : micLabel(person),
          )
          mark.setAttribute('role', 'img')
          li.append(mark)
        }
        el.append(li)
        if (parent === String(person.id) && focused)
          li.querySelector('[data-op="' + focused + '"]')?.focus({ preventScroll: true })
      }
    }
    fill($('requests'), state.lobby, true)
    fill($('members'), state.people, false)
  }

  function media() {
    if (!me) return
    const wanted = new Set(),
      shown = live()
    let failed = false
    function show(person, share) {
      const self = person.id === me.id
      const lane = share ? 2 : 1,
        key = (share ? 's' : 'p') + person.id
      wanted.add(key)
      let item = tiles.get(key)
      if (!item) {
        item = tile(key, share)
        tiles.set(key, item)
        if (share) $('tiles').prepend(item)
        else $('tiles').append(item)
      }
      item.dataset.id = String(person.id)
      item.dataset.tint = String((person.id - 1) % 6)
      item.classList.toggle('self', self)
      item.classList.toggle('mirrored', self && !share && !devices.virtual)
      const active = shown && person.online
      const stream =
        active && person.media & (share ? 4 : 2)
          ? self
            ? devices.stream(lane)
            : mesh.stream(person.id, lane)
          : null
      const sound =
        !self && !share && active && person.media & 1 && !person.muted
          ? mesh.stream(person.id, 0)
          : null
      const video = item.querySelector('video')
      source(video, stream)
      video.hidden = !stream
      source(item.querySelector('audio'), sound, () => {
        $('enable-audio').hidden = false
      })
      item.querySelector('.tile-content').hidden = !!stream
      const status = mesh.status(person.id)
      if (!self && active && status === 'failed' && (me.media || person.media)) failed = true
      item.querySelector('strong').textContent = initials(person.name)
      item.querySelector('.tile-content span').textContent = !active
        ? t('Reconnecting', 'Возвращается')
        : person.media & (share ? 4 : 2)
          ? status === 'failed'
            ? t('Media unavailable', 'Нет видеосвязи')
            : t('Connecting video', 'Подключаем видео')
          : t('Camera off', 'Камера выключена')
      item.querySelector('.tile-label i').innerHTML = icon(
        share ? 'screen' : active && person.media & 1 && !person.muted ? 'mic' : 'silent',
      )
      item.querySelector('bdi').textContent =
        label(person) + (share ? t(' · Screen', ' · Экран') : '')
      item.querySelector('.raised').hidden = !person.hand || share
    }
    const presenter = state.people.find(p => p.media & 4)
    if (presenter) show(presenter, true)
    for (const person of state.people) show(person, false)
    for (const [key, item] of tiles)
      if (!wanted.has(key)) {
        clearTile(item)
        tiles.delete(key)
      }
    $('tiles').dataset.count = String(state.people.length)
    $('tiles').classList.toggle('presenting', !!presenter)
    $('retry-media').hidden = !failed
  }
  function controls() {
    if (!me) return
    const enabled = !!live(),
      mic = enabled && !!(me.media & 1),
      cam = enabled && !!(me.media & 2),
      share = enabled && !!(me.media & 4)
    $('mic-icon').innerHTML = icon(mic ? 'mic' : 'silent')
    $('camera-icon').innerHTML = icon(cam ? 'camera' : 'cameraOff')
    set('mic-text', t('Mic', 'Микрофон'))
    const controls = [
      [
        'mic',
        mic,
        me.muted
          ? t('Muted by host', 'Отключён ведущим')
          : mic
            ? t('Turn off microphone', 'Выключить микрофон')
            : t('Turn on microphone', 'Включить микрофон'),
      ],
      [
        'camera',
        cam,
        cam
          ? t('Stop camera', 'Выключить камеру')
          : t('Use device camera', 'Включить камеру устройства'),
      ],
      [
        'virtual',
        devices.virtual,
        devices.virtual
          ? t('Stop sharing the landscape', 'Выключить пейзаж')
          : t('Share a drawing without a camera', 'Передать рисунок без доступа к камере'),
      ],
      [
        'share',
        share,
        share
          ? t('Stop screen sharing', 'Остановить показ экрана')
          : t('Share screen', 'Показать экран'),
      ],
      [
        'hand',
        me.hand,
        me.hand ? t('Lower hand', 'Опустить руку') : t('Raise hand', 'Поднять руку'),
      ],
    ]
    for (const [name, on, description] of controls) {
      const button = $(name)
      button.setAttribute('aria-pressed', String(!!on))
      button.title = description
      button.setAttribute(
        'aria-label',
        button.querySelector('span').textContent + ' · ' + description,
      )
      button.disabled =
        !enabled ||
        (devices.busy && name !== 'hand') ||
        (name === 'mic' && me.muted) ||
        (name === 'share' && state.people.some(p => p.id !== me.id && p.media & 4))
    }
    $('text').disabled = $('send').disabled = !enabled
    $('invite').hidden = !me.host
    $('invite').disabled = !enabled
    $('reconnecting').hidden = enabled
    set(
      'reconnecting',
      offline
        ? t(
            'Reconnecting. Camera and mic are off. ',
            'Восстанавливаем связь. Камера и микрофон выключены. ',
          ) +
            away +
            t(' s', ' с')
        : t(
            'Waiting for the host to reconnect. Capture is paused.',
            'Ждём возвращения ведущего. Камера и микрофон выключены.',
          ),
    )
  }
  function refresh() {
    if (!me) return
    set(
      'room-mode',
      mode === 'server'
        ? t('Veyra server', 'Сервер Veyra')
        : me.host
          ? t('Hosted in this tab', 'Сервер в этой вкладке')
          : mode === 'direct'
            ? t('Direct invitation', 'Прямое приглашение')
            : t('Host’s browser', 'Вкладка ведущего'),
    )
    $('text').placeholder = t('Write a message', 'Введите сообщение')
    controls()
    roster()
    media()
    openPanel(side)
  }
  function deviceChange() {
    if (!me) return
    mesh.sync(live() ? state : null, devices.tracks())
    controls()
    media()
  }
  function receive(message) {
    if (message.type === 'chat') {
      $('chat-empty').hidden = true
      const item = node('div', message.from === me?.id ? 'message own' : 'message')
      const from = node('bdi', '', message.name)
      const text = node('p', '', message.text)
      text.dir = 'auto'
      item.append(from, text)
      chat.append(item)
      if (chat.children.length > 101) chat.children[1].remove()
      if (side === 'chat') chat.scrollTop = chat.scrollHeight
      else if (message.from !== me?.id) unread++
      if (message.from === me?.id) draft = ''
      openPanel(side)
    } else if (message.type === 'signal') mesh.receive(message.from, message.signal)
    else if (message.type === 'notice') {
      if (message.reason === 'rate' && draft && !$('text').value) $('text').value = draft
      if (devices.busy && state) devices.sync(state, true)
      notice(message.reason)
      deviceChange()
    } else if (message.type === 'state') {
      state = message
      me = state.people.find(p => p.id === state.you)
      offline = false
      devices.sync(state)
      mesh.sync(state, devices.tracks())
      refresh()
    }
  }
  function suspend(seconds) {
    offline = true
    away = seconds
    devices.release()
    mesh.close()
    refresh()
  }
  function clear() {
    me = null
    tiles.forEach(clearTile)
    tiles.clear()
    mesh.close()
    devices.release()
    $('chat-empty').hidden = false
    chat.replaceChildren($('chat-empty'))
    $('text').value = ''
    $('members').replaceChildren()
    $('requests').replaceChildren()
    $('enable-audio').hidden = true
  }
  for (const name of ['chat', 'people']) {
    $(name).onclick = () => openPanel(side === name ? '' : name, true)
    $('tab-' + name).onclick = () => openPanel(name)
  }
  $('close-side').onclick = () => {
    const old = side
    openPanel('')
    $(old || 'people').focus()
  }
  $('review').onclick = () => openPanel('people', true)
  $('lock').onclick = () => send({ type: 'lock', value: state.locked ? 0 : 1 })
  $('hand').onclick = () => send({ type: 'hand', value: me.hand ? 0 : 1 })
  $('mic').onclick = () => devices.toggle(0)
  $('camera').onclick = () => devices.toggle(1)
  $('virtual').onclick = () => devices.toggle(1, true, scene)
  $('share').onclick = () => devices.toggle(2)
  $('invite').onclick = invite
  $('leave').onclick = () => {
    if (me.host) confirm('end', '', leave)
    else leave()
  }
  $('restart').onclick = () => {
    for (const p of state.people)
      if (p.id !== me.id && mesh.status(p.id) === 'failed') mesh.retry(p.id)
  }
  $('enable-audio').onclick = () => {
    $('enable-audio').hidden = true
    for (const item of tiles.values()) {
      const audio = item.querySelector('audio')
      if (audio.srcObject)
        audio.play().catch(() => {
          $('enable-audio').hidden = false
        })
    }
  }
  $('compose').onsubmit = event => {
    event.preventDefault()
    const text = $('text').value.trim()
    if (text && send({ type: 'chat', text })) {
      draft = text
      $('text').value = ''
    }
    $('text').focus()
  }
  return { receive, refresh, media, deviceChange, suspend, clear }
}
