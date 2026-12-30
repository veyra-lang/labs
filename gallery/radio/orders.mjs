import { minutes } from './plotter.mjs'

const gears = ['Wait', 'Cruise', 'Full']
const scenarios = [
  'A trawler turns east. Find the new course before the fog rolls in.',
  'A vessel heads away from port. Make up time on the final leg.',
  'The skipper doubles back. Every drop of fuel counts.',
  'Fog is closing fast. Check the throttle on both legs.',
]
export function orders(app, files, init, sync) {
  const { e, get, $, extra } = app
  const tab = document.createElement('button')
  tab.id = 'orders'
  tab.type = 'button'
  tab.setAttribute('aria-keyshortcuts', 'O')
  extra.append(tab)
  const panel = document.createElement('dialog')
  panel.id = 'ordersPanel'
  panel.setAttribute('aria-labelledby', 'ordersTitle')
  panel.innerHTML = `<div class="orderHeading"><h2 id="ordersTitle"></h2><button id="leaveOrders">Close</button></div>
    <p id="ordersBrief"></p>
    <div id="engineTelegraph">
      <div id="ordersForecast"></div>
      <fieldset id="legStart"><legend>Leave on report II</legend><div></div></fieldset>
      <fieldset id="legEnd"><legend>After the turn · report III</legend><div></div></fieldset>
      <p>Full speed burns 55% more per minute. Wait in port to save fuel, or sail early to beat the fog.</p>
      <p role="status" id="ordersResult"></p>
      <button id="replot">Rewind to report II</button>
      <fieldset id="seaSpeed"><legend>Playback speed</legend><div></div></fieldset>
    </div>
    <div id="watchList"></div>`
  document.body.append(panel)
  panel.addEventListener('keydown', ev => ev.stopPropagation())
  const choices = []
  function button(group, id, text, run) {
    const b = document.createElement('button')
    b.type = 'button'
    b.id = id
    b.textContent = text
    b.onclick = run
    group.append(b)
    return b
  }
  for (const leg of [0, 1]) {
    for (let gear = leg; gear <= 2; gear++) {
      const group = $(leg ? 'legEnd' : 'legStart').querySelector('div')
      const b = button(group, 'gear-' + leg + '-' + gear, gears[gear], () => {
        if (e.order(leg, gear)) {
          sync()
          refresh()
        }
      })
      choices.push({ b, leg, gear })
    }
  }
  for (const rate of [1, 2, 4]) {
    const b = button($('seaSpeed').querySelector('div'), 'play-' + rate, rate + '×', () => {
      if (e.playback(rate)) {
        sync()
        refresh()
      }
    })
    choices.push({ b, leg: 2, gear: rate })
  }
  for (const [index, name] of files.slice(5).entries()) {
    const b = button($('watchList'), 'watch-' + index, name, () => {
      panel.close()
      init(index + 5)
    })
    const note = document.createElement('small')
    note.textContent = scenarios[index]
    b.append(note)
  }
  $('leaveOrders').onclick = () => panel.close()
  $('replot').onclick = () => {
    if (!e.rewindCourse()) return
    sync()
    refresh()
    $('gear-0-0').focus()
  }
  function refresh() {
    const turning = !!get('turning'),
      file = get('file'),
      report = get('report')
    const frozen = e.ended(),
      sailing = get('sailing')
    $('ordersTitle').textContent = turning ? files[file] + ' · Orders' : 'Course changes'
    $('ordersBrief').textContent = turning
      ? scenarios[file - 5]
      : 'Four harder cases. Take a third radio fix after a vessel changes course. Plan both legs of your rescue.'
    $('engineTelegraph').hidden = !turning
    $('watchList').hidden = turning
    if (!turning) return
    const saved = get('firstBurn')
    $('ordersForecast').textContent =
      'Fog in ' +
      minutes(get('fog') - (report >= 3 ? 3 : 0)) +
      ' · Fuel ' +
      (get('fuel') - saved).toFixed(2)
    for (const { b, leg, gear } of choices) {
      const on = get(['departure', 'finishGear', 'rate'][leg]) === gear
      b.setAttribute('aria-pressed', String(on))
      b.disabled = !!(frozen || (leg !== 2 && sailing) || (leg === 0 && report >= 3))
    }
    $('replot').hidden = report !== 4 || !!(sailing || frozen)
    const result = $('ordersResult')
    const risk = e.shortfall()
    result.classList.toggle('bad', risk !== 0)
    result.textContent = frozen
      ? get('rescued')
        ? 'Rescue complete.'
        : 'This watch has ended.'
      : sailing
        ? 'Under way. Playback speed changes only the animation.'
        : report === 4
          ? (risk === 1
              ? 'Not enough fuel. '
              : risk === 2
                ? 'Too late for the fog. '
                : 'Within range. ') +
            'At this speed you need ' +
            minutes(get('meeting')) +
            ' and ' +
            (e.demand(get('meeting')) - saved).toFixed(2) +
            ' fuel.'
          : report === 3
            ? 'The first leg is underway. Collect all three new bearings.'
            : get('rewinds')
              ? 'Change the first leg. The third report is on file.'
              : 'The third report arrives three minutes after the second.'
  }
  function open() {
    refresh()
    panel.showModal()
    panel.scrollTop = 0
    app.keys.clear()
  }
  tab.onclick = open
  return {
    open,
    get active() {
      return panel.open
    },
    close() {
      if (panel.open) panel.close()
    },
    update() {
      tab.textContent = get('turning')
        ? 'Orders · ' + gears[get(get('report') >= 3 ? 'finishGear' : 'departure')]
        : 'Course changes'
      tab.title = get('turning')
        ? 'Cutter orders and playback speed (O)'
        : 'Four cases with a third report (O)'
    },
    position(x, y, size) {
      tab.style.left = x + size * 0.044 + 'px'
      tab.style.top = y + size * 0.044 + 'px'
      tab.style.maxWidth = size * 0.49 + 'px'
    },
  }
}
