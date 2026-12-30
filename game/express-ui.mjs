import { actions, deliveries, ports } from './express.mjs'
import { courierBook } from './express-log.mjs'

const $ = id => document.getElementById(id)
const pad = n => String(n).padStart(2, '0')
const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n)
const seconds = t => (t / 120).toFixed(2) + ' s'
const faults = [
  '',
  'Outside the ring',
  'Hold boost across orange for 0.25 s',
  'Release boost 0.6 s before pink',
  'Save at least 65% charge',
  'Use the blue lane',
  'Use the gold lane',
]
const label = (id, value) => {
  const n = $(id)
  if (n.textContent !== value) n.textContent = value
}
const skyColours = ['#69fff0', '#ffcc57', '#9adbff', '#ff997b', '#cf9dff']

function drawing(stops) {
  const width = 454
  let path = ''
  const dots = stops.map(({ kind, col, row, dock }, i) => {
    const x = 12 + Math.round((i * (width - 24)) / (stops.length - 1))
    const y = 49 - col * 9 - (row - 3) * 5
    path += (i ? 'L' : 'M') + x + ' ' + y
    const colour =
      kind === 2
        ? '#ff8a42'
        : kind === 3
          ? '#ff8cde'
          : kind === 8 || kind === 13
            ? '#ffcc57'
            : dock
              ? '#fff'
              : '#65f7f9'
    return (
      '<circle fill="' +
      colour +
      '" cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      (dock ? 6 : 4) +
      '"/>' +
      (dock ? '<path stroke="white" opacity=".8" d="M' + x + ' 7V89"/>' : '')
    )
  })
  return (
    '<svg aria-label="Flight line. White marks are checkpoints." role="img" viewBox="0 0 454 98"><path fill="none" stroke="#e5ffff84" stroke-width="2.5" d="' +
    path +
    '"/>' +
    dots.join('') +
    '</svg>'
  )
}

export function postOffice(sim, host) {
  const book = courierBook()
  let selected = book.frontier()
  let reward = null
  function launch(id) {
    if (!book.can(id)) return
    selected = id
    reward = null
    host.launch(id)
  }
  function show(id) {
    selected = id
    const card = deliveries[id - 1],
      base = card.port * 10
    const info = book.rows[id - 1],
      locked = !book.can(id)
    label('portName', ports[card.port])
    $('mailDesk').style.setProperty('--inkFlight', skyColours[card.port])
    label('postTitle', card.name)
    label('manifestNo', 'Sky Express · ' + pad(id) + ' / 50')
    label('postJob', card.mission)
    const docks = card.stops.filter(({ dock }) => dock).length
    label(
      'postDistance',
      card.stops.length + ' gates · ' + docks + (docks === 1 ? ' checkpoint' : ' checkpoints'),
    )
    label(
      'portRank',
      info.ticks
        ? stars(info.stars) + '  ' + seconds(info.ticks)
        : locked
          ? 'Finish ' + pad(id - 1) + ' to unlock'
          : book.total + ' / 150 stars',
    )
    $('postPlot').innerHTML = drawing(card.stops)
    label('flyMail', locked ? 'Return to ' + pad(book.frontier()) : 'Launch')
    const routes = $('mailBag')
    for (let i = 0; i < 10; i++) {
      const n = base + i + 1,
        record = book.rows[n - 1]
      const b = routes.children[i]
      b.dataset.delivery = n
      b.textContent = pad(n)
      b.dataset.state = record.ticks ? 'won' : book.can(n) ? 'open' : 'locked'
      b.setAttribute('aria-pressed', String(n === selected))
      b.setAttribute(
        'aria-label',
        n +
          '. ' +
          deliveries[n - 1].name +
          (record.ticks ? ' · ' + record.stars + ' stars' : book.can(n) ? ' · open' : ' · locked'),
      )
    }
  }
  function list(id = sim.post?.id ?? book.frontier()) {
    host.change('post')
    show(id)
    $('flyMail').focus({ preventScroll: true })
  }
  for (let i = 0; i < 10; i++) {
    const button = document.createElement('button')
    button.onclick = () => show(+button.dataset.delivery)
    $('mailBag').append(button)
  }
  function shift(port) {
    show(((deliveries[selected - 1].port + port + ports.length) % ports.length) * 10 + 1)
  }
  $('openMail').onclick = () => list()
  $('postPrev').onclick = () => shift(-1)
  $('postNext').onclick = () => shift(1)
  $('closeMail').onclick = host.menu
  $('flyMail').onclick = () => (book.can(selected) ? launch(selected) : show(book.frontier()))
  $('postSelect').onclick = () => list()
  $('postContinue').onclick = () => (sim.post.id === 50 ? list(50) : launch(sim.post.id + 1))
  $('postDock').onclick = () => {
    if (!sim.retryDock()) return
    host.resume()
  }
  $('postBlue').onclick = () => host.aim(false)
  function keyboard(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.code === 'PageDown' || event.code === 'PageUp') {
      event.preventDefault()
      shift(event.code === 'PageUp' ? -1 : 1)
    } else if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(event.code)) {
      event.preventDefault()
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }
      show(Math.min(50, Math.max(1, selected + delta[event.code])))
      $('flyMail').focus({ preventScroll: true })
    }
  }
  function ticket(end, win, replay) {
    const c = sim.post
    const more = c && win && end && !replay
    $('postContinue').hidden = !more
    $('postSelect').hidden = !c
    const dock = sim.checkpoints.at(-1)
    $('postDock').hidden = !c || win || !dock || replay
    if (!c) return
    if (end && win && !replay) reward = book.finish(sim)
    label('postContinue', c.id === 50 ? 'Route book' : 'Next · ' + pad(c.id + 1))
    label('postDock', dock ? 'From gate ' + pad(dock.at + 1) : 'Checkpoint')
    label('modalSub', (replay ? 'Replay' : 'Sky Express') + ' · ' + pad(c.id) + ' / 50')
    label('modalHeading', end ? (win ? 'Delivered' : 'Try again') : 'Flight paused')
    const note = end
      ? win
        ? stars(sim.f.postRank(sim.postRestarts)) + '  ·  ' + seconds(sim.steps)
        : faults[sim.f.postError.value]
      : c.mission
    const sub =
      end && win
        ? (reward?.better && !replay ? 'Personal best · ' : '') +
          sim.f.clean.value +
          ' centre hits' +
          (sim.f.drops.value
            ? ' · ' + sim.f.drops.value + (sim.f.drops.value === 1 ? ' parcel' : ' parcels')
            : '')
        : 'G for a blue ring. B for gold. Hold R to rewind.'
    $('summary').replaceChildren()
    const heading = document.createElement('b'),
      line = document.createElement('small')
    heading.textContent = note
    line.textContent = book.saved ? sub : 'Saved for this session only'
    $('summary').append(heading, line)
    $('retry').classList.toggle('primary', !more && !dock && end)
    $('retry').classList.toggle('secondary', !!more || !!dock || !end)
    if (more) $('postContinue').focus()
    else if (end && dock && !replay) $('postDock').focus()
  }
  function update(s, focus) {
    const c = s.post
    $('postBlue').hidden = !c || !!sim.playback
    $('postOrder').hidden = !c
    if (!c) return
    const i = Math.min(c.stops.length - 1, s.gate)
    const task = s.kind === 14 ? 'Keep 65% charge' : actions[s.kind]
    const cargo = s.parcel ? ['', 'Blue', 'Gold'][s.parcel] + ' load' : ''
    let directive = task
    if (s.goal) directive = task + ' · ' + (s.goal === 1 ? 'Blue' : 'Gold')
    if (s.kind === 7 || s.kind === 8) directive = task
    if (s.kind === 13) directive = 'Gold saves 43 m'
    if (s.kind === 11) directive = 'Swap to ' + (s.parcel === 1 ? 'gold' : 'blue')
    if (s.kind === 0) directive = cargo || 'Fly through'
    if (!sim.steps && !sim.playback) directive = 'Aim to launch'
    else if (c.stops[i].dock) directive += ' · Checkpoint'
    label('postOrder', directive)
    $('postOrder').dataset.cue =
      s.kind === 2 ? 'power' : s.kind === 3 ? 'quiet' : s.goal === 2 ? 'gold' : 'normal'
    label('postBlue', s.cut ? 'G · Blue' : 'G · Aim')
    $('postBlue').setAttribute('aria-pressed', String(focus && !s.aimingCut))
    if (s.cut) {
      label('shortcut', 'B · Gold')
      $('shortcut').setAttribute('aria-pressed', String(s.aimingCut))
    }
    $('stage').dataset.fork = String(s.cut)
    $('routeHelp').hidden = true
    label('sector', (sim.playback ? 'Replay ' : '') + 'Express ' + pad(c.id) + ' / 50')
    label('zone', c.name)
    label('gateN', pad(i + 1) + ' / ' + pad(c.stops.length))
    label('mult', cargo || '×' + s.multiplier)
  }
  function home() {
    label('postBadge', 'Campaign ' + pad(book.frontier()) + ' / 50')
  }
  return { ticket, update, home, keyboard, list, launch, resume: () => launch(book.frontier()) }
}
