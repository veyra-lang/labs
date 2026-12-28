import { Lobby } from './room.mjs'
import { roster } from './lab.mjs'
const $ = id => document.getElementById(id)
const node = (tag, text, kind) => {
  const n = document.createElement(tag)
  if (text != null) n.textContent = text
  if (kind) n.className = kind
  return n
}
const errors = {
  signal:
    'Use the complete offer or answer for this invitation.|Нужен полный текст приглашения или ответа для этой пары.',
  candidates:
    'No local address found. Try the tab option or check whether local connections are allowed.|Локальный адрес недоступен. Проверь разрешение на локальные соединения или используй вкладки.',
  gather:
    'The browser could not collect local addresses. Try tabs instead.|Браузер не смог получить локальные адреса. Попробуй вкладки.',
  busy: 'This room is already full or playing.|В комнате уже все места заняты или началась игра.',
  game: 'The rules differ. Open the same version of the game on every device.|Правила отличаются. Открой одну версию игры на всех устройствах.',
  room: 'Wait for every player to join.|Дождись подключения всех участников.',
  code: 'Enter the seven characters of a room code.|Введи семь знаков кода комнаты.',
  tabs: 'Tab messaging is unavailable in this browser.|Этот браузер не поддерживает связь между вкладками.',
  rtc: 'A local WebRTC data channel is unavailable.|В этом браузере нет локального канала WebRTC.',
  timeout:
    'Could not start in time. Create a new room.|Не удалось начать вовремя. Создай комнату заново.',
  desync:
    'The state checksums disagree. Keep the recordings for comparison.|Контрольные суммы разошлись. Сохрани записи для сравнения.',
}
export function roomUI(api) {
  const tr = api.tr
  const body = $('roomBody')
  let pending = '',
    answer = '',
    mode = 'tabs',
    text = '',
    savedText = '',
    waiting = false,
    reason = ''
  function notice(error) {
    const key = error?.code ?? error?.message
    reason = tr(
      errors[key] ??
        'Connection failed. Use a fresh code on the same local network.|Связь не установлена. Создай новое приглашение для той же локальной сети.',
    )
    const fault = error?.details
    if (fault && Number.isInteger(fault.tick))
      reason +=
        tr(' Tick | Шаг ') +
        fault.tick +
        (Number.isInteger(fault.seat) ? tr(' · Player | · Игрок ') + (fault.seat + 1) : '') +
        (Number.isInteger(fault.local) && Number.isInteger(fault.remote)
          ? ' · ' +
            fault.local.toString(16).toUpperCase() +
            ' / ' +
            fault.remote.toString(16).toUpperCase()
          : '')
    const alert = $('roomError')
    if (alert) alert.textContent = reason
  }
  function button(id, label, fn, kind = '') {
    const b = node('button', tr(label), kind)
    b.id = id
    b.onclick = async () => {
      if (b.disabled) return
      b.disabled = true
      reason = ''
      try {
        await fn()
      } catch (error) {
        notice(error)
      } finally {
        if (b.isConnected) b.disabled = false
      }
    }
    return b
  }
  const note = label => node('p', tr(label), 'caption')
  const row = (...items) => {
    const box = node('div', null, 'row')
    box.append(...items)
    return box
  }
  function input(id, title, area = false) {
    const label = node('label', tr(title))
    const entry = node(area ? 'textarea' : 'input')
    entry.id = id
    if (!area) entry.type = 'text'
    entry.maxLength = area ? 36000 : 16
    entry.autocomplete = 'off'
    entry.spellcheck = false
    label.append(entry)
    body.append(label)
    return entry
  }
  function copy(id, value, control) {
    return button(id, 'Copy|Скопировать', async () => {
      try {
        await navigator.clipboard.writeText(value)
        $(id).textContent = tr('Copied|Скопировано')
      } catch {
        if (control) {
          control.focus()
          control.select()
        } else {
          const range = document.createRange()
          range.selectNodeContents($('roomCode'))
          getSelection().removeAllRanges()
          getSelection().addRange(range)
        }
        $(id).textContent = tr('Copy the selection|Скопируй выделенный текст')
      }
    })
  }
  function output(label, value) {
    const area = input('outgoing', label, true)
    area.value = value
    area.readOnly = true
    area.onclick = () => area.select()
    body.append(copy('copyInvite', value, area))
  }
  function setup(join, roomCode) {
    let room
    const events = event => {
      if (api.room !== room) return
      if (event.event === 'error') {
        if (!room.ticket) pending = ''
        notice(event.error)
      }
      if (event.event === 'start') {
        pending = answer = reason = ''
        $('room').close()
      }
      if (event.event === 'seats' && room.mode === 'lan' && room.host && !room.ticket) pending = ''
      api.network(event)
      if (['ready', 'seats', 'lost', 'error', 'finish'].includes(event.event) && $('room').open)
        render()
    }
    room = new Lobby(api.source, { mode, players: +$('count').value, events, roomCode, join })
    api.attach(room)
    pending = answer = reason = ''
    render()
    return room
  }
  function choose() {
    const tab = button('tabMode', 'Tabs|Вкладки', () => {
      mode = 'tabs'
      render()
    })
    const lan = button('lanMode', 'Devices|Устройства', () => {
      mode = 'lan'
      render()
    })
    tab.setAttribute('aria-pressed', String(mode === 'tabs'))
    lan.setAttribute('aria-pressed', String(mode === 'lan'))
    const pair = row(tab, lan)
    pair.className = 'pair'
    body.append(pair)
    const amount = node('label', tr('Players in a new room|Игроков в новой комнате'))
    const count = node('select')
    count.id = 'seats'
    for (let i = 2; i <= 4; i++) count.add(new Option(String(i), String(i)))
    count.value = $('count').value
    count.onchange = () => ($('count').value = count.value)
    amount.append(count)
    if (mode === 'tabs') {
      body.append(
        note(
          'Open this page in another tab of the same browser and site. Create a room here. Join there with the code.|Открой эту страницу в другой вкладке того же браузера. Здесь создай комнату, там введи её код.',
        ),
        amount,
        button('createTabs', 'Create tab room|Создать комнату', () => setup(false), 'primary'),
        node('hr'),
      )
      const code = input('joinCode', 'Room code from the other tab|Код из другой вкладки')
      code.value = text
      code.oninput = () => (text = code.value)
      code.onkeydown = e => {
        if (e.key === 'Enter') $('joinTabs').click()
      }
      body.append(button('joinTabs', 'Join room|Войти в комнату', () => setup(true, code.value)))
    } else {
      body.append(
        note(
          'Use the same local network. Exchange text only with people you trust. It includes local connection details. No relay server, camera or microphone.|Подключись к одной локальной сети с друзьями. Передавай текст только тем, кому доверяешь. В нём есть сведения о локальном соединении. Сервер, камера и микрофон не нужны.',
        ),
        amount,
        button('createLan', 'Host a local game|Создать игру в сети', () => setup(false), 'primary'),
        node('hr'),
      )
      const invite = input('offerText', 'Invitation from the host|Приглашение от ведущего', true)
      invite.value = savedText
      invite.oninput = () => (savedText = invite.value)
      body.append(
        button('joinLan', 'Prepare answer|Подготовить ответ', async () => {
          const value = invite.value.trim()
          if (!value) throw Error('signal')
          const room = setup(true)
          try {
            const response = await room.accept(value)
            if (api.room !== room) return
            answer = response
            savedText = ''
            render()
          } catch (error) {
            if (api.room === room) {
              api.leave()
              render()
              throw error
            }
          }
        }),
      )
    }
  }
  function rosterList(room) {
    const present = room.roster
    const title = node('p', tr('Ready |Подключились ') + present.size + ' / ' + room.players)
    title.id = 'readyCount'
    body.append(title)
    for (let i = 0; i < room.players; i++) {
      const item = node('div', null, 'participant')
      item.style.setProperty('--who', roster[i].tint)
      item.append(
        node('span', i + 1, 'who'),
        node('span', tr(roster[i].name) + (i === room.seat ? tr(' · you| · ты') : '')),
        node(
          'b',
          tr(present.has(i) ? 'Ready|На связи' : 'Waiting|Ждём'),
          present.has(i) ? 'connected' : 'caption',
        ),
      )
      body.append(item)
    }
  }
  function view(room) {
    const lost = room.phase === 'lost'
    const finished = room.phase === 'running' && room.match?.status === 'finished'
    if (lost || room.phase === 'fault') {
      body.append(
        note(
          'Connection stopped. The latest confirmed input is available in Files.|Связь прервана. Последние подтверждённые команды можно сохранить в разделе «Файлы».',
        ),
      )
    } else if (room.phase === 'joining') {
      if (answer) output('Send this answer back to the host|Отправь ответ ведущему', answer)
      body.append(note('Waiting for the host…|Ждём ведущего…'))
    } else {
      if (room.mode === 'tabs') {
        body.append(note('Enter this code in the other tab.|Введи этот код во второй вкладке.'))
        const code = node('code', room.code)
        code.id = 'roomCode'
        body.append(code, copy('copyCode', room.code))
      }
      rosterList(room)
      if (room.saved?.tick)
        body.append(
          note(
            'The next start restores the last agreed inputs. Newer guesses are discarded.|При старте игра восстановит последние подтверждённые ходы. Более поздние прогнозы будут отброшены.',
          ),
          node('strong', tr('Resume at tick |Продолжить с шага ') + room.saved.tick),
        )
      if (room.mode === 'lan' && room.host && !room.prepared) {
        if (pending) {
          output('Send this invitation to one guest|Передай приглашение одному игроку', pending)
          const reply = input('answerText', 'Their answer|Ответ игрока', true)
          body.append(
            button(
              'applyAnswer',
              'Connect player|Подключить игрока',
              async () => {
                await room.complete(reply.value.trim())
                if ($('applyAnswer')) $('applyAnswer').textContent = tr('Connecting…|Подключаем…')
              },
              'primary',
            ),
            button('cancelOffer', 'New invitation|Новое приглашение', () => {
              room.cancelOffer()
              pending = ''
              render()
            }),
          )
        } else
          body.append(
            button(
              'makeOffer',
              waiting ? 'Preparing…|Подготовка…' : 'Make invitation|Подготовить приглашение',
              async () => {
                if (waiting) return
                waiting = true
                render()
                try {
                  const offer = await room.offer()
                  if (api.room === room) pending = offer
                } finally {
                  waiting = false
                  render()
                }
              },
              'primary',
            ),
          )
      }
      if (room.host && (room.phase === 'lobby' || finished)) {
        const start = button(
          'startRoom',
          finished
            ? 'Race again|Новый раунд'
            : room.saved?.tick
              ? 'Resume together|Продолжить вместе'
              : 'Start together|Начать вместе',
          () => room.start(finished),
          'primary',
        )
        start.disabled = !room.prepared
        body.append(start)
      } else if (room.phase !== 'running')
        body.append(
          note('The host starts when everyone is here.|Ведущий начнёт, когда все подключатся.'),
        )
    }
    const resume = room.saved
    if (resume && resume.tick < resume.frames)
      body.append(
        button('finishLocal', 'Continue with practice pilots|Доиграть с компьютером', () => {
          const seat = Math.max(0, room.seat)
          api.leave()
          $('room').close()
          api.practice(resume, seat)
        }),
      )
    body.append(
      button('exitRoom', 'Leave room|Выйти из комнаты', () => {
        api.leave()
        pending = answer = text = savedText = reason = ''
        $('room').close()
      }),
    )
  }
  function render() {
    body.replaceChildren()
    if (api.room) view(api.room)
    else choose()
    const alert = node('p', reason, 'error')
    alert.id = 'roomError'
    alert.setAttribute('role', 'alert')
    body.append(alert)
  }
  function open() {
    api.open('room')
    render()
  }
  $('connect').onclick = $('roomView').onclick = open
  return { open, notice }
}
