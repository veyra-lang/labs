// The last row of the device orientation rotation matrix gives world up
// in device axes. Project down onto the *screen's* right edge, so the same
// gesture works with either end of a phone up or a landscape-native tablet.
// https://www.w3.org/TR/orientation-event/#worked-example
const RAD = Math.PI / 180
export function roll(beta, gamma, angle = 0) {
  if (![beta, gamma, angle].every(Number.isFinite)) return null
  const x = Math.cos(beta * RAD) * Math.sin(gamma * RAD)
  const y = Math.sin(beta * RAD)
  const side = x * Math.cos(angle * RAD) + y * Math.sin(angle * RAD)
  return Math.asin(Math.max(-1, Math.min(1, side))) / RAD
}

export function lean(degrees) {
  // A two degree quiet zone, full steering by 26 degrees.
  const part = Math.max(0, Math.min(1, (Math.abs(degrees) - 2) / 24))
  return part ? Math.sign(degrees) * part * (0.68 + 0.32 * part) : 0
}

/** Session only. Never request a sensor on load. The only other output
 * besides steering is the local gauge in Settings. */
export function tilt(host, pack) {
  const sensor = window.DeviceOrientationEvent
  const capable = !!sensor && window.isSecureContext
  const hint = 'Hold the screen straight and tap Enable. You can still steer with the arrows.'
  let message = hint
  let mode = 'off'
  let active = false
  let zero = null,
    angle = null,
    last = null,
    wanted = 0,
    steer = 0
  let timer
  let panel, needle, wheel
  function centre() {
    zero = null
    steer = wanted = 0
    last = null
    gauge(0)
  }
  let shown = 0
  function gauge(turn) {
    const next = Math.round(turn * 100)
    if (next === shown) return
    shown = next
    const node = needle ?? wheel
    if (node) node.style.setProperty('--tilt', next / 100)
  }
  function paint() {
    if (!panel) return
    panel.querySelector('[role=status]').textContent = message
    panel.querySelector('[data-act="tilt:on"]').hidden = mode !== 'off'
    panel.querySelector('[data-act="tilt:off"]').hidden = mode === 'off'
    panel.querySelector('[data-act="tilt:center"]').hidden = mode !== 'on'
    needle.hidden = mode !== 'on'
  }
  function sample(e) {
    const orientation = window.screen.orientation?.angle ?? window.orientation ?? 0
    const value = roll(e.beta, e.gamma, orientation)
    if (value === null) return
    if (orientation !== angle || zero === null) {
      angle = orientation
      zero = value
      mode = 'on'
      clearTimeout(timer)
      message = 'Tilt left or right to steer. Hold level and tap Center to reset.'
      paint()
    }
    wanted = lean(value - zero)
    last = performance.now()
    if (needle) gauge(wanted)
  }
  function stop(reason) {
    clearTimeout(timer)
    message = reason
    mode = 'off'
    centre()
    listen()
    paint()
  }
  function listen() {
    const on = (mode === 'on' || mode === 'waiting') && !document.hidden && (!!panel || !!wheel)
    if (active === on) return
    active = on
    if (active) addEventListener('deviceorientation', sample)
    else {
      removeEventListener('deviceorientation', sample)
      wanted = steer = 0
      last = null
      gauge(0)
    }
  }
  async function enable() {
    if (!capable || mode !== 'off') return
    message = 'Waiting for motion access…'
    mode = 'asking'
    paint()
    try {
      if (sensor.requestPermission && (await sensor.requestPermission()) !== 'granted')
        return stop('Motion access is off. The arrows still work.')
    } catch {
      return stop('Could not access motion. The arrows still work.')
    }
    if (mode !== 'asking' || !panel) return stop(hint)
    mode = 'waiting'
    message = 'Hold your device level…'
    paint()
    listen()
    timer = setTimeout(() => stop('No motion detected. Use the arrows or try again.'), 3000)
  }
  pack.acts.tilt = action => {
    if (action === 'on') return void enable()
    if (action === 'off') return stop(hint)
    if (action === 'center') {
      centre()
      message = 'Hold your device level…'
      paint()
    }
  }
  document.addEventListener('visibilitychange', listen)
  return {
    html: () =>
      capable && host.settings().touch
        ? `<section class="lean-controls">
      <h2 class="subhead">Tilt steering</h2>
      <p class="device-note" role="status"></p>
      <div class="lean-meter" aria-hidden="true" hidden></div>
      <div class="copy-buttons">
        <button class="tab" data-act="tilt:on">Enable</button>
        <button class="tab" data-act="tilt:center" hidden>Center</button>
        <button class="tab" data-act="tilt:off" hidden>Turn off</button>
      </div>
    </section>`
        : '',
    screen() {
      panel = host.ui.querySelector('.lean-controls')
      needle = panel?.querySelector('.lean-meter')
      wheel = null
      shown = 0
      if (!panel && mode !== 'on') stop(hint)
      listen()
      paint()
    },
    race(bank) {
      if (mode !== 'on') return
      wheel = bank.querySelector('.wheel-pad')
      wheel.classList.add('tilting')
      listen()
    },
    apply(input, dt) {
      if (!active || !wheel) return input
      const turn = last !== null && performance.now() - last < 1000 ? wanted : 0
      steer += (turn - steer) * -Math.expm1(-dt * 24)
      if (Math.abs(steer) < 0.004) steer = 0
      if (!input.steer) input.steer = steer
      gauge(steer)
      return input
    },
  }
}
