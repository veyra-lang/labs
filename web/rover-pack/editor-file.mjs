// The file chooser has no network capability. It deals in paths, then hands
// a checked sketch to the shelf. Opening a file never replaces the current lap.
import { esc } from './hud.mjs'
import { MAX_ROUTE_BYTES, readRoutes } from './editor-import.mjs'
import { buildRoute, csvOf, defaults } from './editor-route.mjs'
import { frame, survey, drawMap } from './editor-map.mjs'
import { encode } from './editor-link.mjs'
import { nameOf } from './editor-sketch.mjs'

const icon = d =>
  `<svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
export const fileIcon = icon('M12 3v12m-5-5 5 5 5-5M4 14v6h16v-6')
const cross = icon('M5 5l14 14M5 19 19 5')
const up = icon('M12 16V4m-5 5 5-5 5 5M4 14v6h16v-6')
const path = `<svg class="route-sketch" viewBox="0 0 300 180" fill="none" aria-hidden="true">
<defs><pattern id="route-grid" width="15" height="15" patternUnits="userSpaceOnUse"><path d="M0 0H15V15" stroke="#91d2d7" stroke-opacity=".26" stroke-width=".7"/></pattern></defs>
<rect fill="url(#route-grid)" width="300" height="180"/>
<path d="M61 33h173c36 0 36 47 7 49l-64 3c-20 1-23 4-27 19l-6 26c-8 35-75 26-89-10L38 72c-8-24 3-39 23-39Z" stroke="#93ced0" stroke-width="17" opacity=".19"/>
<path d="M61 33h173c36 0 36 47 7 49l-64 3c-20 1-23 4-27 19l-6 26c-8 35-75 26-89-10L38 72c-8-24 3-39 23-39Z" stroke="#ecff00" stroke-width="4.5"/>
<path d="m125 24 12 9-12 9" stroke="#ecff00" stroke-width="5"/>
<g stroke="#08232a" stroke-width="4" fill="#fffdf0">${[
  [61, 33],
  [234, 33],
  [237, 82],
  [149, 106],
  [111, 151],
  [55, 120],
]
  .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6.5"/>`)
  .join('')}</g></svg>`

function download(name, kind, body) {
  const blob = new Blob([body], {
    type: kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
  })
  const link = document.createElement('a')
  const address = URL.createObjectURL(blob)
  link.download = (nameOf(name) || 'Circuit') + '.' + kind
  link.href = address
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(address), 60000)
}
export function routeFile(host, { current, shelf, onOpen, onClose }) {
  const ui = host.ui
  if (ui.querySelector('.route-file')) return
  const root = document.createElement('dialog')
  root.className = 'route-file'
  root.setAttribute('aria-labelledby', 'file-title')
  const title = (what, where) =>
    `<header><span><small>${where}</small><h2 id="file-title">${what}</h2></span><button type="button" data-route="close" aria-label="Close">${cross}</button></header>`
  const file = `<input hidden type="file" accept=".tmj,.json,.geojson,.csv,.txt,.gpx,.xml,.rally,.jsonl,.ndjson,application/json,text/csv,application/gpx+xml,application/xml" data-route-file>`
  const open = `<button type="button" class="route-go" data-route="browse">${fileIcon}Open file</button>`
  let choices,
    choice,
    settings,
    result,
    timer,
    seq = 0,
    observer
  const $ = selector => root.querySelector(selector)
  const status = (text, sad = false) => {
    const note = $('[data-route-status]')
    if (!note) return
    note.textContent = text
    note.classList.toggle('bad', sad)
  }
  const close = () => {
    if (!root.isConnected) return
    seq++
    clearTimeout(timer)
    observer?.disconnect()
    root.close()
    root.remove()
    onClose?.()
  }
  function landing() {
    choices = choice = settings = result = null
    seq++
    clearTimeout(timer)
    observer?.disconnect()
    root.innerHTML =
      title('Import route', 'Circuit studio') +
      file +
      `<div class="route-file-body">
       <section class="route-file-main">
          <div class="route-drop">${path}<span>${open}<small>or drop your file here</small></span></div>
          <p>Use your own route. The source file stays on this device. Only the new circuit joins your library.</p>
       </section>
       <section class="route-file-form">
         <h3>From a game editor</h3>
         <p>BeamNG DecalRoad or MeshRoad, Tiled paths, TORCS or Speed Dreams XML</p>
         <h3>From a file</h3>
         <p>GPX, GeoJSON, CSV (x, z, height, width) or Rover Rally <span>· 2 MB max</span></p>
         <details><summary>Paste coordinates or circuit code</summary>
           <textarea spellcheck="false" autocorrect="off" maxlength="500000" rows="3" placeholder="x,z,height,width&#10;0,0,0,6" aria-label="Route data"></textarea>
           <button type="button" class="route-small" data-route="read">Preview</button>
         </details>
         ${current ? `<div class="route-exports"><h3>Save current lap</h3><span><button type="button" class="route-small" data-route="save">${up}Rover file</button><button type="button" class="route-small" data-route="csv">${up}CSV</button></span></div>` : ''}
         <p class="route-file-status" role="status" data-route-status></p>
       </section>
    </div>`
  }
  function preview(index) {
    clearTimeout(timer)
    observer?.disconnect()
    try {
      choice = choices[index]
      settings = defaults(choice)
    } catch (e) {
      landing()
      status(e.message, true)
      return
    }
    const native = choice.sketch
    const setting = (key, text, value, on) =>
      `<label class="route-knob"><span>${text}<output>${value}</output></span><input type="range" data-opt="${key}" value="${settings[key]}" ${on}></label>`
    const toggle = (key, label, visible = true) =>
      visible
        ? `<label class="route-check"><input type="checkbox" data-opt="${key}" ${settings[key] ? 'checked' : ''}>${label}</label>`
        : ''
    const select =
      choices.length > 1
        ? `<label>Path<select aria-label="Select path" data-route-choice>${choices.map((o, i) => `<option value="${i}" ${index === i ? 'selected' : ''}>${i + 1} · ${esc(o.name)} · ${o.points.length} pts</option>`).join('')}</select></label>`
        : ''
    root.innerHTML =
      title('Preview', esc(choice.format)) +
      `<div class="route-file-body route-preview">
      <section class="route-file-main">
        <div class="route-display"><canvas aria-label="New circuit"></canvas><b data-route-metrics></b></div>
        <p class="route-file-status" role="status" data-route-status></p>
      </section>
      <section class="route-file-form">
        ${select}
        <label>New circuit name<input type="text" maxlength="24" spellcheck="false" aria-label="New circuit name" value="${esc(choice.name)}"></label>
        ${
          native
            ? '<p>Includes road, objects, elevation and weather. Records stay with the driver.</p>'
            : `
         ${setting('metres', 'Target lap', settings.metres + ' m', 'min="85" max="490" step="1"')}
         ${setting('angle', 'Rotate', '0°', 'min="-180" max="180" step="5"')}
         <label>Smoothing<select data-opt="smooth"><option value="precise">Light</option><option selected value="balanced">Balanced</option><option value="flow">Flowing</option></select></label>
         <div class="route-switches">
          ${toggle('reverse', 'Reverse')}
          ${toggle('terrain', 'Heights', settings.terrain)}
          ${toggle('widths', 'Widths', settings.widths)}
         </div>`
        }
      </section>
    </div>
    <footer><button type="button" class="route-small" data-route="back">Change file</button><button type="button" class="route-go" data-route="confirm" disabled>Add circuit ${host.icon('arrow')}</button></footer>`
    root.scrollTop = 0
    if (globalThis.ResizeObserver) {
      observer = new ResizeObserver(draw)
      observer.observe($('canvas'))
    }
    rebuild()
  }
  function draw() {
    const canvas = $('canvas')
    if (!canvas) return
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const ratio = Math.min(devicePixelRatio || 1, 2)
    canvas.width = w * ratio
    canvas.height = h * ratio
    if (!result) return
    const ctx = canvas.getContext('2d')
    const info = survey(result.sketch, result.line, result.proof.track)
    const view = frame(info, w, h, [10, 13, 34, 13])
    drawMap(ctx, w, h, view, info, { ratio, track: result.proof.track })
  }
  function rebuild() {
    result = null
    const confirm = $('[data-route="confirm"]')
    confirm.disabled = true
    $('[data-route-metrics]').textContent = ''
    try {
      result = buildRoute(choice, settings)
      const { line, sketch } = result
      $('[data-route-metrics]').textContent =
        `${Math.round(line.length)} m  ·  ${sketch.points.length} points${line.bridges.length ? '  ·  ' + line.bridges.length + (line.bridges.length === 1 ? ' bridge' : ' bridges') : ''}`
      const words = []
      if (result.joined) words.push('Ends joined.')
      if (result.bounded) words.push('Scaled to fit.')
      if (!words.length) words.push('Ready for a test drive.')
      status(words.join(' '))
      confirm.disabled = shelf.full
      if (shelf.full) status('Your shelf is full. Remove a circuit first.', true)
    } catch (e) {
      status(e.message, true)
    }
    draw()
  }
  function read(text) {
    try {
      choices = readRoutes(text)
      preview(0)
    } catch (e) {
      status(e.message, true)
    }
  }
  async function load(file) {
    if (!file) return
    if (!$('[data-route-file]')) landing()
    const my = ++seq
    if (file.size > MAX_ROUTE_BYTES) {
      status('File too large. Select a single route under 2 MB.', true)
      return
    }
    status('Reading route…')
    try {
      const text = await file.text()
      if (my === seq && root.isConnected) read(text)
    } catch {
      if (my === seq) status('Could not open the file. Choose a local copy.', true)
    }
  }
  root.addEventListener('click', e => {
    e.stopPropagation()
    const key = e.target.closest('[data-route]')?.dataset.route
    if (key === 'close') close()
    if (key === 'back') landing()
    if (key === 'browse') $('[data-route-file]').click()
    if (key === 'read') {
      seq++
      read($('textarea').value)
    }
    if (key === 'save')
      download(
        current.name,
        'rally',
        JSON.stringify({
          type: 'Rover Rally',
          code: encode({ ...current.sketch, name: current.name, by: '' }),
        }),
      )
    if (key === 'csv') download(current.name, 'csv', csvOf(current.track))
    if (key === 'confirm' && result) {
      const name = nameOf($('input[type="text"]').value) || choice.name
      const record = shelf.make({ ...result.sketch, name })
      if (!shelf.keep(record)) {
        shelf.invalidate()
        status('Could not save this copy. Check free storage and try again.', true)
        return
      }
      close()
      onOpen(record)
    }
  })
  root.addEventListener('input', e => {
    e.stopPropagation()
    const el = e.target
    const key = el.dataset.opt
    if (!key) return
    settings[key] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value
    if (el.type === 'range')
      el.previousElementSibling.querySelector('output').textContent =
        el.value + (key === 'metres' ? ' m' : '°')
    result = null
    $('[data-route="confirm"]').disabled = true
    clearTimeout(timer)
    timer = setTimeout(rebuild, 45)
  })
  root.addEventListener('change', e => {
    if (e.target.hasAttribute('data-route-file')) {
      load(e.target.files[0])
      e.target.value = ''
    } else if (e.target.hasAttribute('data-route-choice')) preview(+e.target.value)
  })
  const hover = e => {
    e.preventDefault()
    e.stopPropagation()
    root.classList.add('drag')
  }
  root.addEventListener('dragover', hover)
  root.addEventListener('dragleave', () => root.classList.remove('drag'))
  root.addEventListener('drop', e => {
    e.preventDefault()
    e.stopPropagation()
    root.classList.remove('drag')
    load(e.dataTransfer.files[0])
  })
  root.addEventListener('cancel', e => {
    e.preventDefault()
    close()
  })
  root.addEventListener('keydown', e => e.stopPropagation())
  landing()
  ui.append(root)
  root.showModal()
}
