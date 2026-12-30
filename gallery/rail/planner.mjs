import { colors } from './models.mjs'

const number = n => String(n + 1).padStart(2, '0')
const seconds = n => Number(n.toFixed(1)) + 's'

// The dispatcher reads the same reservation table as the actual train.
// A click records a command, so the timeline survives save and replay.
export function worksDesk(app, log, { tags, symbols, change, begin }) {
  const { e, a, get, $ } = app
  const town = i => symbols[i] + ' ' + tags[i]
  const dialog = document.createElement('dialog')
  dialog.id = 'worksDesk'
  dialog.setAttribute('aria-labelledby', 'worksTitle')
  dialog.innerHTML = `<div class="railHead">
      <h2 id="worksTitle">Sky lifts</h2>
      <button id="leaveWorks" type="button">Back to trains</button>
    </div>
    <p id="worksReport" role="status"></p>
    <p>Choose where riders change to a cable car. Routes lock at the interchange.</p>
    <p class="worksKey"><b>Riders / seats</b> · <b>At lift → departure</b><br>Clock paused. Estimates exclude queues.</p>
    <div id="worksBoard"></div>
    <p id="worksResult" role="status"></p>`
  document.body.append(dialog)
  const button = document.createElement('button')
  button.id = 'worksButton'
  button.type = 'button'
  button.title = 'Open the sky lift timetable (P)'
  button.setAttribute('aria-keyshortcuts', 'P')
  button.onclick = () => {
    if (!log.night) begin()
    open()
  }
  $('leaveWorks').onclick = () => dialog.close()
  dialog.addEventListener('keydown', ev => ev.stopPropagation())
  const rows = []
  for (let n = 0; n < 3; n++) {
    const block = document.createElement('section')
    const heading = document.createElement('h3')
    block.append(heading)
    $('worksBoard').append(block)
    rows.push({ block, heading })
  }
  function draw() {
    const over = !!get('revised')
    $('worksTitle').textContent = get('level') === 4 ? 'Crosswind' : 'Sky lifts'
    $('worksReport').textContent = over
      ? 'Wind alert · New times and seats for trains 08–13.'
      : get('level') === 4
        ? 'Strong winds forecast. Expect an update.'
        : 'Three line closures · Five trains need connections.'
    $('worksReport').classList.toggle('alert', over)
    for (const [n, { block, heading }] of rows.entries()) {
      const target = a['works.town'][n]
      heading.textContent =
        town(target) +
        ' closed · trains ' +
        number(a['works.first'][n]) +
        '–' +
        number(a['works.last'][n])
      block.style.setProperty('--tone', colors[target])
      block.replaceChildren(heading)
    }
    const checks = new Set()
    for (let i = 0; i < get('diverted'); i++) {
      const train = a.relief[i],
        current = a['service.route'][train],
        zone = current >> 1
      const row = document.createElement('div')
      row.className = 'worksRow'
      const group = document.createElement('span')
      const free = !!e.canPlan(i)
      group.innerHTML = `<strong>№${number(train)}</strong><small>${a['service.demand'][train]} riders</small>`
      if (!free) group.innerHTML += '<small>Locked</small>'
      row.append(group)
      for (let side = 0; side < 2; side++) {
        const key = zone * 2 + side,
          chosen = current === key
        const base = town(a['lift.bay'][key]),
          seats = e.reservations(i, side)
        const capacity = a['lift.capacity'][key],
          leaves = a['lift.leaves'][key]
        const risk = e.warnings(i, side)
        const late = (risk & 2) !== 0,
          full = (risk & 1) !== 0
        if (chosen && risk) checks.add(key)
        const b = document.createElement('button')
        b.type = 'button'
        b.id = 'via-' + i + '-' + side
        b.disabled = !free
        b.setAttribute('aria-pressed', String(chosen))
        b.className = chosen && risk ? 'tight' : ''
        b.setAttribute(
          'aria-label',
          'Train ' +
            number(train) +
            ' via ' +
            base +
            ', ' +
            seats +
            ' of ' +
            capacity +
            ' seats, walk ends around ' +
            seconds(e.walkBy(i, side)) +
            ' and lift leaves at ' +
            seconds(leaves),
        )
        const timing = seconds(e.walkBy(i, side)) + ' → ' + seconds(leaves)
        const state = full ? 'Over capacity' : late ? 'Late walk' : ''
        b.innerHTML = `<span><b>${base}</b><strong>${seats}/${capacity}</strong></span>
          <small>${timing}</small>`
        if (chosen) {
          const mark = document.createElement('i')
          mark.textContent = state ? '!' : '✓'
          mark.setAttribute('aria-hidden', 'true')
          b.append(mark)
        }
        b.onclick = () => {
          if (chosen) return
          const scroll = dialog.scrollTop
          if (!log.command(32 << i)) return
          change()
          draw()
          $(b.id).focus({ preventScroll: true })
          dialog.scrollTop = scroll
        }
        row.append(b)
      }
      rows[zone].block.append(row)
    }
    const finished = get('phase') === 2 || get('phase') < 0
    $('worksResult').textContent = finished
      ? 'Lift passengers home ' + get('lifted') + ' · missed ' + get('stranded')
      : checks.size
        ? '! Check seats and departure times.'
        : 'The plan fits. Keep trains on time.'
  }
  function open() {
    if (!log.night || dialog.open) return
    draw()
    dialog.showModal()
    dialog.scrollTop = 0
    app.keys.clear()
  }
  return {
    button,
    open,
    get active() {
      return dialog.open
    },
    refresh(terminal) {
      button.hidden = !log.night && (terminal || get('phase') !== 0)
      button.textContent = log.night ? 'Plan' : 'Sky lifts'
      if (!log.night && dialog.open) dialog.close()
    },
  }
}
