import { program } from './gen/shader.mjs'
import { studio, button, icon, gesture, clamp } from '../coral/interface.mjs'
import {
  scenes,
  copy,
  valid,
  pose,
  parameters,
  move,
  changeCamera,
  clearance,
  normalize,
} from './state.mjs'

export default async function bulb(app) {
  document.body.classList.add('bulb')
  const { extra, $, e } = app
  const powers = [4, 6, 8, 10]
  const slider = (
    id,
    name,
    low,
    high,
    step,
  ) => `<label class="fb-slider"><span>${name}</span><output id="fb-${id}-value"></output>
    <input type="range" min="${low}" max="${high}" step="${step}" id="fb-${id}"></label>`
  extra.innerHTML = (() => {
    const titles = [
      'Amber core',
      'Frost shelf',
      'Hollows',
      'Sun flower',
      'Cross-section',
      'Close approach',
    ]
    const themes = ['Moss', 'Amber', 'Ice']
    const label = 'The Eighth Fold'

    return `
    <div id="fb-layout">
      <aside id="fb-model" aria-label="Fractal controls">
        <select id="fb-scene" aria-label="View preset">
          ${titles.map((title, i) => '<option value="' + i + '">' + title + '</option>').join('')}
          <option value="-1" disabled>Custom view</option>
        </select>
        <div class="fb-power">
          <div class="fb-current"><span>Power</span><strong id="fb-power"></strong></div>
          <div class="fb-buttons" role="group" aria-label="Power">
            ${powers.map(n => '<button id="fb-p' + n + '">' + n + '</button>').join('')}
          </div>
        </div>
        <div class="fb-tune">
          ${slider('twist', 'Twist', -0.85, 0.85, 0.01)}
          ${slider('cut', 'Cut plane', -0.98, 1.6, 0.01)}
          ${slider('lens', 'Field of view', 0.14, 1.5, 0.01)}
        </div>
        <div class="fb-themes" role="group" aria-label="Material">
          ${themes.map((name, i) => '<button id="fb-t' + i + '"><i></i><span>' + name + '</span></button>').join('')}
        </div>
        <button id="fb-spin"><i></i><span></span></button>
      </aside>

      <section id="fb-stage" aria-label="${label}">
        <div id="fr-view" role="group" tabindex="0" aria-label="Drag to rotate the fractal"></div>
        <div class="fb-camera">
          <button id="fb-orbit">Orbit</button>
          <button id="fb-fly">Fly</button>
        </div>
        <div class="fb-dolly">
          ${button('fb-home', 'target', 'Return to object')}
          ${button('fb-in', 'plus', 'Move closer')}
          ${button('fb-out', 'minus', 'Move away')}
        </div>
        <div id="fb-pad" hidden>
          ${button('fb-a', 'back', 'Move left')}
          ${button('fb-w', 'up', 'Forward')}
          ${button('fb-d', 'next', 'Move right')}
          <button id="fb-q">Rise</button>
          ${button('fb-s', 'down', 'Back')}
          <button id="fb-e">Fall</button>
        </div>
        <div class="fb-readout">
          <div id="fb-hint"></div>
          <div id="fr-stats"></div>
        </div>
        <div id="fr-progress"></div>
      </section>
    </div>`
  })()

  const host = $('fr-view'),
    held = new Set()
  let config = copy(scenes[0]),
    ui,
    spinning = false,
    moving = false,
    lastWarning = 0
  const flight = () => config.camera === 'fly'
  const sliders = ['twist', 'cut', 'lens']
  const lens = () =>
    config.lens * Math.max(1, (0.995 * host.clientHeight) / Math.max(1, host.clientWidth))
  function frame() {
    const args = parameters(e, config)
    args[7] = lens()
    return { args }
  }
  function value(key) {
    if (key === 'lens') return Math.round((360 * Math.atan(lens() / 2)) / Math.PI) + '°'
    if (key === 'cut' && config.cut > 1.3) return 'Off'
    return (config[key] > 0 ? '+' : '') + config[key].toFixed(2)
  }
  function panel() {
    $('fb-power').textContent = String(config.power).padStart(2, '0')
    for (const n of powers) $('fb-p' + n).setAttribute('aria-pressed', String(config.power === n))
    for (let i = 0; i < 3; i++)
      $('fb-t' + i).setAttribute('aria-pressed', String(config.theme === i))
    for (const key of sliders) {
      const el = $('fb-' + key)
      el.value = String(config[key])
      $('fb-' + key + '-value').textContent = value(key)
      el.setAttribute('aria-valuetext', value(key))
    }
    $('fb-orbit').setAttribute('aria-pressed', String(!flight()))
    $('fb-fly').setAttribute('aria-pressed', String(flight()))
    $('fb-pad').hidden = !flight()
    $('fb-stage').classList.toggle('flight', flight())
    $('fb-hint').textContent = flight()
      ? 'WASD · Q and E · drag to look'
      : 'Drag to rotate. Pinch or scroll to zoom.'
    $('fb-spin').setAttribute('aria-pressed', String(spinning))
    $('fb-spin').querySelector('i').innerHTML = icon(spinning ? 'pause' : 'play')
    $('fb-spin').querySelector('span').textContent = spinning ? 'Stop orbit' : 'Auto orbit'
  }
  function pause() {
    held.clear()
    if (spinning) {
      spinning = false
      panel()
    }
    moving = false
  }
  function refresh(draft = false) {
    $('fb-scene').value = '-1'
    panel()
    ui?.draw(draft)
  }
  function select(index) {
    pause()
    config = copy(scenes[index])
    $('fb-scene').value = String(index)
    panel()
    ui?.draw(false)
  }
  function home() {
    pause()
    changeCamera(e, config, 'orbit')
    config.yaw = 0.38
    config.pitch = 0.17
    config.distance = 2.95
    config.lens = 0.91
    refresh()
  }
  function camera(mode) {
    pause()
    changeCamera(e, config, mode)
    panel()
    ui?.draw(false)
  }
  function safeShape() {
    if (flight() && clearance(e, config) < 0.0008) {
      home()
      app.say('Camera moved outside the new surface')
    }
  }
  function shift(side, up, forward) {
    if (!move(e, config, side, up, forward) && performance.now() - lastWarning > 2500) {
      lastWarning = performance.now()
      app.say('Flight boundary. Back away or use the target.')
    }
  }
  function rotate(dx, dy, point) {
    if (spinning) pause()
    const amount = (config.lens / Math.max(1, point.h)) * (flight() ? 1.5 : 3.1)
    config.yaw = normalize(config.yaw - dx * amount)
    config.pitch = clamp(config.pitch - dy * amount, -1.54, 1.54)
    $('fb-scene').value = '-1'
    ui?.draw(true)
  }
  function zoom(factor) {
    if (flight()) shift(0, 0, clamp((1 - factor) * 0.53, -0.24, 0.24))
    else {
      if ((config.distance <= 1.405 && factor < 1) || (config.lens < 0.91 && factor > 1))
        config.lens = clamp(config.lens * factor, 0.14, 0.91)
      else config.distance = clamp(config.distance * factor, 1.4, 8)
    }
    refresh(true)
  }
  $('fb-scene').onchange = event => select(Number(event.target.value))
  for (const n of powers)
    $('fb-p' + n).onclick = () => {
      config.power = n
      safeShape()
      refresh()
    }
  for (let i = 0; i < 3; i++)
    $('fb-t' + i).onclick = () => {
      config.theme = i
      refresh()
    }
  for (const key of sliders) {
    const slider = $('fb-' + key)
    slider.oninput = () => {
      config[key] = Number(slider.value)
      safeShape()
      refresh(true)
    }
    slider.onchange = () => ui?.draw(false)
  }
  $('fb-orbit').onclick = () => camera('orbit')
  $('fb-fly').onclick = () => camera('fly')
  $('fb-home').onclick = home
  $('fb-in').onclick = () => zoom(0.82)
  $('fb-out').onclick = () => zoom(1.22)
  $('fb-spin').onclick = () => {
    if (flight()) changeCamera(e, config, 'orbit')
    spinning = !spinning
    panel()
    if (!spinning) ui?.draw(false)
  }
  for (const key of ['w', 'a', 's', 'd', 'q', 'e']) {
    const node = $('fb-' + key)
    node.onpointerdown = event => {
      node.setPointerCapture(event.pointerId)
      held.add(key)
    }
    node.onpointerup = node.onpointercancel = node.onlostpointercapture = () => held.delete(key)
    node.onclick = event => {
      if (!event.detail) {
        shift(
          key === 'a' ? -0.08 : key === 'd' ? 0.08 : 0,
          key === 'q' ? 0.08 : key === 'e' ? -0.08 : 0,
          key === 'w' ? 0.08 : key === 's' ? -0.08 : 0,
        )
        refresh()
      }
    }
  }
  window.addEventListener('blur', () => held.clear())
  gesture(host, { pan: rotate, zoom })
  panel()
  ui = await studio(app, program, {
    get label() {
      return $('fb-stage').getAttribute('aria-label')
    },
    reference: parameters(e, scenes[0]),
    frame,
    resize: panel,
    valid: item => valid(item) && (item.camera === 'orbit' || clearance(e, item) > 0.0007),
    snapshot: () => copy(config),
    pause,
    load(item) {
      config = copy(item)
      $('fb-scene').value = '-1'
      panel()
    },
    get help() {
      return (
        '<p>' +
        'Power multiplies the spherical angles and raises the radius to that power. Twist rotates each step. Lower the cut plane to look inside.' +
        '</p><p>' +
        'Drag to orbit. Zoom with the wheel or pinch. In flight, move with WASD, rise or descend with Q and E, and hold Shift for speed. Arrow keys turn the camera. The target brings you back.' +
        '</p><p>' +
        'Each ray advances by an estimated distance to the surface. Moving views use fewer steps. The full image adds soft shadows and darkens recesses.' +
        '</p>'
      )
    },
  })
  await ui.settled()
  function update(dt) {
    if (!dt || ui.modal) return
    const down = k => Number(held.has(k) || app.keys.has('Key' + k.toUpperCase()))
    const dx = down('d') - down('a'),
      dy = down('q') - down('e'),
      dz = down('w') - down('s')
    const arrow = key => Number(app.keys.has('Arrow' + key))
    const turn = arrow('Right') - arrow('Left'),
      tilt = arrow('Up') - arrow('Down')
    const navigate = dx || dy || dz
    if (!navigate && !turn && !tilt && !spinning) {
      if (moving) {
        moving = false
        ui.draw(false)
      }
      return
    }
    if (navigate && !flight()) camera('fly')
    if (navigate) {
      const fast = app.keys.has('ShiftLeft') || app.keys.has('ShiftRight')
      const speed = ((fast ? 1.7 : 0.6) * dt) / Math.hypot(dx, dy, dz)
      shift(dx * speed, dy * speed, dz * speed)
    }
    config.yaw = normalize(config.yaw + dt * (turn * 0.9 + (spinning ? 0.215 : 0)))
    config.pitch = clamp(config.pitch + dt * tilt * 0.9, -1.54, 1.54)
    moving = true
    $('fb-scene').value = '-1'
    ui.draw(true)
  }
  function key(code, event) {
    if (ui.modal || event.target.closest('button,input,select')) return
    if (code === 'KeyH') home()
    if (code === 'KeyO') camera('orbit')
    if (code === 'KeyF') camera('fly')
  }
  return {
    update,
    key,
    reset: () => select(0),
    pause: isPaused => {
      if (isPaused) pause()
    },
    resize: ui.resize,
    settled: ui.settled,
    snapshot: ui.preset,
    get metrics() {
      return ui.raster.current
    },
    get measurement() {
      return ui.measurement
    },
  }
}
