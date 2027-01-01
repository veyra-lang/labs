import { engineLabel } from './engine-label.mjs'
import { engineOf } from './sound/engines.mjs'
import { listen } from './sound/bench.mjs'
import {
  SCENES,
  ENGINES,
  LIMITS,
  MOTIONS,
  WEATHER,
  encodePreset,
  decodePreset,
  preset,
} from './sound/presets.mjs'
import { VENUES } from './sound/locations.mjs'
import { SURFACES } from './sound/road.mjs'

const TITLE = { engine: 'Engine', road: 'Road', space: 'Space', mix: 'Mix' }
const wave =
  '<svg viewBox="0 0 32 28" aria-hidden="true"><path d="M3 11v6m5-11v16m5-19v22m5-17v12m5-16v20m5-14v8" fill="none" stroke="currentColor" stroke-width="3"/></svg>'

export const button = () =>
  `<button type="button" class="sound-entry" data-act="sound-lab">${wave}<b>Sound lab</b><small>Build &amp; compare</small><span aria-hidden="true">↗</span></button>`

const options = (list, chosen) =>
  Object.entries(list)
    .map(
      ([key, label]) =>
        `<option value="${key}" ${key == chosen ? 'selected' : ''}>${label}</option>`,
    )
    .join('')
const sceneNames = Object.fromEntries(Object.entries(SCENES).map(([k, v]) => [k, v[0]]))
const slots = ['A', 'B']
const engineChoices = Object.fromEntries(
  ['electric', 'petrol', 'diesel', 'v6', 'v8', 'v10', 'v12'].map(key => [key, ENGINES[key]]),
)
const choose = (name, text, items) =>
  `<label class="sl-select"><span>${text}</span><select data-param="${name}">${options(items)}</select></label>`
const choices = (p, key, list) =>
  `<div class="sl-switch sl-${key}">${Object.entries(list)
    .map(
      ([id, label]) =>
        `<button type="button" data-choice="${key}" data-value="${id}" aria-pressed="${p[key] == id}">${label}</button>`,
    )
    .join('')}</div>`
const units = { speed: ' km/h', angle: '°', height: ' m', distance: ' m' }
const value = (name, n) => (n > 0 && LIMITS[name][0] < 0 ? '+' : '') + n + (units[name] ?? '%')
const slide = (name, title) =>
  `<label class="sl-slide"><span>${title}</span><input type="range" data-param="${name}" min="${LIMITS[name][0]}" max="${LIMITS[name][1]}" step="1"><output data-for="${name}"></output></label>`
const toggle = (name, label) =>
  `<label class="sl-toggle"><span>${label}</span><input type="checkbox" data-param="${name}"></label>`

function controls(p, tab) {
  const motor = engineOf(p)
  const kind = {
    electric: 'Six wheel motors',
    petrol: 'Inline four',
    diesel: 'Inline six',
    v8: 'Cross-plane V8',
    v6: p.stage >= 2 ? 'Twin turbo V6' : 'Compact V6',
    v10: '72° V10',
    v12: '60° V12',
  }[p.engine]
  if (tab === 'engine')
    return `${choices(p, 'engine', engineChoices)}
    <div class="sl-two sl-tune">${choose(
      'stage',
      'Engine tune',
      [0, 1, 2, 3].map(stage => engineLabel(ENGINES[p.engine], stage)),
    )}${choose('turbine', 'Turbine', ['Off', 'Mk 1', 'Mk 2', 'Mk 3', 'Mk 4', 'Mk 5'])}</div>
    ${slide('throttle', 'Throttle')}${slide('speed', 'Speed')}${slide('hurt', 'Damage')}
    <div class="sl-hits">
      <button data-hit="lift">Lift off</button>
      <button data-hit="jet" ${p.turbine ? '' : 'disabled'}>Boost</button>
      ${p.engine === 'electric' ? '<button data-hit="horn">Horn</button>' : '<button data-hit="start">Restart</button>'}
    </div>
    <div class="sl-drive"><b>${kind}</b><span>${motor.idle.toLocaleString('en-US')} – ${motor.top.toLocaleString('en-US')} rpm</span></div>`
  if (tab === 'road')
    return `${choices(p, 'surface', SURFACES)}
    ${slide('slip', 'Wheel slip')}${slide('wet', 'Wetness')}
    <div class="sl-two">${choose('weather', 'Weather', WEATHER)}${choose('place', 'Environment', VENUES)}</div>
    ${slide('weatherLevel', 'Weather level')}
    <div class="sl-hits"><button data-hit="surface">Tire hit</button><button data-hit="knock">Impact</button><button data-hit="thunder">Thunder</button></div>`
  if (tab === 'space')
    return `<div class="sl-two sl-room">${choose('place', 'Environment', VENUES)}<output data-show="room" role="note" aria-live="off" title="First reflection and estimated decay"></output></div>
    ${slide('reflections', 'Reflections')}${slide('lane', 'Lane offset')}
    <div class="sl-hits"><button data-hit="knock">Impact</button><button data-hit="horn">Horn</button><button data-cmd="dry" aria-label="Direct sound only" aria-pressed="${p.reflections === 0}">Dry</button></div>
    <div class="sl-two">${toggle('headphones', 'Headphones')}${toggle('doppler', 'Doppler')}</div>
    ${slide('angle', 'Direction')}${slide('distance', 'Distance')}${slide('height', 'Height')}${slide('speed', 'Speed')}
    <p>The times show the first echo and how long it rings. Try Drive through to hear a tunnel entrance.</p>`
  return `${slide('body', p.engine === 'electric' ? 'Gear hum' : 'Growl')}${slide('edge', p.engine === 'electric' ? 'Coils' : 'Intake')}
    ${p.engine === 'electric' ? '' : slide('crackle', 'Crackle')}
    <div class="sl-two sl-apply"><button data-cmd="apply">Use ${ENGINES[p.engine]} tone</button><button data-cmd="restore">Stock tone</button></div>
    <p>Tone changes how this engine sounds on this device. The levels below are for this preview.</p>
    ${slide('engineGain', 'Motor')}${slide('roadGain', 'Road')}${slide('worldGain', 'Weather')}${slide('level', 'Volume')}`
}

const frame = `<header class="sl-head"><h1 id="sl-name">${wave}Sound lab</h1>
      <div class="sl-ab" role="group" aria-label="Compare sounds">${slots.map((s, k) => `<button aria-pressed="${k === 0}" data-slot="${k}" aria-label="Sound ${s}">${s}</button>`).join('')}</div>
      <button data-cmd="copy" class="sl-copy">A → B</button>
      <button data-cmd="exit" class="sl-exit" aria-label="Close sound lab" autofocus>×</button>
    </header>
    <div class="sl-body">
      <div class="sl-show">
        <div class="sl-scene"><select aria-label="Sound preset" data-cmd="preset">${options(sceneNames)}<option value="own" disabled>Custom</option></select>
          <button data-cmd="reset" aria-label="Reset this sound">Reset</button>
        </div>
        <section class="sl-display" aria-label="Live sound output">
          <div class="sl-metrics"><strong data-show="rpm">0</strong> RPM <i data-show="gear">N</i><small data-show="speed">0 km/h</small></div>
          <canvas tabindex="0" role="img" aria-label="Sound wave and source position. Arrow keys move the rover around you."></canvas>
          <div class="sl-readout"><span data-show="level">Silent</span><span data-show="pitch">1.000×</span></div>
          <div class="sl-undo" hidden><span role="status"></span><button type="button" data-cmd="undo">Undo</button></div>
        </section>
        <div class="sl-transport">
          <button data-cmd="listen" aria-describedby="sl-volume-note" aria-pressed="false">▶ Play</button>
          <select aria-label="Movement" data-param="motion">${options(MOTIONS)}</select>
          <small id="sl-volume-note">Preview has its own volume, even on mute.</small>
        </div>
        <div class="sl-current"><b data-show="engine"></b><span data-show="road"></span></div>
      </div>
      <div class="sl-edit">
        <div class="sl-tabs" role="tablist" aria-label="Sound controls">${Object.entries(TITLE)
          .map(
            ([k, title]) =>
              `<button type="button" id="sl-tab-${k}" data-tab="${k}" role="tab" aria-controls="sl-panel">${title}</button>`,
          )
          .join('')}</div>
        <div class="sl-panel" role="tabpanel" id="sl-panel"></div>
      </div>
    </div>
    <footer class="sl-files">
      <button type="button" data-cmd="import">Import</button>
      <button type="button" data-cmd="export">Export JSON</button>
      <button type="button" data-cmd="record">Record 4s</button>
      <input type="file" accept=".json,application/json" aria-label="Preset file" hidden>
    </footer>
    <div role="status" class="sl-notice" hidden></div>`

function display(canvas, scene, session) {
  const g = canvas.getContext('2d')
  const density = Math.min(devicePixelRatio || 1, 2)
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!g || !w || !h) return
  if (canvas.width !== Math.round(w * density) || canvas.height !== Math.round(h * density)) {
    canvas.width = Math.round(w * density)
    canvas.height = Math.round(h * density)
    g.setTransform(density, 0, 0, density, 0, 0)
  }
  g.clearRect(0, 0, w, h)
  const size = Math.min(w * 0.38, h * 0.99)
  const x = w - size / 2 - 2,
    y = h * 0.5,
    r = size * 0.42
  const right = w - size - 14
  const middle = h * 0.5
  g.strokeStyle = '#334044'
  g.lineWidth = 1
  g.beginPath()
  for (let i = 0; i <= 8; i++) {
    g.moveTo((i * right) / 8, 3)
    g.lineTo((i * right) / 8, h - 3)
    if (i % 2 === 0) {
      g.moveTo(0, 3 + ((h - 6) * i) / 8)
      g.lineTo(right, 3 + ((h - 6) * i) / 8)
    }
  }
  g.stroke()
  g.strokeStyle = '#eaff00'
  g.lineWidth = 1.7
  const data = session?.samples
  let sum = 0
  if (data) {
    session.meter.getFloatTimeDomainData(data)
    session.meter.getByteFrequencyData(session.spectrum)
    const bins = session.spectrum
    const count = Math.min(44, Math.max(10, Math.floor(right / 7)))
    const step = right / count
    g.fillStyle = '#80d6d439'
    for (let k = 0; k < count; k++) {
      const at = Math.floor(1 + (bins.length - 2) * Math.pow(k / count, 2.4))
      const height = (h - 7) * Math.pow(bins[at] / 255, 1.7)
      g.fillRect(step * k, h - 4 - height, step - 1.6, height)
    }
    for (let i = 0; i < data.length; i++) sum += data[i] ** 2
  }
  g.beginPath()
  for (let j = 0; j <= right; j++) {
    const k = data ? Math.floor((j / right) * (data.length - 1)) : 0
    const v = middle - Math.tanh((data?.[k] ?? 0) * 5.9) * middle * 0.9
    if (j === 0) g.moveTo(j, v)
    else g.lineTo(j, v)
  }
  g.stroke()
  const a = (scene.angle * Math.PI) / 180
  const nx = session?.numbers?.x ?? Math.sin(a) * scene.distance
  const nz = session?.numbers?.z ?? -Math.cos(a) * scene.distance
  const d = Math.max(0.001, Math.hypot(nx, nz))
  const radius = r * Math.min(1, 0.23 + Math.sqrt(d / 19) * 0.76)
  const sx = x + (nx / d) * radius,
    sy = y + (nz / d) * radius
  g.lineWidth = 1
  g.strokeStyle = '#566569'
  for (const f of [0.51, 1]) {
    g.beginPath()
    g.arc(x, y, r * f, 0, Math.PI * 2)
    g.stroke()
  }
  g.fillStyle = '#9ab0b4'
  if (r >= 34) {
    g.font = '700 10px Barlow,sans-serif'
    g.fillText('L', x - r - 9, y + 3)
    g.fillText('R', x + r + 3, y + 3)
  }
  g.strokeStyle = '#90bac0'
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(sx, sy)
  g.stroke()
  g.fillStyle = '#faf8ee'
  g.beginPath()
  g.moveTo(x - 5, y + 4)
  g.lineTo(x, y - 6)
  g.lineTo(x + 5, y + 4)
  g.lineTo(x, y + 2)
  g.fill()
  g.fillStyle = '#eaff00'
  g.beginPath()
  g.arc(sx, sy, 4.3, 0, Math.PI * 2)
  g.fill()
  return sum && data ? Math.round(10 * Math.log10(sum / data.length)) : -100
}

export function soundLab(host, pack, book) {
  let open = null
  const command = () => {
    if (open || !pack.debug?.unlocked || host.screen() !== 'settings') return
    const dialog = document.createElement('dialog')
    open = dialog
    dialog.className = 'sound-lab'
    dialog.setAttribute('aria-labelledby', 'sl-name')
    dialog.innerHTML = frame
    document.body.append(dialog)
    const find = q => dialog.querySelector(q)
    const show = k => find(`[data-show="${k}"]`)
    const key = k => find(`[data-cmd="${k}"]`)
    const editor = find('.sl-panel')
    const upload = find('input[type=file]')
    const canvas = find('canvas')
    const play = key('listen')
    const recorder = key('record')
    const oldFocus = document.activeElement
    const messages = find('.sl-notice')
    let active = 0,
      tab = 'engine',
      session = null,
      playing = false,
      loading = false,
      recording = 0
    let frameAt = 0,
      animation = 0,
      hide = 0,
      clip = null
    let edit = 0
    const current = () => book.slots[active]
    const note = (text, ms = 2900) => {
      clearTimeout(hide)
      messages.textContent = text
      messages.hidden = false
      hide = setTimeout(() => (messages.hidden = true), ms)
    }
    const undoNotice = find('.sl-undo')
    let undo = null,
      undoTimeout
    function forget() {
      clearTimeout(undoTimeout)
      if (document.activeElement === key('undo') && undo)
        key(undo.cmd).focus({ preventScroll: true })
      undoNotice.hidden = true
      undo = null
    }
    function replace(slot, value, cmd, text) {
      forget()
      const before = book.slots[slot]
      book.slots[slot] = value
      undo = { slot, cmd, before, written: JSON.stringify(value), until: performance.now() + 5000 }
      undoNotice.querySelector('span').textContent = text
      undoNotice.hidden = false
      undoTimeout = setTimeout(forget, 5000)
      save()
    }
    function restoreSlot() {
      if (
        !undo ||
        performance.now() >= undo.until ||
        JSON.stringify(book.slots[undo.slot]) !== undo.written
      )
        return forget()
      const { slot, before } = undo
      book.slots[slot] = before
      forget()
      if (slot === active) draw(true)
      save()
      note('Restored ' + slots[slot], 1600)
    }
    const save = () => {
      // A subsequent edit of the destination always wins over a stale Undo.
      if (undo && JSON.stringify(book.slots[undo.slot]) !== undo.written) forget()
      clearTimeout(edit)
      edit = setTimeout(() => book.save(), 350)
    }
    const savedReturn = [100, 100]
    function spaceReport(numbers) {
      const node = show('room')
      if (!node) return
      const p = current()
      const name = VENUES[numbers?.room] ?? VENUES[p.place]
      const info = !p.reflections
        ? 'Direct only'
        : !Number.isFinite(numbers?.decay)
          ? 'Press Play'
          : numbers.engine === 'dry'
            ? 'Direct only'
            : numbers.engine === 'pair'
              ? 'Early echoes'
              : Math.round(numbers.first) + ' ms · ' + numbers.decay.toFixed(2) + ' s'
      const text = name + '\n' + info
      if (node.textContent !== text) node.textContent = text
    }
    const report = () => {
      const numbers = session?.numbers
      spaceReport(numbers)
      const db = display(canvas, current(), session)
      show('rpm').textContent = Math.round(numbers?.rpm ?? 0).toLocaleString('en-US')
      show('speed').textContent = Math.round(numbers?.speed ?? 0) + ' km/h'
      show('gear').textContent = numbers?.speed > 0.25 ? 'G' + numbers.gear : 'N'
      show('level').textContent = db == null || db < -82 ? 'Silent' : db + ' dB'
      show('pitch').textContent = (numbers?.doppler ?? 1).toFixed(3) + '×'
    }
    function showTime(now) {
      if (!playing) return
      if (now - frameAt >= (host.settings().reduced ? 110 : 32)) {
        report()
        if (recording)
          recorder.textContent = 'Rec ' + Math.max(0, 4 - (now - recording) / 1e3).toFixed(1) + 's'
        frameAt = now
      }
      animation = requestAnimationFrame(showTime)
    }
    const status = () => {
      play.textContent = loading ? 'Opening…' : playing ? '■ Stop' : '▶ Play'
      play.setAttribute('aria-pressed', String(playing))
      recorder.disabled = loading || !!recording
      recorder.textContent = recording ? 'Recording' : clip ? 'Save WAV' : 'Record 4s'
    }
    function stop() {
      session?.stop()
      session = null
      loading = playing = false
      recording = 0
      cancelAnimationFrame(animation)
      status()
      report()
    }
    async function begin() {
      if (playing || loading) return
      try {
        loading = true
        status()
        const scene = (session = listen(current))
        await scene.start()
        if (scene !== session || open !== dialog) return
        playing = true
        loading = false
        status()
        showTime(performance.now())
      } catch (e) {
        if (open !== dialog) return
        stop()
        note(e.message || 'Audio could not start. Check browser sound settings.', 6000)
      }
    }
    function refresh() {
      const p = current()
      const original = Object.keys(SCENES).find(id => {
        const d = preset(id)
        return Object.keys(d).every(k => d[k] === p[k])
      })
      key('preset').value = original ?? 'own'
      show('engine').textContent = engineLabel(ENGINES[p.engine], p.stage)
      show('road').textContent = SURFACES[p.surface] + ' · ' + WEATHER[p.weather]
      find('[data-param=motion]').value = p.motion
      if (!playing) report()
    }
    function draw(preserve = false) {
      messages.hidden = true
      const at = preserve ? editor.scrollTop : 0
      const previous = preserve && document.activeElement?.dataset
      const p = current()
      for (const b of dialog.querySelectorAll('[data-slot]'))
        b.setAttribute('aria-pressed', String(+b.dataset.slot === active))
      for (const b of dialog.querySelectorAll('[data-tab]')) {
        b.setAttribute('aria-selected', String(b.dataset.tab === tab))
        b.tabIndex = b.dataset.tab === tab ? 0 : -1
      }
      key('copy').textContent = slots[active] + ' → ' + slots[1 - active]
      key('copy').setAttribute(
        'aria-label',
        'Copy sound ' + slots[active] + ' to ' + slots[1 - active],
      )
      editor.setAttribute('aria-labelledby', 'sl-tab-' + tab)
      editor.innerHTML = controls(p, tab)
      for (const el of editor.querySelectorAll('[data-param]')) {
        const k = el.dataset.param
        if (el.type === 'checkbox') el.checked = p[k]
        else el.value = p[k]
        if (el.type === 'range') slider(el)
      }
      editor.scrollTop = at
      if (previous?.param)
        editor.querySelector(`[data-param="${previous.param}"]`)?.focus({ preventScroll: true })
      else if (previous?.choice)
        editor
          .querySelector(`[data-choice="${previous.choice}"][data-value="${previous.value}"]`)
          ?.focus({ preventScroll: true })
      refresh()
    }
    function slider(el) {
      const k = el.dataset.param
      const text = value(k, +el.value)
      el.setAttribute('aria-valuetext', text)
      find(`[data-for="${k}"]`).textContent = text
      el.style.setProperty('--knob', (100 * (+el.value - el.min)) / (el.max - el.min) + '%')
    }
    function adjust(e) {
      const el = e.target
      if (!el.dataset.param) return
      const k = el.dataset.param
      const p = current()
      p[k] = typeof p[k] === 'number' ? +el.value : el.type === 'checkbox' ? el.checked : el.value
      if (el.type === 'range') slider(el)
      if (k === 'reflections') key('dry')?.setAttribute('aria-pressed', String(!p.reflections))
      if (k === 'turbine') draw(true)
      else refresh()
      save()
    }
    function download(bytes, name, type) {
      const url = URL.createObjectURL(new Blob([bytes], { type }))
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    }
    const chooseTab = k => {
      tab = k
      draw()
    }
    function close() {
      if (open !== dialog) return
      stop()
      open = null
      observer.disconnect()
      window.removeEventListener('resize', redraw)
      document.removeEventListener('visibilitychange', blur)
      window.removeEventListener('pagehide', close)
      clearTimeout(hide)
      forget()
      clearTimeout(edit)
      book.save()
      dialog.close()
      dialog.remove()
      if (oldFocus?.isConnected) oldFocus.focus({ preventScroll: true })
    }
    const redraw = () =>
      requestAnimationFrame(() => {
        if (open === dialog) report()
      })
    const blur = () => {
      if (document.hidden) stop()
    }
    const observer = new MutationObserver(() => {
      if (host.screen() !== 'settings') close()
    })
    const act = {
      exit: close,
      listen: () => (session ? stop() : begin()),
      dry: () => {
        const p = current()
        if (p.reflections) {
          savedReturn[active] = p.reflections
          p.reflections = 0
        } else p.reflections = savedReturn[active]
        draw(true)
        key('dry').focus({ preventScroll: true })
        save()
      },
      undo: restoreSlot,
      copy: () =>
        replace(
          1 - active,
          { ...current() },
          'copy',
          'Copied ' + slots[active] + ' to ' + slots[1 - active],
        ),
      reset: () => {
        replace(active, preset(active ? 'snow' : 'sprint'), 'reset', 'Reset ' + slots[active])
        draw()
      },
      import: () => upload.click(),
      export: () =>
        download(
          encodePreset(current()),
          'rover-' + current().engine + '.json',
          'application/json',
        ),
      apply: () =>
        note(
          book.apply(current())
            ? 'Tone saved for all ' + ENGINES[current().engine] + ' rovers'
            : 'Tone saved for this session',
        ),
      restore: () => {
        const p = current()
        delete book.tones[p.engine]
        p.body = p.crackle = p.edge = 0
        draw(true)
        save()
        note('Stock tone restored')
      },
      record: async () => {
        if (clip) {
          download(clip.data, 'rover-' + clip.engine + '.wav', 'audio/wav')
          clip = null
          status()
          return
        }
        if (!playing) await begin()
        if (!playing || recording) return
        recording = performance.now()
        status()
        const engine = current().engine
        try {
          session.record(4, data => {
            clip = { data, engine }
            recording = 0
            status()
            note('Take ready. Save WAV to keep it.')
          })
        } catch {
          recording = 0
          status()
          note('Recording is unavailable in this browser.')
        }
      },
    }
    dialog.addEventListener('click', async e => {
      e.stopPropagation()
      const b = e.target.closest('button')
      if (!b) return
      const { cmd, slot, tab: next, hit, choice, value } = b.dataset
      if (cmd) act[cmd]?.()
      if (slot !== undefined) {
        active = +slot
        draw(true)
      }
      if (next) chooseTab(next)
      if (choice) {
        current()[choice] = choice === 'surface' ? +value : value
        draw(true)
        save()
      }
      if (hit) {
        if (!playing) await begin()
        session?.trigger(hit)
      }
    })
    function place(angle, distance) {
      const p = current()
      p.motion = 'hold'
      p.angle = Math.round(((angle + 540) % 360) - 180)
      p.distance = Math.max(1, Math.min(16, Math.round(distance)))
      for (const name of ['angle', 'distance']) {
        const el = editor.querySelector(`[data-param="${name}"]`)
        if (el) {
          el.value = p[name]
          slider(el)
        }
      }
      refresh()
      save()
    }
    const degrees = Math.PI / 180
    function point(e) {
      const b = canvas.getBoundingClientRect()
      const size = Math.min(b.width * 0.38, b.height * 0.99)
      const x = e.clientX - b.left - (b.width - size / 2 - 2)
      const y = e.clientY - b.top - b.height / 2
      const r = size * 0.42
      if (e.type === 'pointerdown') {
        if (Math.hypot(x, y) > r + 14) return
        canvas.setPointerCapture(e.pointerId)
      } else if (!canvas.hasPointerCapture(e.pointerId)) return
      const d = 19 * Math.max(0, (Math.hypot(x, y) / r - 0.23) / 0.76) ** 2
      place(Math.atan2(x, -y) / degrees, d)
    }
    canvas.addEventListener('pointerdown', point)
    canvas.addEventListener('pointermove', point)
    canvas.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
      e.preventDefault()
      const p = current()
      place(
        p.angle + (e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0),
        p.distance + (e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0),
      )
    })
    dialog.addEventListener('input', adjust)
    dialog.addEventListener('change', async e => {
      const el = e.target
      if (el === key('preset')) {
        book.slots[active] = preset(el.value)
        draw()
        save()
      }
      if (el === upload && upload.files?.[0]) {
        const file = upload.files[0]
        const slot = active
        upload.value = ''
        try {
          if (file.size > 4096) throw Error('Choose a preset smaller than 4 KB.')
          const voice = decodePreset(await file.text())
          if (open !== dialog) return
          stop()
          book.slots[slot] = voice
          active = slot
          draw()
          save()
          note('Imported to ' + slots[slot])
        } catch (error) {
          note(error.message)
        }
      }
    })
    dialog.addEventListener('keydown', e => {
      e.stopPropagation()
      if (undo && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        restoreSlot()
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
        return
      }
      if (!e.target.dataset.tab || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      const list = Object.keys(TITLE)
      chooseTab(
        list[(list.indexOf(tab) + (e.key === 'ArrowLeft' ? list.length - 1 : 1)) % list.length],
      )
      find(`[data-tab="${tab}"]`).focus()
    })
    dialog.addEventListener('cancel', e => {
      e.preventDefault()
      close()
    })
    window.addEventListener('resize', redraw)
    window.addEventListener('pagehide', close)
    document.addEventListener('visibilitychange', blur)
    observer.observe(host.ui, { childList: true })
    dialog.showModal()
    draw()
  }
  pack.acts['sound-lab'] = command
}
