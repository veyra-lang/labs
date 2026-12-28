import { recording } from '../recording.mjs'
import { compareShifts, railBytes, railProof, restoreShift } from './ledger.mjs'
import source from './sim.vey'
import { colors } from './models.mjs'

const train = n => '№' + String(n + 1).padStart(2, '0')

const clip = t => Math.max(0, Math.min(1, t))

// A short, side-on view of the same ticket seen on the 3D platform. The
// width of the walk is proportional to the time before it can be boarded.
function trip(canvas, t, at, active, times) {
  const c = canvas.getContext('2d')
  const w = canvas.width,
    h = canvas.height
  const s = h / 68
  const box = (x, y, b, d, color) => {
    c.fillStyle = color
    c.fillRect(x, y, b, d)
  }
  const circle = (x, y, r, color) => {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = color
    c.fill()
  }
  c.save()
  c.scale(s, s)
  const width = w / s
  c.clearRect(0, 0, width, 68)
  const rail = '#24453b',
    wood = '#c5965e'
  box(0, 48, width, 8, '#c8af7c')
  box(0, 48, width, 2, '#754628')
  for (let j = 3; j < width; j += 12) box(j, 50, 1, 6, '#ab8658')
  function coach(x, color, open) {
    box(x, 14, 55, 26, color)
    box(x - 1, 12, 57, 4, rail)
    box(x, 36, 55, 4, rail)
    for (let i = 0; i < 3; i++) box(x + 4 + i * 12, 18, 9, 10, '#fff0c7')
    for (let i = 0; i < 2; i++) {
      circle(x + 10 + 35 * i, 43, 5, rail)
      circle(x + 10 + 35 * i, 43, 2, wood)
    }
    box(x + 42, 18, 9, 16, open ? '#ffdd83' : rail)
  }
  const elapsed = t.off ? at - t.off : -1
  const left = at >= t.board && t.board > 0
  const right = width - 53
  const arrived = t.arrive > 0 && at >= t.arrive
  coach(-5 - Math.min(60, Math.max(0, elapsed - 50) * 0.5), colors[active], elapsed >= 0)
  c.save()
  c.translate(right + 55 + (left ? Math.min(42, (at - t.board) * 0.47) : 0), 0)
  c.scale(-1, 1)
  coach(0, colors[t.town], left || (t.ready > 0 && at >= t.ready))
  c.restore()
  if (arrived) {
    const x = width * 0.5
    box(x - 24, 20, 48, 28, '#efca8a')
    box(x - 30, 15, 60, 8, t.status === 2 ? colors[t.town] : '#a04d42')
    box(x - 5, 30, 10, 18, rail)
    for (const direction of [-1, 1]) box(x + direction * 15 - 4, 27, 8, 10, '#fffada')
  }
  if ((elapsed >= 0 && !left) || arrived) {
    const start = times[t.off]
    const p = clip((times[at] - start) / Math.max(0.001, t.due - start))
    const x = arrived ? width * 0.5 - 32 : 42 + (right - 35) * p
    const bob = !arrived && p < 1 ? Math.sin(at * 0.28) : 0
    const y = 45 + bob * 0.7
    box(x - 3, y - 5, 2, 7 + 2 * bob, rail)
    box(x + 1, y - 5, 2, 7 - 2 * bob, rail)
    box(x - 4, y - 15, 8, 11, rail)
    box(x - 3, y - 14, 6, 9, colors[t.town])
    box(x + 4, y - 11, 6, 6, '#874b2c')
    circle(x, y - 19, 4, '#e89553')
    box(x - 4, y - 23, 8, 3, rail)
  }
  c.restore()
}

export function ticketDesk(app, log, { tags, symbols, adopt }) {
  const { tr, extra } = app
  const ribbon = document.createElement('button')
  ribbon.id = 'transferRibbon'
  ribbon.innerHTML = '<span></span><canvas width="410" height="136" aria-hidden="true"></canvas>'
  extra.append(ribbon)
  const summary = ribbon.querySelector('span')
  const mini = ribbon.querySelector('canvas')
  const button = document.createElement('button')
  button.id = 'ticketBook'
  let number, unit
  app.localize(() => {
    button.textContent = tr('Билеты', 'Tickets')
    number = tr('Билет ', 'Ticket ')
    unit = tr(' с', ' s')
  })
  const open = () => desk.show()
  button.onclick = ribbon.onclick = open
  const seconds = tick => log.times[tick].toFixed(2)
  const town = i => symbols[i] + ' ' + tags[i]
  let selected = 0
  const desk = recording(app, {
    id: 'ticketLedger',
    title: tr => tr('Журнал пересадок', 'Connection ledger'),
    prefix: 'last-train-home',
    limit: railBytes,
    body: tr => `
      <div id="dispatchTotals"></div>
      <section id="ticketStub">
        <label>${tr('Пассажир', 'Passenger')}<select id="ticketNumber"></select></label>
        <strong id="ticketDestination"></strong>
        <canvas id="ticketTrip" width="1040" height="204" aria-hidden="true"></canvas>
        <div id="rideTimes"></div>
        <input id="rideTime" type="range" min="0" step="1" aria-label="${tr('Время поездки', 'Journey time')}">
        <p id="ticketStatus"></p>
        <div id="rideStops"></div>
      </section>
      <section id="dispatchStudy" hidden>
        <h3>${tr('Ждать пересадку?', 'Hold the connection?')}</h3>
        <p>${tr('Те же станции, без замедления. Время в пути и сколько человек добрались домой.', 'Same termini with no slow motion. Compare journey time and passengers home.')}</p>
        <div id="serviceChoice"></div>
      </section>`,
    capture: () => log.capture(),
    proof: data => railProof(source, data),
    load: text => {
      restoreShift(log, text)
      adopt()
    },
    onOpen: prepare,
  })
  const select = desk.find('#ticketNumber'),
    timeline = desk.find('#rideTime')
  function status(t, frame) {
    if (t.arrive && frame >= t.arrive)
      return t.status === 2 ? tr('Дома', 'Home') : tr('Не та станция', 'Wrong town')
    if (t.board && frame >= t.board) return tr('В поезде ', 'Aboard ') + train(t.via)
    if (t.ready && frame >= t.ready) return tr('Ждёт посадки', 'Waiting to board')
    if (t.off && frame >= t.off) return tr('Идёт по платформе', 'Walking to the train')
    return tr('Билет на поезд ', 'Ticket for ') + train(t.from)
  }
  function updateTrip() {
    const t = log.tickets[selected],
      frame = +timeline.value
    desk.find('#ticketStatus').textContent = seconds(frame) + unit + ' · ' + status(t, frame)
    trip(desk.find('#ticketTrip'), t, frame, log.a['train.target'][t.from], log.times)
    timeline.setAttribute('aria-valuetext', desk.find('#ticketStatus').textContent)
  }
  function choose() {
    selected = +select.value
    const t = log.tickets[selected]
    const destination = desk.find('#ticketDestination')
    destination.textContent =
      train(t.from) +
      '   /   ' +
      (t.board ? train(t.via) : tr('пересадка', 'transfer')) +
      '   /   ' +
      town(t.town)
    timeline.max = String(log.ticks)
    timeline.disabled = !log.ticks
    timeline.value = String(log.ticks)
    const marks = desk.find('#rideStops')
    marks.replaceChildren()
    const moment = (frame, label) => {
      if (!frame) return
      const b = document.createElement('button')
      b.textContent = label + ' ' + seconds(frame) + unit
      b.onclick = () => {
        timeline.value = String(frame)
        updateTrip()
      }
      marks.append(b)
    }
    moment(t.off, tr('Выход', 'Off'))
    moment(t.ready, tr('Готов', 'Ready'))
    moment(t.board, tr('Посадка', 'Aboard'))
    moment(t.arrive, tr('Прибытие', 'Arrival'))
    const text = t.board
      ? tr('Ожидание после перехода ', 'Wait after walking ') +
        (log.times[t.board] - log.times[t.ready]).toFixed(2) +
        unit
      : t.off
        ? tr('Пассажир не уехал с платформы.', 'Still on the platform.')
        : tr('Первый поезд ещё в пути.', 'The first train is still due.')
    desk.find('#rideTimes').textContent = text
    updateTrip()
  }
  select.onchange = choose
  timeline.oninput = updateTrip
  function prepare() {
    const data = log.result()
    const lead =
      tr('Дома ', 'Home ') +
      data.home +
      '/' +
      data.seats +
      ' · ' +
      tr('Пересели ', 'Connected ') +
      data.connected +
      '/' +
      data.transfers
    desk.find('#dispatchTotals').textContent = lead + ' · ' + tr('Ждут ', 'Waiting ') + data.waiting
    select.replaceChildren()
    // On a completed shift, start with the longest real wait, not
    // whichever ticket happened to board last.
    const waited = i => log.tickets[i].board - log.tickets[i].ready
    const longest = log.changes.reduce((best, id) => (waited(id) > waited(best) ? id : best))
    const target =
      log.changes.find(i => log.tickets[i].status === 1) ??
      (log.get('phase') === 2 ? longest : log.latest >= 0 ? log.latest : log.changes[0])
    for (const id of log.changes) {
      const t = log.tickets[id]
      const text = number + String(id + 1).padStart(3, '0') + ' · ' + town(t.town)
      select.add(new Option(text, id))
    }
    select.value = String(target)
    choose()
    const variants = compareShifts(log),
      study = desk.find('#dispatchStudy')
    study.hidden = !variants
    const rows = desk.find('#serviceChoice')
    rows.replaceChildren()
    if (variants) {
      for (const [label, result] of [
        [tr('Ждать всех', 'Wait for all'), variants.hold],
        [tr('По графику', 'On time'), variants.onTime],
      ]) {
        const row = document.createElement('div')
        row.textContent =
          label +
          ' · ' +
          (result.elapsedMs / 1000).toFixed(2) +
          unit +
          ' · ' +
          result.home +
          '/' +
          result.seats
        rows.append(row)
      }
    }
  }
  const update = () => {
    ribbon.hidden = log.get('phase') !== 1
    if (ribbon.hidden) return
    const t = log.tickets[log.latest >= 0 ? log.latest : log.changes[0]]
    const detail = t.board
      ? train(t.from) + ' → ' + train(t.via)
      : t.off
        ? tr('С платформы', 'Platform')
        : tr('Скоро с ', 'From ') + train(t.from)
    const label = detail + ' · ' + town(t.town)
    if (summary.textContent !== label) summary.textContent = label
    ribbon.title = number + (t.id + 1) + ' · ' + status(t, log.ticks)
    ribbon.setAttribute('aria-label', button.textContent + ' · ' + label)
    trip(mini, t, log.ticks, log.a['train.target'][t.from], log.times)
  }
  return {
    button,
    update,
    open,
    get active() {
      return desk.dialog.open
    },
  }
}
