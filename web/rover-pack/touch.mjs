// The steering pad and the pedals share their input code with the test pad
// in Settings. No position or input data goes into a player profile.
import { thumbs } from './thumbs.mjs'
import { lampsLit } from './startgate.mjs'
import { offline } from './app/offline.mjs'
import { VERSION } from './version.mjs'
import { money } from './decals.mjs'
import { balance } from './wallet.mjs'
import { tilt } from './tilt.mjs'
import { translated } from './i18n/runtime.mjs'

const arrow =
  '<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M22 4 9 16l13 12" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/></svg>'

function fit(bank, options) {
  bank.classList.toggle('mirrored', options.swap)
  bank.classList.toggle('digital', options.buttons)
  bank.classList.toggle('latch', options.latch)
  bank.classList.toggle('single', options.stick)
  bank.dataset.size = ['small', 'normal', 'large'][options.size]
}

// Shared by race setup and Settings. The latter also has a live test surface.
export function gripSwitch(stick) {
  const choice = (id, label, on) =>
    `<button type="button" data-act="grip:${id}" aria-pressed="${on}">${label}</button>`
  return `<div class="grip-switch" role="group" aria-label="Driving controls">
    ${choice('pedals', 'Pedals', !stick)}${choice('stick', 'One thumb', stick)}
  </div>`
}

function stickControl(bank, turbo, coast) {
  const drive = document.createElement('button')
  drive.type = 'button'
  drive.className = 'thumb-drive'
  drive.dataset.hold = 'stick'
  const slow = coast ? 'Coast' : 'Brake'
  drive.setAttribute(
    'aria-label',
    'Hold to drive, slide sideways to steer, down to ' +
      slow.toLowerCase() +
      (turbo ? ', up for turbo' : ''),
  )
  drive.innerHTML = `<span class="stick-axis" aria-hidden="true">
    ${arrow}<i></i>${arrow}
    <span class="stick-cap"></span>
  </span>
  <span class="stick-up">${turbo ? '↑ Turbo' : 'Hold to drive'}</span>
  <span class="stick-down">↓ ${slow}</span>`
  bank.append(drive)
  const up = drive.querySelector('.stick-up')
  let power, turn
  function show(s) {
    const next =
      s.turn === null ? 'idle' : s.brake ? 'brake' : s.turbo ? 'turbo' : s.gas ? 'gas' : 'coast'
    if (power !== next) {
      power = drive.dataset.power = next
      up.textContent =
        next === 'idle'
          ? turbo
            ? 'Hold to drive · ↑ Turbo'
            : 'Hold to drive'
          : next === 'brake'
            ? slow
            : next === 'coast'
              ? 'Coast'
              : next === 'turbo'
                ? 'Turbo'
                : turbo
                  ? 'Gas · ↑ Turbo'
                  : 'Gas'
    }
    const value = Math.round((s.turn || 0) * 100)
    if (turn !== value) drive.style.setProperty('--steer', (turn = value) / 100)
  }
  function geometry() {
    const { width, height } = drive.getBoundingClientRect()
    return {
      travel: Math.max(38, Math.min(68, width * 0.235)),
      stroke: Math.max(31, Math.min(52, height * 0.36)),
      turbo,
    }
  }
  return { show, geometry }
}

/** Measure on contact, never on a frame or in response to pointermove. */
function connect(bank, pad, options, feedback, coast = false) {
  const [wheel, pedals] = bank.children
  wheel.className = 'wheel-pad'
  pedals.className = 'drive-pad'
  const controls = Object.fromEntries(
    [...bank.querySelectorAll('[data-hold]')].map(b => [b.dataset.hold, b]),
  )
  const { left, right, gas, brake, turbo } = controls
  const stick = stickControl(bank, !!turbo || bank.classList.contains('practice'), coast)
  left.innerHTML = right.innerHTML = arrow
  wheel.insertAdjacentHTML('beforeend', '<i class="rack"></i><i class="grip"></i>')
  gas.innerHTML = '<i></i><b>Gas</b>'
  brake.innerHTML = '<i></i><b>Brake</b>'
  const caption = gas.lastChild
  let message
  function show() {
    const s = pad.state
    if (options.stick) return stick.show(s)
    left.classList.toggle('pressed', s.turn < 0)
    right.classList.toggle('pressed', s.turn > 0)
    wheel.style.setProperty('--turn', s.turn || 0)
    wheel.classList.toggle('tracking', s.turn !== null)
    gas.classList.toggle('pressed', s.gas)
    brake.classList.toggle('pressed', s.brake)
    turbo?.classList.toggle('pressed', s.turbo)
    const word = options.latch ? (s.locked ? 'Gas on' : 'Tap gas') : 'Gas'
    if (message !== word) {
      message = word
      caption.textContent = translated(word)
    }
    if (options.latch) gas.setAttribute('aria-pressed', String(s.locked))
    else gas.removeAttribute('aria-pressed')
  }
  function geometry(key) {
    if (key === 'stick') return stick.geometry()
    if (key === 'left' || key === 'right') return wheel.getBoundingClientRect()
    const a = brake.getBoundingClientRect()
    const b = gas.getBoundingClientRect()
    const mirror = b.x < a.x
    return {
      split: mirror ? (b.right + a.left) / 2 : (a.right + b.left) / 2,
      boost: turbo ? (turbo.getBoundingClientRect().bottom + b.top) / 2 : undefined,
      mirror,
    }
  }
  bank.addEventListener('contextmenu', e => e.preventDefault())
  bank.addEventListener('pointerdown', e => {
    const button = e.target.closest('[data-hold]')
    if (!button || e.button !== 0) return
    // Keep the original keyboard and controller reader. Its touch reader
    // must not also latch the first button for the rest of this gesture.
    e.stopPropagation()
    e.preventDefault()
    const key = button.dataset.hold
    try {
      button.setPointerCapture(e.pointerId)
    } catch {
      return
    }
    if (!pad.down(e.pointerId, key, geometry(key), e.clientX, e.clientY)) return
    show()
    feedback(8)
  })
  bank.addEventListener('pointermove', e => {
    const { brake, turbo } = pad.state
    if (!pad.move(e.pointerId, e.clientX, e.clientY)) return
    if (pad.state.brake && !brake) feedback(10)
    else if (pad.state.turbo && !turbo) feedback(14)
    show()
  })
  const end = e => {
    if (pad.up(e.pointerId, e.type !== 'pointerup')) show()
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    bank.addEventListener(event, end)
  return () => {
    fit(bank, options)
    show()
  }
}

/** A wake request may finish after another page has opened. Keep at most one. */
export function screenLight(api) {
  let light
  let waiting = false
  let on = false
  return async wanted => {
    on = wanted
    if (!api || waiting) return
    if (!on) {
      const was = light
      light = null
      await was?.release().catch(() => {})
    } else if (!light || light.released) {
      waiting = true
      try {
        const next = await api.request('screen')
        if (on) light = next
        else await next.release()
      } catch {
        // Low power mode and embedded games may decline.
      } finally {
        waiting = false
      }
    }
  }
}

// On phones the software keyboard often covers part of the layout viewport.
// Only lift a field that the browser hasn't already brought into view. Keep
// the field and the action beside it together, without resizing the WebGL view.
function fitKeyboard(ui, viewport) {
  if (!viewport) return
  let shift = 0
  let pending = false
  function align() {
    pending = false
    const field = document.activeElement
    let next = 0
    if (
      viewport.height < innerHeight - 8 &&
      viewport.scale <= 1.01 &&
      ui.contains(field) &&
      !field.closest('dialog.room-chat') &&
      field.matches('input:not([type]), input[type="text"], textarea')
    ) {
      const group = field.closest('.friends-row, .first-name')?.getBoundingClientRect()
      const box =
        group && group.height <= viewport.height - 16 ? group : field.getBoundingClientRect()
      const top = viewport.offsetTop + 8
      const bottom = viewport.offsetTop + viewport.height - 8
      next = Math.round(Math.max(top - box.top + shift, Math.min(0, bottom - box.bottom + shift)))
    }
    if (next === shift) return
    shift = next
    ui.style.translate = shift ? `0 ${shift}px` : ''
  }
  function request() {
    if (!pending) requestAnimationFrame(align)
    pending = true
  }
  ui.addEventListener('focusin', request)
  ui.addEventListener('focusout', request)
  viewport.addEventListener('resize', request)
  viewport.addEventListener('scroll', request)
  return align
}

export function touch(host, pack) {
  const { ui, h } = host
  const prefs = pack.profile.touch
  const pad = thumbs(prefs)
  const previewTouch =
    location.hostname === '127.0.0.1' && new URLSearchParams(location.search).get('touch') === '1'
  const handheld =
    previewTouch || navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches
  if (previewTouch) host.settings().touch = true
  document.documentElement.classList.toggle('handheld', handheld)
  const keyboard = handheld && fitKeyboard(ui, window.visualViewport)
  const light = screenLight(navigator.wakeLock)
  const wake = () =>
    light(
      handheld &&
        prefs.awake &&
        !document.hidden &&
        host.screen() === 'race' &&
        !host.race()?.watch,
    )
  const copy = offline(host, pack)
  const motion = tilt(host, pack)
  const progress = document.getElementById('progress')
  function connected(room) {
    if (!progress) return
    let text = progress.querySelector('.loading-count')
    if (!room?.total || room.status !== 'loading') {
      text?.remove()
      return
    }
    if (!text) {
      text = document.createElement('span')
      text.className = 'loading-count'
      text.setAttribute('role', 'status')
      progress.querySelector('small').after(text)
    }
    text.textContent = 'Drivers ready  ' + room.loaded + ' / ' + room.total
  }
  pack.net?.on(event => {
    if (event.type === 'loading' && host.screen() === 'loading') connected(pack.net.room)
  })
  function loading(track) {
    connected(pack.net?.room)
    if (!handheld || !progress || !track?.nodes?.length) return
    const card = document.createElement('div')
    card.className = 'loading-grid'
    const home = host.list[track.id]
    const photo = home && !navigator.connection?.saveData ? host.asset(host.shot(track.id)) : null
    if (photo) card.style.backgroundImage = `url("${photo}")`
    card.setAttribute('aria-hidden', 'true')
    card.innerHTML = host.map(track, true)
    progress.querySelector('.loading-grid')?.remove()
    progress.append(card)
    const detail = document.createElement('span')
    detail.className = 'starting-line'
    detail.textContent = [home && host.islands[home.region], Math.round(track.length) + ' m']
      .filter(Boolean)
      .join(' · ')
    progress.querySelector('.starting-line')?.remove()
    progress.querySelector('small').before(detail)
    // Let the browser paint the track before synchronous scene preparation.
    if (!document.hidden && !host.race()?.net)
      return new Promise(ok => {
        const fallback = setTimeout(ok, 80)
        requestAnimationFrame(() => {
          clearTimeout(fallback)
          setTimeout(ok, 0)
        })
      })
  }
  let redraw
  const clear = () => {
    pad.clear()
    redraw?.()
  }
  let last = -Infinity
  function buzz(ms) {
    if (!prefs.buzz || !navigator.vibrate || document.hidden) return
    const now = performance.now()
    if (now - last < 80) return
    last = now
    try {
      navigator.vibrate(ms)
    } catch {
      /* Optional, including in an embedded game. */
    }
  }
  // Fit the whole rover between the logo and the first action, including
  // safe areas, instead of assuming every upright screen has a phone ratio.
  let home = null
  function frameHome() {
    const logo = ui.querySelector('.wordmark')
    const grid = ui.querySelector('.grid-start')
    if (!logo || !grid) return
    const height = Math.max(1, ui.clientHeight)
    const top = logo.getBoundingClientRect().bottom / height
    const span = Math.max(0.25, grid.getBoundingClientRect().top / height - top)
    home = { y: top + 0.57 * span, lens: (Math.atan(0.204 / span) * 360) / Math.PI }
  }
  // Changing islands replaces the tab strip. Bring back the selected island
  // without moving the list of courses vertically or scrolling the page.
  function showRegion() {
    const tab = ui.querySelector('.circuits .tabs [aria-selected="true"]')
    if (!tab) return
    const row = tab.parentElement
    if (row.scrollWidth <= row.clientWidth) return
    const box = row.getBoundingClientRect()
    const active = tab.getBoundingClientRect()
    row.scrollLeft += active.left - box.left + (active.width - box.width) / 2
  }
  addEventListener('resize', () => {
    if (!handheld) return
    if (host.screen() === 'circuits') showRegion()
    if (host.screen() !== 'home') return
    frameHome()
    host.stage()?.align()
    pack.pit.redraw()
  })
  const sideways = matchMedia('(orientation: landscape)')
  function reorient() {
    if (!handheld) return
    host.clearInputs()
    const race = host.race()
    if (host.screen() === 'race' && race && !race.net && !race.watch && !race.results) host.pause()
  }
  sideways.addEventListener?.('change', reorient)
  // A half turn doesn't change the aspect ratio. A quarter turn already
  // fired the media query; never pause twice if its other event arrives late.
  const orientation = window.screen.orientation
  let angle = orientation?.angle
  orientation?.addEventListener?.('change', () => {
    const flipped = Math.abs(angle - orientation.angle) === 180
    angle = orientation.angle
    if (flipped) reorient()
  })
  document.addEventListener('visibilitychange', wake)
  addEventListener('pagehide', () => {
    clear()
    light(false)
  })
  addEventListener('pageshow', wake)

  const preview = () => {
    const key = (id, name) =>
      `<button type="button" class="pedal ${id}" data-hold="${id}" aria-label="Try ${name}"></button>`
    return `<div class="pedals practice">
      <div>${key('left', 'left')}${key('right', 'right')}</div>
      <div>${key('brake', 'brake')}${key('gas', 'throttle')}</div>
    </div>`
  }
  function options() {
    const check = (key, label) => h.Gi('touch-' + key, label, prefs[key])
    return `<div class="touch-options">
      ${gripSwitch(prefs.stick)}
      <div class="try-drive">${preview()}<p class="wheel-tip"></p></div>
      ${check('swap', 'Steer on the right')}
      ${check('latch', 'Tap to lock gas')}
      ${h.xr('touch-size', 'Control size', prefs.size, [
        [0, 'Small'],
        [1, 'Standard'],
        [2, 'Large'],
      ])}
      ${check('buttons', 'Full steering only')}
      <p class="touch-guide"></p>
    </div>`
  }
  function device() {
    return `<div class="device-settings">
      ${motion.html()}
      ${h.Gi('touch-saver', 'Battery saver', prefs.saver)}
      <p class="device-note">Limit racing and replays to 30 fps. Auto also lowers 3D resolution and effects.</p>
      ${navigator.wakeLock ? h.Gi('touch-awake', 'Keep screen awake', prefs.awake) : ''}
      ${typeof navigator.vibrate === 'function' ? h.Gi('touch-buzz', 'Vibration', prefs.buzz) : ''}
      ${copy.panel()}
      <p class="device-note">Rover Rally · ${VERSION}</p>
    </div>`
  }
  function screen(name) {
    redraw = null
    if (keyboard && ui.style.translate) keyboard()
    motion.screen()
    queueMicrotask(() => pack.sync?.resume())
    wake()
    if (name === 'home' || name === 'garage') queueMicrotask(() => pack.warmRover?.())
    if (handheld && name === 'home') frameHome()
    if (handheld && name === 'circuits') showRegion()
    if (name === 'garage' || (handheld && ['settings', 'skins'].includes(name))) {
      const funds = ui.querySelector('.top .funds')
      if (funds) {
        if (name === 'settings' && host.race()?.net && !host.race().results) {
          funds.textContent = 'Race live'
          funds.classList.add('still-racing')
        } else if (name === 'garage') {
          funds.outerHTML = balance(host.profile().credits)
        } else funds.innerHTML = money(host.profile().credits)
      }
    }
    if (name !== 'settings') return
    if (ui.querySelector('.device-copy')) copy.open()
    const full = ui.querySelector('[data-act="fullscreen"]')
    if (full && !document.fullscreenEnabled) full.hidden = true
    const bank = ui.querySelector('.practice')
    if (!bank) return
    const keys = ui.querySelector('.controls-list')
    const more = document.createElement('details')
    more.className = 'keys-guide'
    more.innerHTML = '<summary>Keyboard &amp; gamepad</summary>'
    keys.before(more)
    more.append(keys)
    const settings = ui.querySelector('.touch-options')
    const hint = ui.querySelector('.wheel-tip')
    const guide = ui.querySelector('.touch-guide')
    const swap = ui.querySelector('[for="toggle-touch-swap"]')
    const toggle = ui.querySelector('[data-option="touch"]')
    const paint = connect(bank, pad, prefs, buzz)
    redraw = () => {
      settings.hidden = !toggle.checked
      more.open = !toggle.checked
      swap.textContent = prefs.stick ? 'Drive on the left' : 'Steer on the right'
      for (const id of ['buttons', 'latch'])
        ui.querySelector('#toggle-touch-' + id).closest('.row').hidden = prefs.stick
      hint.textContent = prefs.stick
        ? 'Hold to drive. Slide left or right to steer. Pull down to brake, push up for turbo.'
        : (prefs.buttons
            ? 'Hold either arrow for a full turn.'
            : 'Slide toward the middle for a gentler turn.') +
          (prefs.latch
            ? ' Tap gas again to coast. Braking overrides the lock.'
            : ' Hold gas and slide across to brake.')
      guide.textContent =
        (prefs.stick
          ? 'Lift to coast. Hold down to reverse. Turbo needs a turbine.'
          : 'Hold the brake to reverse. Slide up from the gas to use an installed turbo.') +
        ' Hold the camera to look back.'
      paint()
    }
    redraw()
  }

  pack.acts.grip = id => {
    if (!ui.querySelector('.grip-switch') || !['pedals', 'stick'].includes(id)) return
    prefs.stick = id === 'stick'
    for (const button of ui.querySelectorAll('.grip-switch button'))
      button.setAttribute('aria-pressed', String(button.dataset.act === 'grip:' + id))
    clear()
    pack.save()
    buzz(12)
  }
  const option = pack.option
  pack.option = (input, key) => {
    if (key === 'touch') clear()
    if (!key?.startsWith('touch-')) return option(input, key)
    const name = key.slice(6)
    if (!Object.hasOwn(prefs, name)) return false
    prefs[name] = name === 'size' ? Number(input.value) : input.checked
    pack.save()
    clear()
    if (name === 'buzz') buzz(20)
    return true
  }
  const read = (input, dt) => pad.read(motion.apply(input, dt), dt)
  pack.touch = {
    handheld,
    read,
    clear,
    screen,
    options,
    device,
    loading,
    get home() {
      return home
    },
  }

  const hud = pack.hud
  pack.hud = (race, base) => {
    const update = hud(race, base)
    const root = ui.querySelector('.hud.touch')
    if (!root || race.watch) return update
    const bank = root.querySelector('.pedals')
    fit(root, prefs)
    redraw = connect(bank, pad, prefs, buzz, race.plan?.rule === 'nobrake')
    if (!prefs.stick) motion.race(bank)
    if (race.plan?.rule === 'nobrake') {
      const brake = bank.querySelector('.brake')
      brake.querySelector('b').textContent = 'Coast'
      brake.setAttribute('aria-label', 'Coast')
    }
    redraw()
    let count = -1
    let boost = false
    let level = -1
    const indicator = document.createElement('i')
    indicator.className = 'lap-line'
    root.querySelector('.position').append(indicator)
    const skip = document.createElement('button')
    skip.className = 'skip-flight'
    skip.dataset.act = 'skip'
    skip.innerHTML = 'Skip ' + host.icon('arrow')
    root.append(skip)
    pack.language?.scan(bank)
    pack.language?.scan(skip)
    const number = root.querySelector('#count')
    number.insertAdjacentHTML(
      'beforeend',
      '<i class="lights" aria-hidden="true">' + '<i></i>'.repeat(5) + '</i>',
    )
    const lamps = number.querySelector('.lights').children
    let lit = -1
    return (state, countdown, net, quiet) => {
      update(state, countdown, net, quiet)
      const car = state.race.cars[state.me]
      const step = countdown > 3.02 ? 4 : countdown <= 0 ? 0 : Math.min(3, Math.ceil(countdown))
      const on = lampsLit(countdown)
      if (lit !== on) {
        lit = on
        for (let i = 0; i < lamps.length; i++) lamps[i].classList.toggle('on', i < on)
      }
      if (step !== count) {
        if (step === 0 && count > 0) buzz(24)
        count = step
        root.dataset.lights = step
        skip.hidden = step !== 4 || !!state.net || !state.plan?.flight
      }
      const progress = Math.round(
        200 * Math.min(1, Math.max(0, car.progress / race.track.length - car.lap)),
      )
      if (level !== progress) indicator.style.transform = 'scaleX(' + (level = progress) / 200 + ')'
      if (boost !== car.boost > 0) {
        boost = !boost
        if (boost) buzz(16)
      }
    }
  }
}
