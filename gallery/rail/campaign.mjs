import { campaignBook } from '../campaign-map.mjs'
import { campaignYard, liveries } from './campaign-yard.mjs'
import { places, names, districts, stories } from './districts.mjs'

const number = i => String(i + 1).padStart(2, '0')
const clock = n => String(n).padStart(2, '0')
const clamp = (x, a, b) => Math.max(a, Math.min(x, b))

export function nightMail(app) {
  document.body.classList.add('homeward')
  const { e, a, get, $, extra, bar } = app
  extra.innerHTML = `<div id="landmarks"></div>
  <div id="railTop">
    <button id="routeBook" aria-label="Choose a campaign shift"><span id="routeNo"></span><b id="routeName"></b></button>
    <div id="railGoal"><b id="dispatchGoal"></b><span id="storyLine"></span></div>
    <button id="showRoster" aria-label="Open departures and line notices"><strong id="railClock"></strong><small>Timetable ↗</small></button>
  </div>
  <div id="redSignal" role="status" hidden><small id="resultTag"></small><b id="resultTitle"></b><span id="resultNote"></span><button id="resultNext"></button></div>`
  bar.innerHTML = `<section id="controlDesk">
  <div id="tripRack" role="group" aria-label="Select a service"></div>
  <div id="deskActions">
   <button id="workingTrain" aria-label="Compare paths and departure times"><b id="selectedTrip"></b><small id="selectedTime"></small></button>
   <div id="railRoute" class="railControl"><button id="routeEarlier" aria-label="Previous path">‹</button><button id="routeLater" aria-label="Next path"><small id="pathIndex"></small><b id="pathName"></b></button><button id="nextPath" aria-label="Cycle forward through paths">›</button></div>
   <div id="railWait" class="railControl"><button id="leaveEarlier" aria-label="Decrease hold">−</button><span><small>Hold</small><b id="holdCount"></b></span><button id="leaveLater" aria-label="Increase hold">+</button></div>
   <button id="dispatchRun" class="railGo"></button>
  </div>
  <div id="railFooter"><button id="replanNow" hidden>Replan</button><button id="hintLine">Hint</button><button id="forecast" aria-live="polite"></button><button id="railSpeed" aria-label="Change playback speed">1×</button></div>
  <label id="timebar"><span id="clockTag">Preview</span><input id="railScrub" type="range" min="0" max="1200" value="60" step="1" aria-label="Preview timetable"/><output id="slotRange"></output></label>
  </section>`
  const choice = document.createElement('dialog')
  choice.id = 'pathList'
  choice.innerHTML =
    '<header><b id="pickTrip"></b><button id="finishList">Done</button></header><p>Choose an arrival time. Each column holds this train a little longer.</p><div id="pathGrid"></div><small>✓ All clear · ○ Other trains conflict · ! This choice conflicts. Future repair reports can change the forecast.</small>'
  choice.addEventListener('keydown', ev => ev.stopPropagation())
  document.body.append(choice)
  const report = document.createElement('dialog')
  report.id = 'departures'
  report.innerHTML = `<div><h2>Timetable</h2><button id="closeDepartures">Done</button></div><p id="railBrief"></p><ol id="news"></ol><div id="fullRoster"></div><details><summary>How to dispatch</summary><p>Each tick is one minute on this timetable. A block can carry one train at a time. Two trains cannot reach the same junction at once. The thin yellow line marks the selected route. Red marks a conflict.</p><p>Tap a service, change its path or delay its release. A loop uses a parallel track and costs one extra minute. A 2t sign marks a slower block. If a repair crew occupies a line, wait until the end of its notice or go around it.</p><p>Transfer groups need time to reach their next platform. During an incident the clock stops. Edit services still at the depot or replan the whole shift.</p><p>Use 1–7 to select, ← → for a path, ↑ ↓ to hold, H for a hint and Space to run or pause.</p></details>`
  document.body.append(report)
  report.addEventListener('keydown', ev => ev.stopPropagation())
  const schedule = campaignBook(app, {
    chapters: districts,
    titles: names,
    noun: 'Shift',
    stamps: 'shifts complete',
    open,
  })
  const yard = campaignYard(app, $('landmarks'), select)
  const tags = Array.from({ length: 7 }, (_, i) => {
    const chip = document.createElement('button')
    chip.className = 'tripChip'
    chip.id = 'service' + i
    chip.style.setProperty('--coat', liveries[i])
    chip.innerHTML = '<i>' + number(i) + '</i><span></span><small></small>'
    chip.onclick = () => select(i)
    $('tripRack').append(chip)
    return chip
  })
  let focus = 0,
    speed = 0,
    carry = 0,
    halted = false,
    tip = '',
    ended = false
  const multipliers = [1, 2, 4, 8, 0.5]
  const read = (name, i) => a['homeTask.' + name][i]
  const step = () => get('homeStage')
  const count = () => get('homeCount')
  const towns = () => places[get('homeArea')]
  const distance = () => Math.floor(get('homeTick') / 60)
  const pair = i => towns()[read('origin', i)] + ' → ' + towns()[read('goal', i)]
  const stamp = () =>
    Array.from({ length: count() }, (_, i) => [read('choice', i), read('wait', i)])
  function open(id, draft) {
    const saved = draft?.rows ?? draft
    e.homeOpen(id)
    halted = false
    ended = false
    tip = ''
    carry = 0
    if (Array.isArray(saved) && saved.length === count()) {
      for (const [i, v] of saved.entries())
        if (
          Array.isArray(v) &&
          v.length === 2 &&
          v.every(x => Number.isSafeInteger(x) && x >= 0 && x <= 31)
        )
          e.homePlan(i, v[0], v[1])
    }
    focus =
      Number.isInteger(draft?.selected) && draft.selected >= 0 && draft.selected < count()
        ? draft.selected
        : Math.max(0, get('homeConflict'))
    e.homePreview(72)
    yard.build(towns())
    document.body.dataset.region = String(get('homeArea'))
    $('routeNo').textContent = schedule.label + ' ▾'
    $('routeName').textContent = schedule.title
    $('storyLine').textContent = stories[id - 1]
    $('tripRack').style.setProperty('--cars', count())
    sync()
  }
  function pathName(i, choice = read('choice', i)) {
    const k = 32 * i + choice
    const code = a['homeRoute.routeMask'][k],
      spur = a['homeRoute.siding'][k]
    const span = []
    for (let j = 0; j < 5; j++) if (code & (1 << j)) span.push(String.fromCharCode(65 + j))
    if (read('origin', i) >= 2) span.reverse()
    const via = span.length ? 'Via ' + span.join(' · ') : 'Direct'
    return spur < 0 ? via : via + ' + L' + (spur - 1)
  }
  function incoming(i) {
    const from = read('link', i)
    if (from < 0) return ''
    return (
      read('group', i) +
      ' from ' +
      number(from) +
      ' ready at ' +
      clock(read('arrival', from) + read('walk', i))
    )
  }
  function reason(i) {
    const tag = number(i),
      buddy = read('partner', i),
      time = clock(read('at', i))
    switch (read('warning', i)) {
      case 1:
        return (
          tag +
          ' arrives ' +
          clock(read('arrival', i)) +
          ', due by ' +
          time +
          '. Find a shorter path.'
        )
      case 2:
        return incoming(i) + '. Hold ' + tag + ' or speed up ' + number(buddy) + '.'
      case 3:
        return tag + ' meets a closure at ' + time + '. Use a loop or wait.'
      case 4:
        return tag + ' and ' + number(buddy) + ' share a block at ' + time + '. Change a path.'
      case 5:
        return (
          tag +
          ' and ' +
          number(buddy) +
          ' meet at ' +
          time +
          (get('homeMaxWait') === 0 ? '. Change ' + tag + '’s path.' : '. Change path or hold.')
        )
      default:
        return ''
    }
  }
  function forecast() {
    if (step() === 1)
      return halted
        ? 'Paused. Resume or replan.'
        : 'On the move · ' + get('homeWaiting') + ' changing trains'
    if (step() === 2) return 'All services arrived on time.'
    const bad = get('homeConflict')
    if (tip) return tip
    if (schedule.current === 1 && bad >= 0 && focus === 1)
      return '02 meets 01. Tap › to send 02 via E and A.'
    if (step() === 3)
      return 'New closure. ' + (bad < 0 ? 'All routes still clear. Continue.' : reason(bad))
    if (bad >= 0) return reason(read('warning', focus) ? focus : bad)
    return get('homeNotice') && !get('homeRevised')
      ? 'Clear for now. Listen for a track report.'
      : 'All clear. Dispatch when ready.'
  }
  function select(i) {
    if (i < 0 || i >= count()) return
    focus = i
    tip = ''
    sync()
  }
  function edit(route, hold) {
    if (e.homePlan(focus, route, hold)) {
      schedule.save({ rows: stamp(), selected: focus })
      tip = ''
      sync()
    }
  }
  function cycle(s) {
    const n = read('total', focus)
    edit((read('choice', focus) + s + n) % n, read('wait', focus))
  }
  function wait(s) {
    edit(read('choice', focus), read('wait', focus) + s)
  }
  let stopped = false
  function showHint() {
    if (get('homeStage') === 0) schedule.slip()
    if (step() === 1 || step() === -1) {
      rewind()
      return
    }
    if (step() === 2) {
      schedule.map()
      return
    }
    const i = e.homeSuggest()
    if (i >= 0) {
      focus = i
      const choice = read('hintRoute', i),
        hold = read('hintHold', i)
      tip = 'Try ' + number(i) + ' · ' + pathName(i, choice) + ' · hold +' + hold + '.'
    } else if (i === -2) {
      tip = 'Earlier trains lock the route. Replan from the start.'
    } else tip = 'All clear. Ready to dispatch.'
    sync()
  }
  function sync() {
    const phase = step(),
      issue = get('homeConflict'),
      moving = phase === 1
    const can = e.homeCanEdit(focus),
      n = read('total', focus),
      hold = read('wait', focus)
    $('dispatchGoal').textContent =
      schedule.chapter + ' · Home ' + get('homeArrived') + ' / ' + get('homePassengers')
    $('railClock').textContent = clock(distance()) + ' : ' + clock(get('homeFinish'))
    $('railScrub').max = get('homeFinish') * 60
    $('railScrub').value = get('homeTick')
    $('railScrub').disabled = phase !== 0
    $('clockTag').textContent = phase === 0 ? 'Preview' : 'Clock'
    $('slotRange').textContent = distance() + ' / ' + get('homeFinish')
    $('railSpeed').textContent = multipliers[speed] + '×'
    for (const [i, chip] of tags.entries()) {
      chip.hidden = i >= count()
      if (chip.hidden) continue
      const home =
        (phase === 1 || phase === 2 || phase === 3) && get('homeTick') >= 60 * read('arrival', i)
      const fault = read('warning', i) > 0
      chip.setAttribute('aria-pressed', String(i === focus))
      chip.classList.toggle('trouble', fault)
      chip.classList.toggle('arrived', home)
      chip.children[1].textContent = pair(i)
      chip.children[2].textContent = home ? '✓' : fault ? '!' : clock(read('depart', i))
      chip.title = pair(i) + ' · ' + pathName(i) + ' · ' + (reason(i) || incoming(i) || 'Clear')
      chip.setAttribute('aria-label', 'Train ' + number(i) + ' · ' + chip.title)
    }
    $('selectedTrip').textContent = number(focus) + ' · ' + pair(focus)
    $('selectedTime').textContent =
      clock(read('depart', focus)) +
      ' → ' +
      clock(read('arrival', focus)) +
      ' · due ' +
      clock(read('due', focus))
    $('workingTrain').disabled = !can
    $('pathName').textContent = pathName(focus)
    $('pathIndex').textContent = 'Path ' + (read('choice', focus) + 1) + ' / ' + n
    $('holdCount').textContent = '+' + hold
    for (const name of ['routeEarlier', 'routeLater', 'nextPath'])
      $(name).disabled = !can || n === 1
    $('leaveEarlier').disabled =
      !can || hold === 0 || (phase === 3 && read('depart', focus) <= distance())
    $('leaveLater').disabled = !can || hold === get('homeMaxWait')
    $('railWait').hidden = get('homeMaxWait') === 0
    $('deskActions').classList.toggle('simple', get('homeMaxWait') === 0)
    $('replanNow').hidden = phase !== 3
    $('hintLine').textContent = moving || phase === -1 ? 'Replan' : phase === 2 ? 'Map' : 'Hint'
    $('forecast').textContent = forecast()
    $('forecast').classList.toggle('warn', issue >= 0 && !tip)
    $('forecast').title = 'Read timetable and notices'
    $('dispatchRun').textContent = moving
      ? halted
        ? 'Resume'
        : 'Pause'
      : phase === 3
        ? 'Continue'
        : phase === 2
          ? 'Next'
          : phase === -1
            ? 'Replan'
            : 'Dispatch'
    $('redSignal').hidden = phase !== -1 && phase !== 2
    if (phase === -1 && !stopped) schedule.slip()
    stopped = phase === -1
    if (phase === -1) {
      $('resultTag').textContent = 'Signal held · ' + clock(get('homeTime'))
      $('resultTitle').textContent = 'Dispatch halted'
      $('resultNote').textContent = reason(issue)
      $('resultNext').textContent = 'Replan shift'
    } else if (phase === 2) {
      if (!ended) {
        ended = true
        schedule.finish()
      }
      $('resultTag').textContent = schedule.practice
        ? 'Practice · no stamp'
        : schedule.label + ' · complete'
      $('resultTitle').textContent = get('homeArrived') + ' passengers home'
      $('resultNote').textContent =
        (get('homeConnected') ? get('homeConnected') + ' made their connections. ' : '') +
        (schedule.saved ? 'Every train arrived by its deadline.' : 'Stamps stay in this tab.')
      $('resultNext').textContent = schedule.current === 50 ? 'See the network' : 'Next shift'
    }
    $('timebar').classList.toggle('running', moving)
    yard.route(focus)
  }
  function rewind() {
    e.homeRewind()
    e.homePreview(72)
    halted = false
    tip = ''
    carry = 0
    focus = Math.max(0, get('homeConflict'))
    sync()
  }
  function action() {
    tip = ''
    if (step() === -1) rewind()
    else if (step() === 1) halted = !halted
    else if (step() === 2) {
      schedule.next()
      return
    } else {
      halted = false
      e.homeDepart()
      carry = 0
    }
    sync()
  }
  function timetable() {
    const roster = $('fullRoster'),
      notes = $('news')
    $('railBrief').textContent =
      stories[schedule.current - 1] +
      ' Get all ' +
      get('homePassengers') +
      ' passengers home on time.'
    roster.replaceChildren()
    notes.replaceChildren()
    const item = str => {
      const row = document.createElement('li')
      row.textContent = str
      notes.append(row)
    }
    for (let k = 0; k < e.homePublished(); k++) {
      const edge = a['homeClosure.edge'][k]
      item(
        'Closed ' +
          clock(a['homeClosure.start'][k]) +
          '–' +
          clock(a['homeClosure.end'][k]) +
          ': ' +
          edgeName(edge) +
          '.',
      )
    }
    if (get('homeNotice') && !get('homeRevised'))
      item('At ' + clock(get('homeNotice')) + ' an inspector will radio a closure.')
    if (get('homeSlow') >= 0) item(edgeName(get('homeSlow')) + ' takes two minutes.')
    for (let i = 0; i < count(); i++) {
      const row = document.createElement('button')
      row.classList.toggle('trouble', !!read('warning', i))
      const primary = document.createElement('b'),
        detail = document.createElement('small')
      primary.textContent =
        number(i) +
        '  ' +
        pair(i) +
        ' · ' +
        clock(read('depart', i)) +
        ' → ' +
        clock(read('arrival', i)) +
        ' / ' +
        clock(read('due', i))
      detail.textContent =
        pathName(i) +
        ' · ' +
        read('load', i) +
        ' passengers' +
        (incoming(i) ? ' · ' + incoming(i) : '') +
        (reason(i) ? ' · ' + reason(i) : '')
      row.append(primary, detail)
      row.onclick = () => {
        report.close()
        select(i)
      }
      roster.append(row)
    }
    if (step() === 3) {
      const redo = document.createElement('button')
      redo.textContent = 'Replan all services from the start'
      redo.onclick = () => {
        report.close()
        rewind()
      }
      roster.append(redo)
    }
    report.showModal()
  }
  function edgeName(id) {
    if (id >= 17) return 'loop L' + (id - 16)
    if (id >= 12) return 'crossing ' + String.fromCharCode(65 + id - 12)
    return towns()[id % 2] + ' line, section ' + (1 + Math.floor(id / 2))
  }
  $('finishList').onclick = () => choice.close()
  $('workingTrain').onclick = () => {
    if (!e.homeCanEdit(focus)) return
    const list = $('pathGrid'),
      mx = get('homeMaxWait')
    $('pickTrip').textContent =
      number(focus) + ' · ' + pair(focus) + ' · due ' + clock(read('due', focus))
    list.style.setProperty('--holds', mx + 1)
    list.replaceChildren()
    const label = title => {
      const tag = document.createElement('span')
      tag.textContent = title
      list.append(tag)
    }
    label('Path')
    for (let w = 0; w <= mx; w++) label('+' + w)
    const details = [
      'All clear',
      'Late',
      'Transfer missed',
      'Closed',
      'Occupied block',
      'Shared platform',
      'Other services conflict',
    ]
    for (let r = 0; r < read('total', focus); r++) {
      label(pathName(focus, r))
      for (let w = 0; w <= mx; w++) {
        const cell = document.createElement('button')
        const verdict = e.homeAssess(focus, r, w)
        cell.disabled = verdict < 0
        cell.dataset.kind = verdict === 0 ? 'ok' : verdict === 6 ? 'other' : 'bad'
        const time = clock(read('release', focus) + w + a['homeRoute.duration'][focus * 32 + r])
        cell.textContent =
          verdict < 0 ? '—' : (verdict === 0 ? '✓ ' : verdict === 6 ? '○ ' : '! ') + time
        cell.title = details[verdict] ?? 'Too early'
        cell.id = 'apply-' + r + '-' + w
        cell.setAttribute(
          'aria-label',
          pathName(focus, r) + ', hold ' + w + ', arrive ' + time + ' · ' + cell.title,
        )
        cell.setAttribute(
          'aria-pressed',
          String(r === read('choice', focus) && w === read('wait', focus)),
        )
        cell.onclick = () => {
          choice.close()
          edit(r, w)
        }
        list.append(cell)
      }
    }
    choice.showModal()
  }
  $('routeBook').onclick = () => schedule.map()
  $('resultNext').onclick = action
  $('dispatchRun').onclick = action
  $('replanNow').onclick = rewind
  $('hintLine').onclick = showHint
  $('showRoster').onclick = $('forecast').onclick = timetable
  $('closeDepartures').onclick = () => report.close()
  $('routeEarlier').onclick = () => cycle(-1)
  $('nextPath').onclick = $('routeLater').onclick = () => cycle(1)
  $('leaveEarlier').onclick = () => wait(-1)
  $('leaveLater').onclick = () => wait(1)
  $('railSpeed').onclick = () => {
    speed = (speed + 1) % multipliers.length
    sync()
  }
  $('railScrub').oninput = () => {
    e.homePreview(+$('railScrub').value)
    sync()
  }
  function update(dt) {
    if (step() !== 1 || halted || schedule.shown || report.open || choice.open) return
    carry += dt * 60 * multipliers[speed]
    const ticks = Math.floor(carry)
    if (!ticks) return
    carry -= ticks
    const old = distance()
    const phase = e.homeStep(ticks)
    if (phase !== 1 || old !== distance()) {
      if (phase === 3) focus = get('homeConflict') >= 0 ? get('homeConflict') : 0
      sync()
    } else $('railScrub').value = get('homeTick')
  }
  function reset() {
    if (schedule.shown || report.open || choice.open) return
    schedule.save(null)
    open(schedule.current, null)
  }
  function key(code, ev) {
    if (schedule.shown || report.open || choice.open) return
    if (code === 'Space' && ev.target.closest('button')) {
      ev.target.click()
      return
    }
    if (code === 'Space') action()
    else if (code === 'KeyH') showHint()
    else if (code === 'KeyM') schedule.map()
    else if (code === 'ArrowLeft') cycle(-1)
    else if (code === 'ArrowRight') cycle(1)
    else if (code === 'ArrowUp') wait(1)
    else if (code === 'ArrowDown') wait(-1)
    else if (/^Digit[1-7]$/.test(code)) select(+code.at(-1) - 1)
  }
  schedule.start()
  return {
    update,
    draw: yard.draw,
    resize: yard.resize,
    reset,
    key,
    pause(on) {
      bar.inert = extra.inert = on
    },
  }
}
