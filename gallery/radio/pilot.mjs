import { campaignBook } from '../campaign-map.mjs'
import { chartDesk, cellName } from './watch-chart.mjs'
const chapters = [
  'Signal bay',
  'The drifting fleet',
  'Tidal passages',
  'A changing course',
  'Relief convoy',
]
const calls = [
  'The brass lamp',
  'A torn sail',
  'Blue skiff',
  'Quiet rock',
  'Lantern patrol',
  'Twice around',
  'On the shoals',
  'Amber beacon',
  'Fog bank',
  'Harbour lights',
  'Running free',
  'The drifting kite',
  'Eastward',
  'A broken mast',
  'Six gulls',
  'Trawler’s wake',
  'Far astern',
  'The short watch',
  'A line in grey',
  'Undertow',
  'Gatehouse',
  'The bell buoy',
  'Missed tide',
  'The long reef',
  'Old Narrows',
  'Low water',
  'Fogbound',
  'Needle channel',
  'The whistle',
  'Under the boom',
  'A third report',
  'Broken compass',
  'The far headland',
  'Lights to port',
  'Rudder repair',
  'Second heading',
  'A gust offshore',
  'The open hatch',
  'Winter current',
  'Another bearing',
  'Relief pilot',
  'The fog clinic',
  'Cracked anchor',
  'Halfway home',
  'The lee shore',
  'Signal red',
  'The surgeon',
  'Outer islands',
  'A light remains',
  'Home by dawn',
]
const faults = [
  '',
  'Choose the next square up, down, left or right.',
  'Land ahead. Go around the island.',
  'Tide closed. Wait or try another passage.',
  'Not enough fuel. Back up or return to port.',
  'End of this leg. Sail before plotting farther.',
  '',
  'Try again where all three bearings cross.',
]
const valid = k => Number.isInteger(k) && k >= 0 && k < 81
function locks(a) {
  return Array.from(a['station.decoded']).reduce((bits, on, i) => bits + (on << i), 0)
}
// Only replay measurements through the receiver and legal course orders.
// An interrupted sailing segment reopens as a marked course ready to sail.
export function restoreWatch(vm, id, data) {
  const { exports: e, arrays: a } = vm
  if (!e.radioOpen(id)) return false
  if (!data) return true
  const { fix, corrected, marks, path, sailed, tuned } = data
  if (
    !Array.isArray(path) ||
    path.length > e.watchEnd.value ||
    !path.every(valid) ||
    !Number.isInteger(sailed) ||
    sailed < 0 ||
    sailed > path.length ||
    !Number.isInteger(marks) ||
    marks < 0 ||
    marks > 7 ||
    !Number.isInteger(tuned) ||
    tuned < 400 ||
    tuned > 800 ||
    typeof corrected !== 'boolean' ||
    !Array.isArray(fix) ||
    fix.length > Number(corrected) + 1 ||
    fix.length < Number(corrected) ||
    !fix.every(valid)
  )
    return false
  function hear(bits) {
    for (let j = 0; j < 3; j++)
      if ((bits >> j) & 1 && !a['station.decoded'][j]) {
        if (!e.radioTune(j)) return false
        e.radioAdvance(1)
      }
    return locks(a) === bits
  }
  function sailUntil(end) {
    for (let i = e.watchMinute.value; i < end; i++) if (!e.radioCourse(path[i])) return false
    if (end > e.watchMinute.value) {
      if (!e.radioGo()) return false
      e.radioAdvance(20)
    }
    return e.watchMinute.value === end
  }
  if (corrected) {
    const t = e.watchTurn.value
    if (
      !t ||
      sailed < t ||
      !hear(7) ||
      !e.radioMark(fix[0]) ||
      !sailUntil(t) ||
      !e.watchCorrected.value
    )
      return false
  }
  if (!hear(marks)) return false
  if (e.watchPhase.value === 0) e.radioSelect(tuned)
  if (fix.length > Number(corrected)) {
    if (!e.radioMark(fix[+corrected]) || !sailUntil(sailed)) return false
    for (let i = sailed; i < path.length; i++) if (!e.radioCourse(path[i])) return false
  }
  return (
    e.watchPhase.value !== 4 && e.watchMinute.value === sailed && e.watchPlan.value === path.length
  )
}
export function coastGuard(app) {
  const { $, e, a, get, extra, bar } = app
  document.body.classList.add('seawatch')
  extra.innerHTML = `<div id="coastalDesk">
  <div id="seaGrid" role="group" aria-label="Rescue chart"></div>
  <div id="watchHead"><button id="pilotMap" aria-label="Choose a rescue"><small></small><b></b></button>
   <button id="pilotLegend" aria-label="Open chart key">Key</button></div>
  <div id="watchPanel">
   <div id="telegraph"><canvas id="watchScope"></canvas><div id="stationRow"></div></div>
   <div id="chartData"><div><small>Minute</small><b id="seaTime"></b></div><div><small>Fuel</small><b id="seaFuel"></b></div><div><small>Target</small><b id="seaTarget"></b></div></div>
   <div id="shipStrip"><b></b><small></small></div>
  </div>
  <p id="pilotTip" role="status"></p>
  </div>`
  bar.innerHTML = `<button id="pilotUndo">Back</button><button id="pilotWait">Wait</button><button id="pilotHelp">Hint</button><button id="pilotSpeed" aria-label="Playback speed">1×</button><button id="pilotGo">Scan all</button>`
  const guide = document.createElement('dialog')
  guide.id = 'pilotRule'
  guide.innerHTML = `<header><h2>Chart key</h2><button id="keyDone">Done</button></header>
 <p id="voyageRule"></p>
 <p>Click a carrier, tune on the green scope, or let Scan all acquire three bearings. Tap their intersection on the chart.</p>
 <p>The cutter is gold. A red star marks the target at the end of your course. Plot adjoining squares, then Sail. You can sail partway, adjust and sail again.</p>
 <ul><li>Move up, down, left or right. A move costs one minute and one fuel.</li><li>Tan islands block travel. Gold waves cost two fuel. Wait one minute for free.</li><li>Tide circles show extra minutes to wait. A tick means open on your next move.</li><li>Collect the red medical kit before a rescue. After a sudden turn tune C again and mark the new position.</li></ul>
 <p>Arrow keys plot a leg, W waits, Backspace undoes, H gives a hint and Space scans or sails.</p>`
  guide.addEventListener('keydown', ev => ev.stopPropagation())
  document.body.append(guide)
  const log = campaignBook(app, {
    chapters,
    titles: calls,
    noun: 'Rescue',
    stamps: 'ships safe',
    open,
  })
  const chart = chartDesk(app)
  const tiles = [],
    stations = [],
    rates = [1, 2, 4, 0.5]
  let speed = 0,
    tip = -1,
    note = '',
    stopped = false,
    won = false,
    marks = [],
    last = ''
  const phase = () => get('watchPhase')
  const now = () => get('watchMinute')
  const time = () => get('watchPlan')
  const head = () => a['voyage.cell'][time()]
  const allowance = () =>
    get('watchTurn') && !get('watchCorrected') ? get('watchTurn') : get('watchEnd')
  const tale = () =>
    log.chapter +
    ' · ' +
    log.title +
    '. ' +
    (get('watchTurn') ? 'A fresh report arrives at minute ' + get('watchTurn') + '. ' : '') +
    (get('watchKit') >= 0 ? 'Collect the kit at ' + cellName(get('watchKit')) + '. ' : '') +
    'Rescue by minute ' +
    get('watchEnd') +
    '.'
  function save() {
    if (phase() !== 4)
      log.save({
        fix: marks.slice(),
        corrected: !!get('watchCorrected'),
        marks: locks(a),
        path: Array.from(a['voyage.cell'].slice(1, time() + 1)),
        sailed: now(),
        tuned: get('khz'),
      })
  }
  function clear() {
    tip = -1
    note = ''
  }
  function open(n, saved) {
    clear()
    stopped = false
    won = false
    marks = []
    last = ''
    if (!restoreWatch(app.vm, n, saved)) {
      e.radioOpen(n)
    } else if (saved) marks = saved.fix.slice()
    $('pilotMap').firstElementChild.textContent = log.label + ' ▾'
    $('pilotMap').lastElementChild.textContent = log.title
    sync()
    if (app.px) resize()
  }
  function mark(k) {
    clear()
    if (phase() === 1) {
      if (e.radioMark(k)) marks.push(k)
    } else if (phase() === 2) e.radioCourse(k)
    if (phase() !== 4) save()
    sync()
  }
  function tune(k) {
    if (e.radioTune(k)) {
      clear()
      save()
      sync()
    }
  }
  for (let k = 0; k < 81; k++) {
    const b = document.createElement('button')
    b.id = 'sea-' + cellName(k)
    b.setAttribute('aria-label', cellName(k))
    b.onclick = () => mark(k)
    tiles.push(b)
    $('seaGrid').append(b)
  }
  for (let k = 0; k < 3; k++) {
    const b = document.createElement('button')
    b.id = 'channel-' + k
    b.onclick = () => tune(k)
    $('stationRow').append(b)
    stations.push(b)
  }
  $('watchScope').onpointerdown = ev => {
    const box = $('watchScope').getBoundingClientRect()
    if (e.radioSelect(Math.round(400 + (400 * (ev.clientX - box.left)) / box.width))) {
      clear()
      sync()
    }
  }
  $('pilotMap').onclick = () => log.map()
  $('pilotLegend').onclick = () => {
    $('voyageRule').textContent = tale()
    guide.showModal()
  }
  $('keyDone').onclick = () => guide.close()
  function hint() {
    const p = phase()
    if (p === 0) {
      e.radioScan()
      sync()
      return
    }
    log.slip()
    tip = e.radioGuide()
    note =
      tip < 0
        ? tip === -2
          ? 'Sail to the end of this leg.'
          : 'No rescue on this course. Undo or go to port.'
        : p === 1
          ? 'The bearings cross at ' + cellName(tip) + '.'
          : tip === head()
            ? 'Wait here for one minute.'
            : 'Try ' + cellName(tip) + ' on the next step.'
    sync()
  }
  function back() {
    clear()
    if (phase() === 2 && time() > now()) e.radioBack()
    else if (phase() === 2 || phase() < 0) {
      e.radioReturn()
      if (!get('watchMarked')) marks = []
    }
    save()
    sync()
  }
  function go() {
    clear()
    const p = phase()
    if (p === 4) {
      log.next()
      return
    }
    if (p === 0) e.radioScan()
    if (p === 1) {
      hint()
      return
    }
    if (p === 2) e.radioGo()
    if (p === 3) stopped = !stopped
    if (p < 0) {
      back()
      return
    }
    sync()
  }
  function caption() {
    const p = phase()
    if (note) return note
    if (get('watchError')) return faults[get('watchError')]
    if (p === 0)
      return get('watchCorrected')
        ? 'Course changed. Tune C for the new crossing.'
        : get('watchSearch')
          ? 'Hold the signal. Three lights make a fix.'
          : 'Tune A, B and C or press Scan all.'
    if (p === 1) return 'Tap the square where all three bearings meet.'
    if (p === 3)
      return stopped
        ? 'Voyage paused. Resume when ready.'
        : 'Under way · ' + cellName(a['voyage.cell'][now()]) + ' to ' + cellName(head())
    if (p === 4)
      return log.practice
        ? 'Crew rescued in practice. No stamp needed.'
        : 'Crew rescued. Every sailor accounted for.'
    if (p < 0) return 'Fog closed in. Return to port and try again.'
    if (time() === allowance() && !get('watchCorrected') && get('watchTurn'))
      return 'Sail this leg, then listen for a new heading.'
    if (head() === e.watchPlot(time()) && a['voyage.kit'][time()])
      return 'On target. Sail now to bring the crew home.'
    if (time() === allowance()) return 'End of watch. Try a shorter course or go back.'
    if (get('watchKit') >= 0 && !a['voyage.kit'][time()])
      return (
        'Collect medical supplies at ' + cellName(get('watchKit')) + ' before you meet the ship.'
      )
    if (log.current === 1 && !time()) return 'Plot north from D7. Tap D6, D5, D4 and D3.'
    return 'Tap an adjacent square. Meet the star by minute ' + get('watchEnd') + '.'
  }
  let astray = false
  function sync() {
    const p = phase(),
      at = p === 3 ? now() : time()
    if (p === -1 && !astray) log.slip()
    astray = p === -1
    if (p === 4 && !won) {
      won = true
      log.finish()
    }
    const show = String(p === 0)
    const changed = $('coastalDesk').dataset.tune !== show
    $('coastalDesk').dataset.tune = show
    if (changed && app.px && p === 0) chart.measure()
    $('seaTime').textContent = at + ' / ' + get('watchEnd')
    $('seaFuel').textContent = String(get('watchFuel') - a['voyage.spent'][at])
    $('seaTarget').textContent = p === 4 ? 'Safe' : cellName(e.watchPlot(at))
    $('pilotTip').textContent = caption()
    $('pilotSpeed').textContent = rates[speed] + '×'
    $('pilotUndo').disabled = (p !== 2 && p !== -1) || !time()
    $('pilotUndo').textContent = time() > now() ? 'Back' : 'Port'
    $('pilotWait').disabled = p !== 2 || time() >= allowance()
    $('pilotHelp').disabled = p < 0 || p >= 3
    $('pilotGo').disabled = p === 2 && time() === now()
    $('pilotGo').textContent =
      p < 0
        ? 'Return'
        : p === 0
          ? get('watchSearch')
            ? 'Scanning…'
            : 'Scan all'
          : p === 1
            ? 'Show fix'
            : p === 2
              ? 'Sail'
              : p === 3
                ? stopped
                  ? 'Resume'
                  : 'Pause'
                : log.current === 50
                  ? 'Map'
                  : 'Next rescue'
    const [main, sub] = $('shipStrip').children
    main.textContent =
      p === 0
        ? get('khz') === 400
          ? 'Maritime band'
          : get('khz') + ' kHz'
        : p === 1
          ? 'Mark the fix'
          : p === 4
            ? 'All aboard'
            : get('watchCorrected')
              ? 'New heading'
              : get('watchKit') >= 0
                ? a['voyage.kit'][at]
                  ? 'Kit aboard'
                  : 'Medical run'
                : get('watchTurn')
                  ? 'Report at ' + get('watchTurn')
                  : 'Rescue launch'
    sub.textContent =
      p === 0
        ? get('bearings') + ' / 3 signals'
        : p === 1
          ? 'A · B · C'
          : p === 4
            ? 'Safe at ' + at
            : get('watchPrevious') === get('watchFix')
              ? 'Stationary'
              : 'Moves every ' + get('watchStride') + ' min'
    stations.forEach((b, k) => {
      b.disabled = !!a['station.decoded'][k]
      b.textContent = String.fromCharCode(65 + k) + '  ' + (b.disabled ? '✓' : a['station.khz'][k])
      b.style.setProperty('--lock', Math.round(100 * a['station.lock'][k]) + '%')
    })
    for (const [k, b] of tiles.entries()) {
      b.disabled = p !== 1 && p !== 2
      b.setAttribute(
        'aria-label',
        cellName(k) +
          (a.sea[k] === 1
            ? ' · island'
            : a.sea[k] === 2
              ? ' · high fuel'
              : a.sea[k] >= 3
                ? ' · tide'
                : '') +
          (k === head() ? ' · boat' : ''),
      )
    }
  }
  $('pilotUndo').onclick = back
  $('pilotWait').onclick = () => mark(head())
  $('pilotHelp').onclick = hint
  $('pilotGo').onclick = go
  $('pilotSpeed').onclick = () => {
    speed = (speed + 1) % rates.length
    sync()
  }
  function update(dt) {
    if (stopped || guide.open || log.shown || ![0, 3].includes(phase())) return
    const old = phase(),
      before = get('bearings')
    e.radioAdvance(dt * rates[speed])
    if (phase() !== old || get('bearings') !== before) {
      clear()
      save()
    }
    const sig = [
      phase(),
      get('bearings'),
      get('khz'),
      Math.round(16 * get('power')),
      now(),
      Math.floor(get('tick') * 12),
    ].join('/')
    if (sig !== last) {
      last = sig
      sync()
    }
  }
  function resize() {
    const { px, py } = app,
      phone = (px < 620 && py > px * 0.84) || py > px
    const side = Math.min(315, Math.max(201, px * 0.266))
    const s = Math.floor(
      Math.min(750, phone ? Math.min(px - 13, py - 184) : Math.min(py - 25, px - side - 55)) *
        0.843,
    )
    const section = $('coastalDesk')
    section.classList.toggle('stacked', phone)
    section.classList.toggle('tiny', py < 470)
    section.style.setProperty('--chart', s + 'px')
    section.style.setProperty('--shelf', side + 'px')
    section.style.setProperty('--width', Math.min(px - 10, 570) + 'px')
    chart.measure()
  }
  log.start()
  return {
    update,
    resize,
    draw(t) {
      chart.draw(t, tip)
    },
    reset() {
      log.save(null)
      open(log.current, null)
    },
    key(code, ev) {
      if (guide.open || log.shown) return
      if (code === 'Space') {
        if (ev.target.closest('button')) ev.target.click()
        else go()
      }
      if (code === 'KeyH') $('pilotHelp').click()
      if (code === 'KeyW') $('pilotWait').click()
      if (code === 'Backspace') $('pilotUndo').click()
      if (code.startsWith('Arrow') && phase() === 2)
        mark(head() + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 }[code] ?? 0))
    },
    pause(on) {
      extra.inert = bar.inert = on
    },
  }
}
