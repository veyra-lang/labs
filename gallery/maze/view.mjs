import { campaign } from '../fable-campaign.mjs'
import { archiveBook } from './archive.mjs'
import { camera } from './camera.mjs'
import { centre } from './architecture.mjs'
import { mapPage } from './notebook.mjs'
import { panel, editDesk, roomCode, personalBest } from './deck.mjs'
import { nightShift } from './shift.mjs'
import { tones } from '../tones.mjs'
import { pad, saveCanvas } from '../paint.mjs'

const quarter = Math.PI / 2
const shortest = angle => Math.atan2(Math.sin(angle), Math.cos(angle))
const axis = (a, b, k) => a + (b - a) * k
const icons = {
  0: 'M12 21V4 M4 12L12 4L20 12',
  1: 'M3 19V15Q3 10 8 10H20M14 4L20 10L14 16',
  2: 'M20 20V10A7 7 0 0 0 6 10V19M1 14L6 19L11 14',
  3: 'M21 19V15Q21 10 16 10H4M10 4L4 10L10 16',
  mark: 'M17 3L21 7L8 20L3 21L4 16ZM14 6L18 10M4 16L8 20',
  map: 'M2 5L9 2L15 5L22 2V19L15 22L9 19L2 22ZM9 2V19M15 5V22',
  guide: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M16 7L14 14L7 17L10 10Z',
  rewind: 'M11 5L2 12L11 19ZM22 5L13 12L22 19Z',
  close: 'M4 4L20 20M20 4L4 20',
}
const glyph = name =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[name] +
  '"/></svg>'
const tape =
  '<svg viewBox="0 0 36 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="1" width="34" height="22" rx="2"/><circle cx="10" cy="12" r="4"/><circle cx="26" cy="12" r="4"/><path d="M7 5H29M12 17H24"/></svg>'

export default async function make(app) {
  const { a, e, get, $, extra, c, keys } = app
  document.body.classList.add('maze')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const labels = ['Forward', 'Right', 'Turn back', 'Left']
  const directions = ['N', 'E', 'S', 'W']
  const action = (id, key, label) =>
    '<button type="button" id="' +
    id +
    '" aria-label="' +
    label +
    '" title="' +
    label +
    '">' +
    glyph(key) +
    '<span>' +
    label +
    '</span></button>'
  const actions = ['advance', 'rightTurn', 'turnBack', 'leftTurn']
  const movement = [3, 0, 1, 2].map(n => action(actions[n], n, labels[n])).join('')
  extra.innerHTML = `
    <div id="camcorder">
      <div id="camTop">
        <button id="vhs" aria-description="Tape distortion"><i></i><b>REC</b> <time id="filmTime">00:00:00</time></button>
        <button id="flipTape" aria-label="Play Side B">Side B</button>
        <div id="tapes" role="img" aria-label="Tapes found">
          ${[1, 2, 3].map(n => '<i>' + tape + '</i>').join('')}<b id="tally"></b>
        </div>
      </div>
      <div id="lensNotches"></div>
      <div id="objective"></div>
      <div id="stripHud" hidden>
        <div id="filmGauge">
          <div id="counts"><b id="stripLeft"></b><span id="liftRange"></span></div>
          <div id="oxideBar" aria-hidden="true"><i></i></div>
        </div>
        <button id="masterGuide" type="button" aria-pressed="false"></button>
      </div>
      <div id="chalkTag" hidden></div>
      <div id="navigation">
        <div id="direction" role="status" aria-live="polite"></div>
        <div id="transport">
          <div id="moveCluster">${movement}</div>
          <div id="toolCluster">
            ${action('retrack', 'rewind', 'Rewind')}
            ${action('chalk', 'mark', 'Mark')}
            ${action('floorPlan', 'map', 'Map')}
            ${action('guide', 'guide', 'Route')}
          </div>
        </div>
      </div>
      <div id="deckCode"><b id="channel">SP</b><span id="levelNo"></span></div>
      <div id="compass"></div>
    </div>
    <div id="evacuation" hidden>
      <span id="logNumber"></span>
      <h1 id="wrapTitle">Back upstairs</h1>
      <p id="wrapText">All three tapes recovered. The floor is behind you.</p>
      <dl id="reading"></dl>
      <button id="continueSide"></button>
      <button id="changeSide"></button>
      <button id="nextFloor">Another floor</button>
      <button id="savePlan">Save floor plan ↓</button>
    </div>
    ${panel}
    <dialog id="notebook" aria-labelledby="planTitle">
      <div class="paperHead">
        <strong id="planTitle">Field notebook</strong>
        <button id="closeMap" aria-label="Close">${glyph('close')}</button>
      </div>
      <div id="paperBody">
        <div id="myMap"></div>
        <div id="mapInstructions">
          <p id="mapProgress"></p>
          <div class="mapActions">
            <button id="resumeWalk">Keep walking</button>
            <button id="editFloor">Change floor</button>
          </div>
          <details id="planGuide"><summary>Map and controls</summary>
          <p>Look for tapes under lamps. Each one shifts the corridors. A chalk arrow on the floor remembers which way you faced when you drew it.</p>
          <p>Tap the centre to walk or either side to turn. Route lights up one step at a time.</p>
          <p id="sideHelp" hidden></p>
          </details>
        </div>
      </div>
      <div id="newPlan" hidden>
        <label>Floor code<input id="floorCode" type="text" inputmode="numeric" pattern="[0-9]{1,4}" maxlength="4" autocomplete="off"></label>
        <label>Size<select id="floorSize"><option value="8">Wing · 8 × 8</option><option value="16">Complex · 16 × 16</option></select></label>
        <p>The same size and code give you the same floor. Starting a new tape clears your current marks.</p>
        <button id="enterFloor">Enter floor</button>
      </div>
    </dialog>
  `

  const menu = $('notebook'),
    cam = $('camcorder'),
    drive = actions.map($)

  for (const [i, button] of drive.entries()) {
    button.title = labels[i]
    button.setAttribute('aria-label', labels[i])
    button.querySelector('span').textContent = labels[i]
  }

  const hud = $('direction'),
    arrows = ['↑', '→', '↓', '←']
  const lens = camera(app)
  const shift = nightShift(app)
  const hum = tones.bed('ballast', { wave: 'sawtooth', pitch: 100, hz: 240, q: 1.2 }),
    hiss = tones.bed('tapehiss', { type: 'highpass', hz: 3200, rate: 0.9 })
  if (shift) document.body.classList.add('nightShift')
  let stalk = null
  let code = 1987,
    size = 8,
    vhs = !reduced,
    route = false,
    paused = false,
    drag = null
  let motion = null,
    trouble = 0,
    time = 0,
    clock = '',
    recording = false,
    tilt = 0,
    notice = '',
    expiry = 0
  let lastFrame = -1,
    dirty = true,
    repeat = 0,
    assists = 0
  let assignment = 0,
    homeFloor = null
  let side = false,
    seeking = false,
    initialAssists = 0,
    initialTime = 0,
    sealed = false,
    best = null
  const editing = editDesk(
    app,
    value => {
      side = value
      reset()
    },
    join,
  )
  const blocked = () =>
    paused ||
    shift?.over ||
    menu.open ||
    editing.desk.open ||
    get('cutting') ||
    get('won') ||
    get('failed')
  const escape = () => get('budget') > 0
  const locate = () => (seeking && e.masterHint() >= 0 ? e.masterHint() : e.hint())
  const position = (i, face) => {
    const [x, z] = centre(i, get('size'))
    return { x, z, yaw: face * quarter }
  }
  let pose = { x: 0, z: 0, yaw: 0 }
  const current = () => {
    const [x, z] = centre(get('here'), get('size'))
    return { x, z, yaw: get('facing') * quarter }
  }
  const timestamp = () =>
    [Math.floor(time / 3600), Math.floor(time / 60) % 60, Math.floor(time) % 60]
      .map(n => pad(n))
      .join(':')
  function tell(text, seconds = 1.8) {
    notice = text
    expiry = seconds
    direction()
  }
  function direction() {
    const n = get('found')
    let text
    if (assignment && get('inkRoom') === get('here'))
      text = 'Recording booth. Press Mark to sign in.'
    else if (escape() && get('remaining') < 0)
      text = e.canRewind() ? 'Cut off. Rewind to the last fork.' : 'The tape ran out.'
    else if (escape() && e.atRisk(0))
      text = e.canRewind() ? 'No exit that way. Turn or rewind.' : 'No exit that way. Turn back.'
    else if (shift?.warning) text = shift.warning
    else if (notice && expiry > 0) text = notice
    else if (route) {
      const h = locate()
      text =
        h >= 0
          ? arrows[h] +
            '  ' +
            labels[h] +
            '   ·   ' +
            (n < 3 ? (get('inkRoom') >= 0 ? 'booth ' : 'tape ') : seeking ? 'master ' : 'lift ') +
            (seeking ? get('goldRange') : get('remaining'))
          : 'Lift open'
    } else if (escape() && get('goldAt') >= 0) text = 'Master secured. Follow Route to the lift.'
    else if (escape()) text = 'Find the lift or follow the gold master.'
    else if (!e.passage(0)) {
      text = 'A wall. Turn or check your map.'
    } else if (get('steps') < 2) text = 'Press ↑ to walk towards the light.'
    else if (get('steps') < 5) text = 'Leave a mark before you turn.'
    else text = 'Lost? Switch on Route.'
    hud.textContent = text
  }
  function receipt() {
    const failed = get('failed'),
      master = get('goldAt') >= 0
    if (!sealed) {
      sealed = true
      if (side && !failed) best = personalBest(get)
    }
    $('logNumber').textContent =
      (side ? 'SIDE B  ' : 'TAPE  ') + pad(code, 4) + '   /   ' + timestamp()
    $('wrapTitle').textContent = failed
      ? 'Signal lost'
      : side && master
        ? 'Master recovered'
        : 'Back upstairs'
    $('wrapText').textContent = failed
      ? [
          '',
          'That room was already erased. A rewind can undo a wrong turn before the stripe reaches you.',
          'The tape ran out. Hold a shorter route or rewind at a fork.',
          'The last passage closed. No rewinds left.',
        ][failed]
      : !side
        ? 'All three tapes recovered. The floor is behind you.'
        : master
          ? assists || get('rewindCount')
            ? 'There is a fourth voice on the master. The lift takes you up in silence.'
            : 'A clean take. Four recordings, no guided steps and no rewinds.'
          : 'Three recordings safe. The gold master is still downstairs.'
    const stats = side
      ? [
          ['Steps', get('steps')],
          ['Tape left', get('budget') - get('used')],
          ['Rewinds used', get('rewindCount')],
          ['Guided steps', assists],
          ...(!failed && best !== null
            ? [[master ? 'Best with master' : 'Best without master', best]]
            : []),
        ]
      : [
          ['Steps', get('steps')],
          ['Rooms', get('explored') + ' / ' + get('rooms')],
          ['Marks', get('serial')],
          ['Guided steps', assists],
        ]
    $('reading').innerHTML = stats
      .map(([label, value]) => '<dt>' + label + '</dt><dd>' + value + '</dd>')
      .join('')
    $('continueSide').textContent = failed
      ? 'Retry from tape 3'
      : side
        ? 'Replay Side B'
        : 'Play Side B'
    $('changeSide').textContent = failed ? 'New take' : 'Side A'
    $('changeSide').hidden = !side
    $('evacuation').classList.toggle('lost', !!failed)
    $('savePlan').hidden = !!failed
  }
  function status(moving) {
    const racing = escape()
    cam.classList.toggle('sideB', side)
    cam.classList.toggle('returning', racing)
    $('flipTape').textContent = side ? 'Side A' : 'Side B'
    $('flipTape').setAttribute('aria-label', side ? 'Return to Side A' : 'Play Side B')
    $('flipTape').disabled = moving
    $('channel').textContent = side ? 'B' : 'SP'
    $('stripHud').hidden = !racing
    $('objective').hidden = racing
    $('retrack').hidden = !racing
    $('levelNo').textContent = (side ? 'ERASE HEAD' : 'BACKSTAGE') + '  /  ' + pad(code, 4)
    if (!racing) return
    const left = get('budget') - get('used'),
      range = get('remaining')
    const gold = get('goldAt') >= 0
    const reach = get('goldRange')
    if (gold || reach < 0) seeking = false
    const head = get('head')
    $('channel').textContent = 'ERASE'
    $('levelNo').textContent =
      head < 0 ? 'IN ' + (e.eraseGap() - get('used')) : roomCode(a['frames.room'][head], size)
    $('oxideBar').style.setProperty('--beat', 100 / get('budget') + '%')
    $('stripLeft').textContent = 'Tape ' + left
    $('liftRange').textContent = range < 0 ? 'Cut off' : 'Lift ' + range
    $('filmGauge').classList.toggle('low', range < 0 || left - range <= 2)
    $('oxideBar').firstElementChild.style.width = (100 * left) / get('budget') + '%'
    const marker = $('masterGuide')
    marker.textContent = gold ? '★ Saved' : reach < 0 ? '★ Offline' : '★ Master ' + reach
    marker.title = gold
      ? 'Master recovered'
      : reach < 0
        ? 'No safe route to the master'
        : seeking
          ? 'Guide me to the lift'
          : 'Guide me to the optional gold master'
    marker.setAttribute('aria-label', marker.title)
    marker.disabled = moving || gold || reach < 0
    marker.setAttribute('aria-pressed', String(seeking))
    $('retrack').disabled = moving || !e.canRewind()
    $('retrack').querySelector('span').textContent = 'Rewind ' + get('spools')
    $('retrack').title = e.canRewind()
      ? 'Rewind to ' + roomCode(a['frames.room'][get('forkAt')], size)
      : get('spools')
        ? 'Move before rewinding'
        : 'No rewind tape'
    $('retrack').setAttribute('aria-label', $('retrack').title + ' · ' + get('spools') + ' left')
  }
  function sync() {
    const n = get('found'),
      mark = a['cell.note'][get('here')]
    const complete = (get('won') || get('failed')) && !motion
    const moving = !!motion
    cam.hidden = !!complete
    $('evacuation').hidden = !complete
    dirty = true
    if (complete && shift) {
      cam.hidden = false
      $('evacuation').hidden = true
      return
    }
    if (complete) {
      if (assignment) $('evacuation').hidden = true
      else receipt()
      return
    }
    status(moving)
    $('vhs').setAttribute('aria-pressed', String(vhs))
    $('vhs').title = vhs ? 'Clean image' : 'Enable tape effect'
    $('tally').textContent = n + ' / 3'
    $('tapes').setAttribute('aria-label', 'Tapes found ' + n + ' / 3')
    for (const [i, t] of [...$('tapes').querySelectorAll('i')].entries())
      t.classList.toggle('filled', !!(get('taken') & (1 << i)))
    $('objective').textContent =
      n === 3
        ? 'Return to the lift'
        : n
          ? 'Recover the remaining tapes'
          : 'Find three tapes and return to the lift'
    if (shift) {
      $('objective').textContent = shift.goal
    }
    if (assignment) {
      const wanted = e.wanted(),
        booth = get('inkRoom')
      $('objective').textContent =
        booth >= 0
          ? 'Mark booth ' + roomCode(booth, size) + ' before the tape'
          : wanted
            ? 'Find tape ' + ['', 'I', 'II', 'III'][wanted]
            : 'Recover the next tape'
      $('chalk').classList.toggle('booth', booth === get('here'))
      if (escape() && a.masterJob[assignment - 1] && get('goldAt') < 0) {
        $('masterGuide').textContent =
          get('goldRange') >= 0 ? '★ Get ' + get('goldRange') : '★ Rewind'
        $('masterGuide').title = 'Bring the master to the lift'
      }
    }
    $('compass').textContent = directions[get('facing')] + '   ' + roomCode(get('here'), size)
    $('chalkTag').hidden = !mark || moving
    if (mark)
      $('chalkTag').textContent =
        'MARK ' + pad(mark) + ' · ' + directions[a['cell.facing'][get('here')]]
    $('chalk').querySelector('span').textContent =
      get('inkRoom') === get('here') ? 'Mark' : mark ? 'Erase' : 'Mark'
    $('chalk').setAttribute('aria-label', $('chalk').querySelector('span').textContent)
    $('chalk').title = $('chalk').querySelector('span').textContent
    $('chalk').disabled = moving
    $('chalk').setAttribute('aria-pressed', String(!!mark))
    $('guide').setAttribute('aria-pressed', String(route))
    const h = locate()
    for (const [i, button] of drive.entries()) {
      button.disabled = moving || (i === 0 && !e.passage(0))
      button.classList.toggle('open', !!e.passage(i))
      button.classList.toggle('suggested', route && h === i)
      button.classList.toggle('risk', !!e.atRisk(i))
      button.title = e.atRisk(i) ? labels[i] + ' · Static ahead' : labels[i]
    }
    c.style.cursor = moving ? 'progress' : e.passage(0) ? 'pointer' : 'default'
    $('floorPlan').disabled = moving
    cam.dataset.moving = String(moving)
    direction()
    dirty = true
  }
  function reset() {
    if (menu.open) menu.close()
    if (editing.desk.open) editing.desk.close()
    keys.clear()
    $('chalk').classList.remove('booth')
    if (assignment) {
      e.caseFile(assignment)
      code = get('floorCode')
      size = get('size')
    } else if (shift) {
      shift.open()
      code = get('floorCode')
      size = 8
      side = false
    } else if (side) e.deadAir(code, size)
    else e.start(code, size)
    seeking = false
    initialAssists = 0
    initialTime = 0
    sealed = false
    best = null
    time = 0
    recording = false
    clock = ''
    motion = null
    notice = ''
    drag = null
    expiry = 0
    tilt = 0
    trouble = 0
    route = assignment > 0 && assignment <= 10
    stalk = null
    assists = 0
    repeat = 0
    pose = current()
    lens.rebuild()
    sync()
  }
  function act(d) {
    if (motion || blocked()) return
    if (assignment && d === 0 && get('inkRoom') === get('here') && route) {
      tell('Sign in with Mark before leaving.')
      return
    }
    const from = current(),
      step = shift ? shift.step(d, route) : e.step(d)
    if (!step) {
      tones.note(95, { dur: 0.12, gain: 0.2, to: 60, wet: 0.2 })
      trouble = 0.24
      tell('Wall ahead. Turn to find a passage.', 1)
      return
    }
    if (route && d === 0) assists++
    footfall(d, step)
    recording = true
    tilt = 0
    notice = ''
    expiry = 0
    const to = current()
    to.yaw = from.yaw + (d === 3 ? -1 : d) * quarter
    const duration = reduced
      ? 0.08
      : step === 3
        ? 0.74
        : step === 2
          ? 0.52
          : d === 2
            ? 0.37
            : d === 0
              ? 0.285
              : 0.235
    motion = { from, to, duration, age: 0, step, d, rebuilt: false }
    if (step === 2 || step === 4) keys.clear()
    repeat = 0.36
    sync()
  }
  // Carpet under a shoe, a tape in its case and the bell of the lift.
  function footfall(d, step) {
    const left = get('steps') % 2 ? 0.25 : -0.25
    if (d === 0) {
      tones.noise({ dur: 0.1, gain: 0.12, from: 300, to: 120, q: 0.7, pan: left, wet: 0.7 })
      tones.note(74, { dur: 0.09, gain: 0.14, to: 48, pan: left, wet: 0.5 })
    } else
      tones.noise({ dur: 0.16, gain: 0.05, from: 700, to: 1200, q: 0.6, pan: d === 1 ? 0.5 : -0.5 })
    if (step === 2) {
      tones.note(1900, { type: 'square', dur: 0.03, gain: 0.06 })
      tones.note(1300, { type: 'square', dur: 0.05, gain: 0.07, after: 0.08 })
      tones.noise({ dur: 0.9, gain: 0.12, attack: 0.2, from: 200, to: 90, after: 0.12, wet: 0.9 })
      if (!shift) tones.play('coin')
    }
    if (step === 3) tones.note(880, { dur: 1.2, gain: 0.16, wet: 1 })
  }
  // The watcher glides between rooms. The picture never shows it jump.
  function haunt(dt) {
    const room = get('watcher')
    if (room < 0) {
      stalk = null
      return
    }
    const [x, z] = centre(room, get('size'))
    if (!stalk || Math.hypot(stalk.x - x, stalk.z - z) > 9) stalk = { x, z, near: 0 }
    const reach = Math.hypot(x - stalk.x, z - stalk.z),
      go = Math.min(1, (dt * 4.2) / Math.max(0.01, reach))
    stalk.x += (x - stalk.x) * go
    stalk.z += (z - stalk.z) * go
    stalk.near = shift.dread
  }
  function finishMove() {
    const { step, d } = motion
    motion = null
    pose = current()
    if (step === 2 && side) {
      sync()
      editing.choose()
      return
    }
    if (step === 2) {
      tell(
        get('found') === 3
          ? 'All tapes found. Find the lift.'
          : 'Floor shifted. Changed passages • ' + get('changed'),
        2.7,
      )
    } else if (step === 3) {
      pose.yaw = Math.PI
      lens.rebuild(true)
      if (shift?.lift()) {
        code = get('floorCode')
        route = false
        stalk = null
        pose = current()
        lens.rebuild()
      }
    } else if (escape() && d === 0) {
      if (step !== 5) lens.signal()
      if (step === 5) tell('Back ' + get('rewound') + ' steps. Choose a new way.', 2)
      else if (step === 1 && get('goldAt') === get('used')) tell('Master saved. Go to the lift.', 2)
    }
    sync()
  }
  function join(choice) {
    if (!e.cut(choice)) return
    if (escape()) {
      initialTime = time
      initialAssists = assists
    }
    if (!choice && get('shorter')) lens.rebuild()
    else if (escape()) lens.signal()
    sync()
    tell(
      escape()
        ? 'Reach the lift. Turning costs nothing.'
        : choice
          ? 'Rewind stored for the way back.'
          : get('shorter')
            ? 'Green tape holds the door.'
            : 'Two extra steps on the way back.',
      2,
    )
  }
  function rewind() {
    if (motion || blocked() || !e.canRewind()) return
    const start = get('used'),
      stop = get('forkAt')
    const path = [current()]
    for (let i = start - 1; i >= stop; i--)
      path.push(position(a['frames.room'][i], a['frames.facing'][i]))
    if (!e.rewind()) return
    keys.clear()
    drag = null
    notice = ''
    expiry = 0
    motion = {
      from: path[0],
      to: path.at(-1),
      d: 0,
      step: 5,
      path,
      age: 0,
      duration: reduced ? 0.055 : Math.min(1.35, 0.17 * (start - stop) + 0.18),
    }
    lens.signal()
    sync()
  }
  function rerun() {
    if (!e.retake()) return
    notice = ''
    expiry = 0
    time = initialTime
    assists = initialAssists
    seeking = false
    sealed = false
    best = null
    motion = null
    pose = current()
    keys.clear()
    lens.signal()
    sync()
    tell('The last tape is back. Try another path.')
  }
  function mark() {
    if (motion || blocked()) return
    tones.noise({ dur: 0.22, gain: 0.1, from: 2600, to: 1700, q: 1.4 })
    const booth = assignment && get('here') === get('inkRoom')
    const n = e.mark()
    lens.ink()
    tilt = n && !reduced ? 1.32 : 0
    tell(
      booth
        ? 'Booth recorded. Find the tape.'
        : n
          ? 'Mark ' + pad(n) + ' · ' + directions[get('facing')]
          : 'Mark erased',
    )
    sync()
  }
  function guide() {
    if (blocked()) return
    route = seeking || !route
    seeking = false
    notice = ''
    expiry = 0
    sync()
  }
  function map() {
    if (motion || blocked()) return
    keys.clear()
    $('myMap').replaceChildren(mapPage(app))
    $('sideHelp').hidden = !side
    $('sideHelp').textContent = escape()
      ? 'Dark rooms have been erased. Tap Master for the gold route. Rewind returns to the last fork and restores tape. Marks stay in place.'
      : 'Green lines mark doors you kept. Each tape lets you keep a shortcut or wind a rewind for the last trip.'
    $('mapProgress').textContent =
      'Rooms seen ' + get('explored') + ' / ' + get('rooms') + ' · Steps ' + get('steps')
    $('paperBody').hidden = false
    $('newPlan').hidden = true
    $('planTitle').textContent = 'Field notebook'
    $('planGuide').open = innerWidth > 695 || innerHeight > 740
    menu.showModal()
  }
  function configure() {
    $('paperBody').hidden = true
    $('newPlan').hidden = false
    $('floorSize').value = size
    $('floorCode').value = pad((code * 173 + 907) % 10000, 4)
    $('planTitle').textContent = 'Another tape'
    if (!menu.open) menu.showModal()
    $('enterFloor').disabled = false
  }
  function enter() {
    const text = $('floorCode').value
    if (!/^[0-9]{1,4}$/.test(text)) return
    code = Number(text)
    size = Number($('floorSize').value)
    reset()
  }
  drive.forEach((b, i) => (b.onclick = () => act(i)))
  $('flipTape').onclick = () => {
    if (!motion && !blocked()) editing.intro()
  }
  $('continueSide').onclick = () => {
    if (get('failed')) rerun()
    else if (side) reset()
    else editing.intro()
  }
  $('changeSide').onclick = () => {
    if (get('failed')) reset()
    else editing.intro()
  }
  $('retrack').onclick = rewind
  $('masterGuide').onclick = () => {
    if (motion || blocked() || e.masterHint() < 0) return
    seeking = !seeking
    route = true
    notice = ''
    expiry = 0
    sync()
  }
  $('floorPlan').onclick = map
  $('chalk').onclick = mark
  $('guide').onclick = guide
  $('vhs').onclick = () => {
    vhs = !vhs
    sync()
  }
  $('nextFloor').onclick = $('editFloor').onclick = configure
  $('closeMap').onclick = $('resumeWalk').onclick = () => menu.close()
  $('enterFloor').onclick = enter
  $('floorCode').oninput = () => {
    $('enterFloor').disabled = !/^[0-9]{1,4}$/.test($('floorCode').value)
  }
  $('savePlan').onclick = () => saveCanvas(mapPage(app), 'backstage-' + pad(code, 4))
  const codes = {
    ArrowUp: 0,
    KeyW: 0,
    ArrowRight: 1,
    KeyD: 1,
    ArrowDown: 2,
    KeyS: 2,
    ArrowLeft: 3,
    KeyA: 3,
  }
  window.addEventListener(
    'keydown',
    ev => {
      if (editing.desk.open) {
        ev.stopImmediatePropagation()
        return
      }
      if (!menu.open) return
      if (ev.code === 'Enter' && ev.target === $('floorCode')) enter()
      ev.stopImmediatePropagation()
    },
    true,
  )
  function key(k, ev) {
    if (blocked()) return
    if (k === 'KeyR') rewind()
    if (k === 'KeyG' && escape()) $('masterGuide').click()
    if (k in codes) act(codes[k])
    if (k === 'KeyM' || (k === 'Space' && !ev.target.closest('button'))) mark()
    if (k === 'KeyP') map()
    if (k === 'KeyH') guide()
    if (k === 'KeyV') $('vhs').click()
  }
  function update(dt) {
    const still = paused || menu.open || editing.desk.open
    hum.set(still ? 0 : 0.012 + 0.004 * Math.sin(time * 1.7))
    hiss.set(still ? 0 : (vhs ? 0.006 : 0.002) + 0.05 * (shift?.dread ?? 0) ** 2)
    if (shift && !still && !motion?.path) {
      const news = get('won') ? 0 : shift.tick(dt, route)
      haunt(dt)
      if (news) {
        dirty = true
        direction()
      }
      if (news & 2) {
        route = false
        stalk = null
        sync()
      }
    }
    if (
      paused ||
      menu.open ||
      editing.desk.open ||
      ((get('won') || get('failed') || get('cutting')) && !motion)
    )
      return
    if (recording) time += dt
    const stamp = timestamp()
    if (clock !== stamp) {
      clock = stamp
      $('filmTime').textContent = clock
    }
    if (expiry > 0) {
      expiry -= dt
      if (expiry <= 0) direction()
    }
    repeat = Math.max(0, repeat - dt)
    if (tilt > 0 || trouble > 0) {
      trouble = Math.max(0, trouble - dt)
      tilt = Math.max(0, tilt - dt)
      dirty = true
    }
    if (!motion) {
      if (
        !repeat &&
        (keys.has('KeyW') || keys.has('ArrowUp')) &&
        e.passage(0) &&
        !e.atRisk(0) &&
        get('inkRoom') !== get('here')
      )
        act(0)
      return
    }
    const m = motion
    m.age += dt
    const u = Math.min(1, m.age / m.duration),
      t = u * u * (3 - 2 * u)
    pose = {
      x: axis(m.from.x, m.to.x, t),
      z: axis(m.from.z, m.to.z, t),
      yaw: axis(m.from.yaw, m.to.yaw, t),
    }
    if (m.path && (reduced || m.path.length > 7)) {
      pose = t < 0.5 ? m.from : m.to
    } else if (m.path) {
      const offset = t * (m.path.length - 1)
      const k = Math.min(m.path.length - 2, Math.floor(offset))
      const p = m.path[k],
        q = m.path[k + 1],
        f = offset - k
      pose = {
        x: axis(p.x, q.x, f),
        z: axis(p.z, q.z, f),
        yaw: p.yaw + shortest(q.yaw - p.yaw) * f,
      }
    }
    if (m.step === 2 && !m.rebuilt && u >= 0.61) {
      lens.rebuild()
      m.rebuilt = true
    }
    if (m.step === 3) pose.yaw += shortest(Math.PI - m.from.yaw) * t
    if (u >= 1) finishMove()
    dirty = true
  }
  function draw(now) {
    if (
      !dirty &&
      (!vhs ||
        reduced ||
        menu.open ||
        editing.desk.open ||
        now - lastFrame < 1 / 24 ||
        get('won') ||
        get('failed'))
    )
      return
    lastFrame = now
    dirty = false
    const u = motion ? Math.min(1, motion.age / motion.duration) : 0
    const arc = reduced ? 0 : Math.sin(u * Math.PI)
    const dip = tilt ? Math.sin((tilt / 1.32) * Math.PI) ** 0.72 : 0
    const tear = vhs ? (motion?.step === 2 ? arc : motion?.step === 5 ? arc * 0.61 : 0) : 0
    const t = reduced ? 0 : now
    lens.draw({
      ...pose,
      yaw:
        pose.yaw +
        (reduced ? 0 : Math.sin(t * 0.72) * 0.007) +
        trouble * 0.064 * Math.sin(trouble * 42),
      height: 1.52 - arc * 0.045 + Math.sin(t * 1.14) * 0.008,
      pitch: -0.027 + 0.005 * Math.cos(t * 0.83) - dip * 0.77,
      roll:
        Math.sin(t * 1.49) * 0.0036 +
        arc * (motion?.d === 1 ? -0.024 : motion?.d === 3 ? 0.024 : 0.008),
      time: t,
      shift:
        vhs || shift ? tear + (shift?.dread ?? 0) ** 3 * 0.24 + (shift?.startled ?? 0) * 0.7 : 0,
      fade: motion?.step === 3 ? arc * 0.37 : motion?.path?.length > 7 ? 0.86 * arc : 0,
      gloom: shift?.dark ?? 0,
      fright: shift?.startled ?? 0,
      ghost: stalk,
      vhs,
    })
  }
  const segment = p => (p.x < app.w * 0.29 ? 3 : p.x > app.w * 0.71 ? 1 : 0)
  function move(p) {
    if (motion || blocked()) return
    const d = segment(p)
    c.style.cursor =
      d === 3 ? 'w-resize' : d === 1 ? 'e-resize' : e.passage(0) ? 'pointer' : 'default'
  }
  function release(p) {
    if (!drag || p.id !== drag.id) return
    if (p.cancelled) {
      drag = null
      return
    }
    const dx = p.x - drag.x,
      dy = p.y - drag.y
    const distance = Math.hypot(dx, dy) * app.scale
    drag = null
    if (p.x < 0 || p.y < 0 || p.x > app.w || p.y > app.h) return
    const d =
      distance < 24 ? segment(p) : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0
    act(d)
  }
  function pause(on) {
    paused = on
    cam.inert = on
    $('evacuation').inert = on
    drag = null
    dirty = true
  }
  reset()
  const scene = {
    draw,
    update,
    reset,
    result: () =>
      shift ? null : get('won') && !motion ? ['won'] : get('failed') ? ['lost'] : null,
    key,
    pause,
    resize() {
      lens.resize()
      dirty = true
    },
    press(p) {
      if (!motion && !blocked() && p.button === 0 && !drag) drag = p
    },
    move,
    release,
  }

  if (shift) return scene
  return campaign(
    app,
    scene,
    archiveBook(app, {
      start(n) {
        if (!assignment) homeFloor = { code, size, side }
        side = true
        assignment = n
        reset()
      },
      leave() {
        assignment = 0
        if (homeFloor) ({ code, size, side } = homeFloor)
        reset()
      },
      outcome() {
        return motion || editing.desk.open ? 0 : e.caseResult()
      },
    }),
  )
}
