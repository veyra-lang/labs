import { postOffice } from './express-ui.mjs'
import express from './express.vey'
import { Flight } from './simulation.mjs'
import { wingRoom } from './wing-room.mjs'
import { world } from './world.mjs'
import { laboratory, saveFile } from './lab.mjs'
import { drawIcons, icon } from './icons.mjs'
import { races } from './races.mjs'
import { cockpit } from './sound.mjs'
import { mountPassport } from '../gallery/passport-view.mjs'
import { passport } from '../gallery/passport.mjs'
import { supportsSIMD, version } from '../src/index.mjs'
import flight from './flight.vey'
import bridge from './bridge.vey'
import profile from './profile.vey'
import swarm from './swarm.vey'
import bot from './bot.vey'
import policy from './policy.vey'
import demonstrations from './demonstrations.vey'
import relay from './relay.vey'
import marathon from './marathon.vey'

const $ = id => document.getElementById(id)
const search = new URLSearchParams(location.search)
const fixed = search.has('capture')
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const number = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const pad = n => String(n).padStart(2, '0')
const clock = t =>
  pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60)) + '.' + pad(Math.floor(t * 100) % 100)
const store = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem('veyra.v1.' + key) ?? 'null') ?? fallback
    } catch {
      return fallback
    }
  },
  set(key, val) {
    try {
      localStorage.setItem('veyra.v1.' + key, JSON.stringify(val))
    } catch {}
  },
}
const names = () => ['Iris Bay', 'Twilight Belt', 'Polar Rift']
function label(id, text) {
  const control = $(id)
  const caption = control.querySelector('span:not(:empty), #particleLabel')?.textContent
  const name = caption && !text.startsWith(caption) ? caption + ' · ' + text : text
  control.setAttribute('aria-label', name)
  control.title = text
}
if (!fixed) mountPassport({ host: $('passHost'), game: 'play', base: '../' })
function labelControls() {
  label('code', 'Veyra lab · C')
  label('ai', 'Train a neural pilot · N')
  label('modelSave', 'Save weights')
  label('modelLoad', 'Load weights')
  label('benchmark', 'Compare with Rust and C++')
  label('pause', 'Pause · Esc')
  label('demo', 'Autopilot follows a preset curve')
  label('pair', 'Train a wingman for the paired course')
  label('relay', 'Take turns with a friend')
  label('target', 'Steer to this gate')
  label('course', 'Course')
  label('format', 'Weight format')
  label('fullscreen', 'Full screen · F')
  label('snippet', 'Program')
  label('touchBoost', 'Boost')
  label('touchRewind', 'Rewind')
  for (const k of ['closeSettings', 'closeLab', 'leavePhoto']) label(k, 'Close')
}
let toastId = 0
function notify(text) {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(toastId)
  toastId = setTimeout(() => ($('toast').hidden = true), 3600)
}
function fatal(e) {
  console.error(e)
  $('loading').hidden = false
  document.querySelector('.loader').hidden = true
  $('waitText').textContent = 'This game requires WebGL 2 and WebAssembly. ' + String(e)
}
function launch() {
  drawIcons()
  $('runtimeVersion').textContent = version
  labelControls()
  const canvas = $('flight')
  const stored = store.get('density', 65536)
  const density = [16384, 65536, 262144, 1048576].includes(stored) ? stored : 65536
  let lab
  const sim = new Flight(
    { flight, bridge, profile, swarm, bot, policy, demonstrations, relay, express, marathon },
    { density, onError: () => lab?.failed() },
  )
  const saved = store.get('quality', 'auto')
  let quality = ['high', 'medium', 'low'].includes(saved) ? saved : 'auto'
  let telemetry = store.get('telemetry', false)
  const view = world(canvas, sim.arrays, { quality })
  let neural = null,
    partner = null,
    teacher = false,
    destination = null
  let retryOptions = null,
    pointed = false
  lab = laboratory(sim, notify, (brain, course, role) => start(false, false, brain, course, role))
  const room = wingRoom(sim, change, (key, wing) => start(false, false, null, key, 'relay', wing))
  const office = postOffice(sim, {
    menu,
    change,
    aim: pickGate,
    resume: () => {
      setAuto(false)
      change('play')
    },
    launch: id => start(false, false, null, 0, 'post', null, id),
  })
  const race = fixed ? null : races(sim, { start: () => start(), board: () => stop(true) }),
    sound = cockpit()
  if (race) {
    document.body.classList.add('race')
    $('raceNote').textContent = race.daily
      ? 'The same two fast legs for everyone today. Four misses end the flight.'
      : 'One leg after another. Each is faster with smaller gates. Four misses end it.'
    $('play').querySelector('span').textContent = race.daily ? 'Fly today’s race' : 'Fly'
  }
  const track = Array.from({ length: 24 }, () =>
    $('track').appendChild(document.createElement('i')),
  )
  const segments = [...$('shield').querySelectorAll('i:not(:first-child)')]
  const hit = $('event').firstElementChild,
    receipt = $('event').lastElementChild
  const charge = $('battery').firstElementChild
  const keys = new Set()
  let mode = 'menu',
    from = 'menu',
    photoFrom = 'pause',
    auto = false,
    assisted = false
  let orbit = null,
    drag = null,
    thumbX = 0,
    thumbY = 0,
    touchFire = false,
    touchBack = false
  let highScore = store.get('record', 0),
    validRun = false,
    wasRecord = false
  let last = 0,
    frames = 0,
    spent = 0,
    simCost = 0,
    fps = 0,
    lastCost = 0
  let contextLost = false,
    needsDraw = true
  function setAuto(enabled) {
    auto = enabled && !sim.post
    neural = null
    teacher = false
    destination = null
    $('auto').querySelector('span').textContent = 'Autopilot'
    assisted ||= enabled
    $('auto').classList.toggle('on', auto)
    $('auto').setAttribute('aria-pressed', String(auto))
  }
  function resetInput() {
    keys.clear()
    thumbX = thumbY = 0
    touchFire = touchBack = false
    drag = null
    $('stick').hidden = true
  }
  function updateMenu() {
    office.home()
    $('particleLabel').textContent = number(sim.density) + ' particles'
    label('settings', 'Swarm and graphics settings')
    $('record').hidden = !highScore
    $('record').textContent = 'Best · ' + number(highScore)
  }
  function change(next) {
    if (mode === 'lab') lab.close()
    mode = next
    view.display.pause()
    sound.quiet()
    resetInput()
    const dialog = ['pause', 'finish', 'options', 'lab', 'relay', 'post'].includes(mode)
    document.body.dataset.mode = dialog ? 'dialog' : mode
    $('stage').dataset.view = mode
    $('stage').dataset.post = String(!!sim.post)
    $('mailDesk').hidden = mode !== 'post'
    if (!sim.post) $('postBlue').hidden = $('postOrder').hidden = true
    for (const [i, mark] of track.entries()) {
      mark.hidden = !!sim.post && i >= sim.post.stops.length
      mark.dataset.dock = String(!!sim.post?.stops[i]?.dock)
    }
    $('dialogLayer').hidden = !dialog
    $('pauseMenu').hidden = !['pause', 'finish'].includes(mode)
    $('options').hidden = mode !== 'options'
    $('wingRoom').hidden = mode !== 'relay'
    $('lab').hidden = mode !== 'lab'
    $('photoUi').hidden = mode !== 'photo'
    $('impact').style.opacity = 0
    $('auto').hidden = !!sim.playback || sim.state.paired || !!sim.relay || !!sim.post || !!race
    $('code').hidden = !!sim.relay || !!sim.post || !!race
    $('touchBoost').hidden = !!sim.playback
    $('touchRewind').hidden = !!sim.playback || !!race
    if (mode === 'menu') updateMenu()
    if (mode === 'photo' || mode === 'play' || mode === 'menu') document.activeElement?.blur()
    if (mode === 'lab') $('closeLab').focus()
    if (mode === 'options') $('density').focus()
    last = 0
    spent = frames = simCost = 0
    needsDraw = true
  }
  function menu() {
    sim.reset()
    auto = assisted = false
    partner = null
    orbit = null
    setAuto(false)
    change('menu')
  }
  function start(
    pilot = false,
    replay = false,
    brain = null,
    course = 0,
    role = 'solo',
    wing = null,
    post = 0,
  ) {
    if (replay) {
      if (!sim.replay()) return
    } else {
      if (race) race.open()
      else sim.reset(course, role === 'pair', wing, post)
      retryOptions = { pilot, brain, course, role, wing, post }
    }
    assisted = false
    pointed = false
    partner = role === 'pair' ? brain : null
    setAuto(pilot)
    teacher = role === 'teacher'
    $('stage').dataset.paired = String(sim.state.paired)
    $('stage').dataset.sending = String(sim.state.sending)
    $('stage').dataset.receiving = String(sim.state.receiving)
    wasRecord = false
    if (teacher) {
      assisted = true
      $('auto').querySelector('span').textContent = 'Teacher'
      $('auto').classList.add('on')
      $('auto').setAttribute('aria-pressed', 'true')
    } else if (brain && !partner) {
      neural = brain
      assisted = true
      $('auto').querySelector('span').textContent = 'Neural pilot' + ' · ' + brain.mode
      $('auto').classList.add('on')
      $('auto').setAttribute('aria-pressed', 'true')
    }
    validRun = !sim.post && !replay && !partner && !sim.relay && !race && sim.profile === profile
    orbit = null
    change('play')
  }
  function stop(finish = false) {
    const s = sim.state,
      win = s.outcome > 0
    const end = finish ? 'finish' : 'pause'
    const replay = !!sim.playback
    $('modalSub').textContent = replay
      ? 'Replay'
      : (race ? race.label : names()[s.stage]) +
        ' · ' +
        (race ? 'Leg ' + (race.leg + 1) : 'Sector ' + pad(s.stage + 1))
    $('modalHeading').textContent = finish ? (win ? 'Finish' : 'Shield lost') : 'Paused'
    if (sim.relay && !replay) {
      $('modalSub').textContent = 'WING RELAY  ·  ' + (s.sending ? 'PINK' : 'TURQUOISE')
      if (finish && win) $('modalHeading').textContent = s.sending ? 'Pass the wing' : 'Team finish'
    }
    if (finish && validRun && !assisted && !replay && s.score > highScore) {
      highScore = s.score
      wasRecord = true
      store.set('record', highScore)
    }
    if (finish && !race && !replay && !assisted && !neural && !teacher && !partner)
      passport.report('play', win ? 'won' : 'lost', {
        mode: sim.post ? 'mail' : 'race',
        ...(sim.post
          ? { level: sim.post.id, stars: win ? sim.f.postRank(sim.postRestarts) : 0 }
          : { score: s.score }),
      })
    const parts = [
      number(s.score) + ' pts',
      race ? sim.f.marathonGates() + ' gates' : s.hits + ' / 24 gates',
      clock(s.clock),
    ]
    $('summary').replaceChildren()
    const item = document.createElement('b')
    item.textContent = parts.join('   ·   ')
    $('summary').append(item, document.createElement('br'))
    if (s.paired) {
      const team = document.createElement('b')
      team.textContent = 'Together ' + s.jointHits + ' / 24  ·  ' + 'Saved ' + s.saved + ' m'
      $('summary').append(team, document.createElement('br'))
    }
    $('summary').append(
      finish
        ? `Perfect hits ${s.clean} · Best streak ${s.best}`
        : 'A miss costs one shield. Six gates in a row restore one.' +
            (race ? '' : ' Hold R to rewind.'),
    )
    if (finish) {
      const status = document.createElement('small')
      status.textContent = wasRecord
        ? 'New personal best'
        : replay
          ? 'Replay'
          : s.sending
            ? win
              ? 'Pass the controls or save a wing for a friend.'
              : 'Reach the finish to pass your flight on.'
            : s.receiving
              ? 'Recorded wing · ' + partnerHitsText(s)
              : partner
                ? 'Wingman' + ' · ' + partner.mode + '  ·  ' + partnerHitsText(s)
                : teacher
                  ? 'Teacher'
                  : neural
                    ? 'Neural pilot' + ' · ' + neural.mode
                    : assisted
                      ? 'Autopilot used'
                      : race
                        ? race.label
                        : !validRun
                          ? 'Practice run'
                          : pointed
                            ? 'Gate-by-gate steering'
                            : 'Manual flight'
      $('summary').append(status)
    }
    $('resume').hidden = finish
    const handoff = finish && win && s.sending && !replay && sim.recordable
    $('passWing').hidden = $('saveWing').hidden = !handoff
    if (handoff) room.finish()
    $('retry').classList.toggle('primary', finish && !handoff)
    $('retry').classList.toggle('secondary', !finish || handoff)
    $('replay').hidden = !finish || !sim.recordable || sim.profile !== profile
    $('openTune').hidden = finish
    change(end)
    $(handoff ? 'passWing' : finish ? 'retry' : 'resume').focus()
    office.ticket(finish, win, replay)
  }
  function pause() {
    if (mode === 'play') stop(false)
  }
  function showLab(tab = 'profile') {
    if (!['play', 'menu'].includes(mode) || sim.relay || sim.post || race) return
    from = mode
    change('lab')
    lab.show(tab)
  }
  function settings() {
    from = mode
    $('density').value = sim.density
    $('quality').value = quality
    $('telemetry').checked = telemetry
    change('options')
  }
  function resize() {
    view.resize(innerWidth, innerHeight, quality)
    needsDraw = true
  }
  function applySettings() {
    const n = +$('density').value
    try {
      if (sim.density !== n) sim.resize(n)
      quality = $('quality').value
      telemetry = $('telemetry').checked
      store.set('density', n)
      store.set('quality', quality)
      store.set('telemetry', telemetry)
      resize()
      change(from)
    } catch (e) {
      notify(String(e))
    }
  }
  function photo() {
    photoFrom = mode
    orbit = { pitch: 0.32, yaw: 0.46, zoom: 17.2 }
    change('photo')
  }
  function leavePhoto() {
    orbit = null
    change(photoFrom)
  }
  function takeShot() {
    draw()
    canvas.toBlob(file => {
      if (file) saveFile(file, 'Veyra-' + Date.now() + '.png')
    }, 'image/png')
  }
  function escape() {
    if (mode === 'play') pause()
    else if (mode === 'pause') change('play')
    else if (mode === 'finish') menu()
    else if (mode === 'relay') room.close()
    else if (mode === 'post') menu()
    else if (mode === 'lab' || mode === 'options') change(from)
    else if (mode === 'photo') leavePhoto()
  }
  async function full() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      notify('Full screen is unavailable.')
    }
  }
  function partnerHitsText(s) {
    return s.partnerHits + ' / 24 ' + 'gates'
  }
  function pickGate(cut = false) {
    const s = sim.state
    if (mode !== 'play' || sim.playback || s.gate >= 24 || (cut && !s.cut)) return
    setAuto(false)
    const index = s.gate
    destination = {
      gate: index,
      cut,
      x: sim.arrays[cut ? 'ring.cutX' : 'ring.x'][index],
      y: sim.arrays[cut ? 'ring.cutY' : 'ring.y'][index],
    }
    pointed = true
    document.activeElement?.blur()
  }
  function keyboard(e) {
    if (e.code === 'Escape') {
      e.preventDefault()
      escape()
      return
    }
    if (mode === 'post') {
      office.keyboard(e)
      return
    }
    if (
      mode === 'lab' ||
      mode === 'options' ||
      mode === 'relay' ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey
    )
      return
    if (e.code === 'Space' && mode === 'menu' && document.activeElement?.matches('button')) return
    if (e.code === 'Enter' && document.activeElement?.matches('button')) return
    const one = !e.repeat
    if (one && e.code === 'KeyF') full()
    else if (one && e.code === 'KeyC') showLab()
    else if (one && e.code === 'KeyN') showLab('ai')
    else if (one && mode === 'menu' && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault()
      start(false)
    } else if (one && mode === 'menu' && e.code === 'KeyP' && !race) start(true)
    else if (mode === 'play') {
      if (e.code === 'KeyP' && one && !sim.playback && !partner && !sim.relay && !sim.post && !race)
        setAuto(!auto && !neural && !teacher)
      if (e.code === 'KeyG' && one) pickGate()
      if (e.code === 'KeyB' && one && sim.state.cut) pickGate(!!sim.post || !sim.state.aimingCut)
      if (e.code === 'KeyR') destination = null
      if (
        [
          'KeyW',
          'KeyS',
          'KeyA',
          'KeyD',
          'ArrowLeft',
          'ArrowUp',
          'ArrowDown',
          'ArrowRight',
          'Space',
          'ShiftLeft',
          'ShiftRight',
          'KeyR',
        ].includes(e.code)
      ) {
        e.preventDefault()
        if (one && !sim.playback && !['Space', 'KeyR', 'ShiftLeft', 'ShiftRight'].includes(e.code))
          setAuto(false)
        keys.add(e.code)
      }
    }
  }
  function point(e) {
    if ((mode !== 'play' && mode !== 'photo') || drag || (sim.playback && mode === 'play')) return
    if (mode === 'play' && e.pointerType === 'mouse' && e.button !== 0) return
    if (mode === 'play') setAuto(false)
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: orbit?.yaw, pitch: orbit?.pitch }
    if (mode === 'play') {
      $('stick').hidden = false
      $('stick').style.left = e.clientX - 51 + 'px'
      $('stick').style.top = e.clientY - 51 + 'px'
    }
  }
  function move(e) {
    if (e.pointerId !== drag?.id) return
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y
    if (mode === 'photo') {
      orbit.yaw = drag.yaw - x * 0.009
      orbit.pitch = clamp(drag.pitch + y * 0.007, -0.3, 1.35)
      needsDraw = true
    } else {
      thumbX = clamp(x / 50, -1, 1)
      thumbY = clamp(-y / 50, -1, 1)
      $('stick').firstElementChild.style.transform = `translate(${thumbX * 32}px,${-thumbY * 32}px)`
    }
  }
  function release(e) {
    if (e.pointerId !== drag?.id) return
    drag = null
    thumbX = thumbY = 0
    $('stick').hidden = true
    $('stick').firstElementChild.style.transform = ''
  }
  const commands = {
    play: () => start(),
    demo: () => start(true),
    pair: () => {
      $('flightRole').value = 'pair'
      showLab('ai')
    },
    target: () => pickGate(sim.state.aimingCut),
    shortcut: () => pickGate(!!sim.post || !sim.state.aimingCut),
    auto: () => {
      setAuto(!auto && !neural && !teacher)
      $('auto').blur()
    },
    retry: () => {
      const { pilot, brain, course, role, wing, post } = retryOptions
      start(pilot, false, brain, course, role, wing, post)
    },
    menu,
    pause,
    ai: () => {
      $('flightRole').value = 'solo'
      showLab('ai')
    },
    resume: () => change('play'),
    replay: () => start(false, true),
    code: () => showLab(),
    benchmark: () => showLab('bench'),
    fullscreen: full,
    settings,
    openTune: settings,
    applySettings,
    closeLab: () => change(from),
    closeSettings: () => change(from),
    photo,
    leavePhoto,
    shot: takeShot,
  }
  for (const [id, action] of Object.entries(commands)) $(id).onclick = action
  for (const [id, fn] of [
    ['touchBoost', v => (touchFire = v)],
    [
      'touchRewind',
      v => {
        touchBack = v
        if (v) destination = null
      },
    ],
  ]) {
    const el = $(id)
    el.onpointerdown = e => {
      el.setPointerCapture(e.pointerId)
      fn(true)
    }
    el.onpointerup = el.onlostpointercapture = el.onpointercancel = () => fn(false)
  }
  canvas.onpointerdown = point
  canvas.onpointermove = move
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release
  canvas.addEventListener(
    'wheel',
    e => {
      if (orbit) {
        e.preventDefault()
        orbit.zoom = clamp(orbit.zoom + e.deltaY * 0.023, 10, 48)
        needsDraw = true
      }
    },
    { passive: false },
  )
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault()
    contextLost = true
    pause()
    notify('Graphics paused. Waiting for the context to recover.')
  })
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
    resize()
    notify('Graphics restored.')
  })
  if (!document.fullscreenEnabled) $('fullscreen').hidden = true
  document.addEventListener('fullscreenchange', () => {
    $('fullscreen').innerHTML = icon(document.fullscreenElement ? 'exit' : 'full')
    resize()
  })
  window.addEventListener('resize', resize)
  window.addEventListener('keydown', keyboard)
  window.addEventListener('keyup', e => keys.delete(e.code))
  window.addEventListener('blur', () => {
    resetInput()
    if (!fixed) pause()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      view.display.pause()
      if (!fixed) pause()
    }
    last = 0
  })
  window.addEventListener('pagehide', event => {
    view.display.pause()
    if (event.isTrusted && !event.persisted) view.dispose()
  })
  function inputs() {
    const down = (a, b) => +(keys.has(a) || keys.has(b))
    const { clock, energy } = sim.state
    return {
      x: down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + thumbX,
      y: down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') + thumbY,
      boost:
        touchFire ||
        keys.has('Space') ||
        keys.has('ShiftLeft') ||
        keys.has('ShiftRight') ||
        (auto && energy > 0.09 && clock % 5.35 > 3.1),
      rewind: keys.has('KeyR') || touchBack,
      auto,
      brain: neural,
      partner,
      teacher,
      destination,
    }
  }
  function hud(s, aim) {
    const direct = !sim.playback && !neural && !teacher && !auto
    const focused = destination?.gate === s.gate
    $('target').disabled = !direct
    $('target').classList.toggle('focused', focused)
    $('target').classList.toggle('alternate', s.aimingCut)
    $('target').setAttribute('aria-pressed', String(focused))
    $('wingLine').hidden = !s.paired && !s.sending
    if (s.sending) $('wingLine').textContent = 'First flight · ' + s.hits + ' / 24'
    else if (s.receiving)
      $('wingLine').textContent =
        'Together ' +
        s.jointHits +
        ' / 24   ·   ' +
        (s.cut
          ? 'Gold open'
          : s.gate === 23
            ? 'Final gate'
            : s.gate % 4 === 3 || s.gate > 19
              ? 'Pink ' + s.partnerHits + ' / 24'
              : Math.min(2, s.charge) + ' / 2 links')
    else if (s.paired)
      $('wingLine').textContent =
        'Together ' + s.jointHits + ' / 24    ·    ' + 'Wingman ' + s.partnerHits + ' / 24'
    $('shortcut').hidden = !s.cut || !!sim.playback
    if (s.cut) {
      $('shortcut').textContent = s.aimingCut ? 'Back to turquoise' : 'Gold gate · −90 m'
      $('shortcut').setAttribute('aria-pressed', String(s.aimingCut))
    }
    $('routeHelp').hidden = !direct || focused || s.gate > 0 || s.cut || !!drag || keys.size > 0
    if (!$('routeHelp').hidden)
      $('routeHelp').textContent = s.sending
        ? 'Select the pink marker to steer.'
        : s.paired
          ? 'Your gates are turquoise. Select the marker.'
          : 'Select the marker or drag to steer.'
    $('sector').textContent =
      (sim.playback ? 'REPLAY · ' : '') + 'SECTOR ' + pad(s.stage + 1) + ' / 03'
    $('zone').textContent = names()[s.stage]
    $('gateN').textContent = 'Gate ' + pad(Math.min(24, s.gate + 1)) + ' / 24'
    if (race) [$('sector').textContent, $('gateN').textContent] = race.hud(s)
    $('elapsed').textContent = clock(s.clock)
    $('speed').textContent = Math.round(3.6 * s.speed)
    charge.style.transform = 'scaleX(' + s.energy + ')'
    $('battery').classList.toggle('alert', s.locked)
    $('score').textContent = number(s.score)
    $('mult').textContent = '×' + s.multiplier
    for (const [i, el] of segments.entries()) el.className = i < s.shield ? 'hit' : 'miss'
    for (const [i, el] of track.entries()) {
      const type =
        i === s.gate
          ? 'current'
          : i < s.gate
            ? sim.arrays['ring.result'][i] < 0
              ? 'miss'
              : 'hit'
            : ''
      const progress = s.receiving && sim.relay.gates[i] < 0 ? type + ' alone' : type
      if (el.className !== progress) el.className = progress
    }
    const back = !race && (keys.has('KeyR') || touchBack)
    $('event').style.opacity = back ? 1 : Math.min(1, s.flash * 3)
    hit.textContent = back
      ? 'Rewind'
      : s.paired && s.gate > 0 && sim.arrays['ring.shortened'][s.gate - 1]
        ? '90 m saved'
        : s.lastEvent === 2
          ? 'Perfect'
          : s.lastEvent === 1
            ? 'Clear'
            : 'Miss'
    receipt.textContent = back
      ? (sim.history.length / 120).toFixed(1) + ' s'
      : s.award
        ? '+' + number(s.award)
        : '−1 shield'
    $('impact').style.setProperty('--hit', s.lastEvent < 0 ? '#ff3e1a' : '#48fffb')
    $('impact').style.opacity = back ? 0.27 : s.flash * s.flash * (s.lastEvent < 0 ? 0.85 : 0.43)
    const w = innerWidth,
      h = innerHeight,
      x = clamp(aim.tx, 39, w - 39),
      y = clamp(aim.ty, w < h ? Math.min(h * 0.4, 185) : 98, h - (w < h ? 185 : 108))
    const off = x !== aim.tx || y !== aim.ty
    $('target').hidden = !aim.visible || s.remaining < 9
    $('target').classList.toggle('off', off)
    $('target').style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)'
    $('target').firstElementChild.style.transform =
      'rotate(' + Math.atan2(aim.ty - h / 2, aim.tx - w / 2) + 'rad)'
    $('target').lastElementChild.textContent = Math.max(0, Math.round(s.remaining)) + ' m'
    if (sim.post) office.update(s, focused)
    $('metrics').hidden = !telemetry
    if (telemetry)
      $('metrics').textContent =
        `${Math.round(fps)} FPS  ·  ${supportsSIMD() ? 'SIMD' : 'scalar'}\n${number(sim.density)} particles\nSimulation ${lastCost.toFixed(2)} ms\nSwarm memory ${(sim.motes.manifest.memory / 1048576).toFixed(1)} MiB`
  }
  function draw() {
    const s = sim.state
    s.orbit = orbit
    const aim = view.draw(s, sim.motes, sim.lightChange)
    if (mode === 'play') hud(s, aim)
    needsDraw = false
  }
  function advance(dt, override) {
    if (contextLost) return
    if (!['menu', 'play'].includes(mode)) {
      if (needsDraw) draw()
      return
    }
    const begin = performance.now(),
      input = mode === 'play' ? override || inputs() : null
    if (input?.rewind || sim.profile !== profile) validRun = false
    const waiting =
      sim.post &&
      input &&
      !sim.steps &&
      !sim.playback &&
      !input.x &&
      !input.y &&
      !input.destination &&
      !input.boost
    const s = sim.advance(dt, waiting ? null : input)
    simCost += performance.now() - begin
    if (destination && destination.gate !== s.gate) destination = null
    if (mode === 'play') sound.frame(s)
    draw()
    if (!s.outcome || mode !== 'play') return
    if (!race) stop(true)
    else if (s.outcome < 0 || !race.next()) race.end(s)
  }
  function frame(t) {
    try {
      const dt = last ? Math.max(0, (t - last) * 0.001) : 0
      last = t
      if (dt && (mode === 'play' || mode === 'menu')) {
        spent += dt
        frames++
        if (spent > 0.79) {
          fps = frames / spent
          lastCost = simCost / frames
          spent = frames = simCost = 0
        }
      }
      if (!document.hidden && !contextLost) {
        const moving = mode === 'menu' || mode === 'play'
        view.display.begin(t, moving)
        try {
          advance(dt)
        } finally {
          view.display.end()
        }
      }
      requestAnimationFrame(frame)
    } catch (e) {
      fatal(e)
    }
  }
  menu()
  resize()
  advance(0)
  $('loading').hidden = true
  if (search.get('campaign') === '1' && !search.get('lab')) {
    office.resume()
    advance(0)
  } else if (search.get('relay') === '1' && !search.get('lab')) room.open()
  if (search.get('lab'))
    showLab(
      ['bench', 'ai', 'examples', 'study'].includes(search.get('lab'))
        ? search.get('lab')
        : 'profile',
    )
  if (fixed || search.has('test')) {
    window.demo = {
      sim,
      view,
      advance,
      draw,
      start,
      stop,
      menu,
      showLab,
      change,
      photo,
      settings,
      get mode() {
        return mode
      },
      get fps() {
        return fps
      },
      setOrbit(yaw, pitch, zoom) {
        orbit = yaw == null ? null : { yaw, pitch, zoom }
        draw()
      },
    }
  }
  if (!fixed) requestAnimationFrame(frame)
}
try {
  launch()
} catch (e) {
  fatal(e)
}
