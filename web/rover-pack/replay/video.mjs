import { HZ } from '../wire.mjs'
import { esc } from '../hud.mjs'
import { glyph, duration, SHOTS, RATES, rateText } from './presentation.mjs'
import { MODES } from './timing.mjs'
import { availableFormats, quote, movie, dimensions } from './capture.mjs'
import { overlay } from './overlay.mjs'

const action = (name, label, main = '') =>
  `<button type="button" class="${main}" data-film="${name}">${label}</button>`
const option = (rows, chosen) =>
  rows
    .map(
      ([key, label]) =>
        `<option value="${key}"${chosen === key ? ' selected' : ''}>${esc(label)}</option>`,
    )
    .join('')
const field = (name, label, rows, chosen) =>
  `<label><span>${label}</span><select name="${name}" aria-label="${label}">${option(rows, chosen)}</select></label>`
const bytes = n =>
  n < 1024 * 1024 ? Math.ceil(n / 1024) + ' KB' : (n / 1024 / 1024).toFixed(1) + ' MB'
const n3 = n => Math.round(n * 1000) / 1000
const clip = (x, l, h) => Math.min(h, Math.max(l, x))
const limit = 150 * 1024 * 1024

export function openFilm(host, session, draw, restore) {
  const { race, clock } = session
  const onPhone = !!matchMedia('(pointer:coarse)').matches
  const ratio = host.canvas.width / host.canvas.height
  const formats = availableFormats()
  const mime = [
    ['auto', 'Auto'],
    ...(formats.mp4 ? [['mp4', 'MP4']] : []),
    ...(formats.webm ? [['webm', 'WebM']] : []),
  ]
  const many = race.players.length > 1
  const focus = session.focus
  const from = n3(race.from / HZ)
  const to = n3(race.to / HZ)
  const now = n3(race.at / HZ)
  const min = Math.min(0.15, (to - from) / 2)
  const angle = session.shot
  const shots = angle === 3 ? [[3, 'Finish line'], ...SHOTS] : SHOTS
  const choices = MODES.map(([k, v]) => [
    k,
    k === 'manual' ? race.players[focus].name || 'Current driver' : v,
  ])
  const range = (name, label, t) => `<div class="rv-trim">
   <label for="rv-${name}">${label}</label>
   <input type="range" min="${from}" max="${to}" step=".001" value="${t}" aria-label="${label} time" data-range="${name}">
   <input id="rv-${name}" type="number" inputmode="decimal" step=".001" aria-label="${label} in seconds" min="${from}" max="${to}" name="${name}" value="${t.toFixed(3)}">
   </div>`
  const modal = document.createElement('dialog')
  modal.className = 'rv-film'
  modal.setAttribute('aria-label', 'Export replay')
  modal.innerHTML = `<header><h2>Export replay</h2>${action('close', glyph('close') + '<span>Close</span>')}</header>
 <div class="rv-workspace">
   <div class="rv-preview">
     <canvas aria-label="Video framing preview"></canvas>
     <video hidden controls playsinline preload="metadata"></video>
     <div class="rv-view-controls"><button type="button" data-film="preview" aria-label="Play preview">▶</button>
       <input type="range" name="preview" min="${from}" max="${to}" step=".001" value="${now}" aria-label="Preview time">
       <output></output></div>
   </div>
   <div class="rv-form scroll">
    <fieldset><legend>Clip <small>seconds</small></legend>
     <div class="rv-presets">${action('all', 'Full replay')}${action('around', 'Around here')}${action('finish', 'Finish')}</div>
     ${range('start', 'From', from)}${range('end', 'To', to)}
    </fieldset>
    <fieldset><legend>Picture</legend>
     <div class="rv-shapes">${[
       ['wide', '16:9'],
       ['story', '9:16'],
       ['square', '1:1'],
       ['source', 'Original'],
     ]
       .map(([k, v]) => action(k, '<i></i>' + v))
       .join('')}</div>
     <div class="rv-format">
      ${field('shot', 'Camera', shots, angle)}
      ${many ? field('mode', 'Follow', choices, session.mode) : ''}
      ${field(
        'rate',
        'Speed',
        RATES.map(r => [r, rateText(r)]),
        race.rate,
      )}
      ${field(
        'hud',
        'Overlay',
        [
          ['clean', 'None'],
          ['driver', 'Driver'],
          ['full', 'Broadcast'],
        ],
        'driver',
      )}
     </div>
     ${formats.audio ? `<label class="rv-audio"><input type="checkbox" name="sound" checked>Engine &amp; road sound</label>` : ''}
    </fieldset>
    <fieldset><legend>Video</legend>
      <div class="rv-format">
       ${field(
         'edge',
         'Resolution',
         [
           [854, '480p'],
           [1280, '720p'],
           [1920, '1080p'],
         ],
         1280,
       )}
       ${field(
         'fps',
         'Frame rate',
         [
           [24, '24 fps'],
           [30, '30 fps'],
           [60, '60 fps'],
         ],
         30,
       )}
       ${field(
         'quality',
         'Quality',
         [
           ['small', 'Compact'],
           ['balanced', 'Balanced'],
           ['high', 'High'],
         ],
         'balanced',
       )}
       ${field('format', 'Format', mime, 'auto')}
      </div>
    </fieldset>
   </div>
 </div>
 <div class="rv-task" hidden>
    <strong></strong><progress value="0" max="1"></progress><small></small>
 </div>
 <p class="rv-message" role="status"></p>
 <footer><span class="rv-quote"></span>
  ${action('encode', glyph('movie') + 'Create video', 'rv-main')}
  ${action('abort', 'Cancel')}
  ${action('edit', 'Edit')}
  ${action('share', glyph('share') + 'Share')}
  <a class="rv-main" hidden>${glyph('save')}Save video</a>
 </footer>`
  host.ui.append(modal)
  const $ = q => modal.querySelector(q)
  const get = k => $('[name="' + k + '"]')
  const button = k => $('[data-film="' + k + '"]')
  const canvas = $('canvas'),
    video = $('video'),
    save = $('a')
  const message = $('.rv-message')
  const stage = host.stage()
  const screen = $('.rv-preview')
  function fit() {
    const available = screen.clientHeight - $('.rv-view-controls').offsetHeight
    if (!screen.clientWidth || available <= 0) return
    const scale = Math.min(screen.clientWidth / canvas.width, available / canvas.height)
    canvas.style.width = Math.floor(canvas.width * scale) + 'px'
    canvas.style.height = Math.floor(canvas.height * scale) + 'px'
  }
  const resize = new ResizeObserver(fit)
  resize.observe(screen)
  const snap = { current: now, frame: ratio < 0.8 ? 'story' : ratio > 1.25 ? 'wide' : 'source' }
  let job,
    closed = false,
    url = null,
    playing = false,
    animation = 0,
    lastFrame = null,
    previous,
    frameWanted = 0,
    sourceFile
  const control = get('preview')
  const note = text => (message.textContent = text)
  const available = formats.mp4 || formats.webm
  const configuration = () => {
    const s = {
      frame: snap.frame,
      edge: +get('edge').value,
      fps: +get('fps').value,
      format: get('format').value,
      start: +get('start').value,
      end: +get('end').value,
      rate: +get('rate').value,
      quality: get('quality').value,
      hud: get('hud').value,
      sound: !!get('sound')?.checked,
      shot: +get('shot').value,
      mode: get('mode')?.value ?? 'manual',
      manual: focus,
      handheld: onPhone,
    }
    return Object.assign(s, quote(s, ratio))
  }
  const target = size => {
    if (!api.size || api.size.width !== size.width || api.size.height !== size.height) {
      api.size = { width: size.width, height: size.height }
      canvas.width = size.width
      canvas.height = size.height
      fit()
      stage.dimensions()
      stage.reset()
      previous = null
    }
  }
  function render(t, settings, cut = false, audioOnly = false) {
    const dt = previous == null ? 0 : t - previous
    const reset = cut || dt < 0 || dt > 0.33
    if (reset) stage.reset()
    previous = t
    const frame = draw(t * HZ, Math.max(0, dt), reset, settings)
    const result = audioOnly
      ? {
          car: frame.cars[frame.focus],
          focus: frame.focus,
          engine: race.players[frame.focus]?.loadout?.build?.engine ?? 'electric',
        }
      : overlay(canvas, host.canvas, session, frame, settings.hud)
    if (settings.sound) {
      result.track = race.track
      result.players = race.players
      result.cars = frame.cars
      result.matrix = stage.camera.matrixWorld.elements
      result.zone = frame.zone
      result.angle = frame.angle
      result.weather = race.plan?.weather?.road ? race.plan.weather : null
      result.time = t
    }
    return result
  }
  function preview(force = true) {
    if (closed || job || url) return
    const s = configuration()
    target(dimensions(s.frame, onPhone ? 480 : 640, ratio))
    try {
      render(snap.current, s, force)
      $('output').textContent = duration(snap.current)
      control.value = snap.current
    } catch {
      note('Could not draw the preview. Try another view.')
    }
  }
  function repaint() {
    if (frameWanted) return
    frameWanted = requestAnimationFrame(() => {
      frameWanted = 0
      preview()
    })
  }
  function stop() {
    cancelAnimationFrame(animation)
    playing = false
    lastFrame = null
    button('preview').textContent = '▶'
    button('preview').setAttribute('aria-label', 'Play preview')
  }
  function run(t) {
    if (!playing || closed || job) return
    if (!lastFrame || t - lastFrame >= 1000 / 24) {
      const s = configuration()
      snap.current = Math.min(
        s.end,
        snap.current + (lastFrame === null ? 0 : ((t - lastFrame) / 1000) * s.rate),
      )
      lastFrame = t
      preview(false)
      if (snap.current >= s.end) return stop()
    }
    animation = requestAnimationFrame(run)
  }
  function update() {
    const s = configuration()
    control.min = s.start
    control.max = s.end
    snap.current = clip(snap.current, s.start, s.end)
    for (const b of modal.querySelectorAll('.rv-shapes button'))
      b.setAttribute('aria-pressed', String(b.dataset.film === s.frame))
    for (const side of ['start', 'end']) $('[data-range="' + side + '"]').value = s[side]
    $('.rv-quote').textContent =
      duration(s.seconds) + ' · ' + s.width + ' × ' + s.height + ' · ~' + bytes(s.expected)
    const over = s.expected > limit
    button('encode').disabled = !available || over
    note(
      !available
        ? 'Video export is unavailable in this browser. You can still save a photo.'
        : over
          ? 'Shorten the clip or reduce quality to stay under 150 MB.'
          : '',
    )
    repaint()
  }
  function rangeTo(start, end, seek) {
    stop()
    get('start').value = clip(start, from, to - min).toFixed(3)
    get('end').value = clip(end, +get('start').value + min, to).toFixed(3)
    snap.current = seek
    update()
  }
  function view(mode) {
    modal.dataset.view = mode
    $('.rv-task').hidden = mode !== 'busy'
    $('.rv-form').hidden = mode !== 'setup'
    $('.rv-view-controls').hidden = mode !== 'setup'
    button('abort').hidden = mode !== 'busy'
    button('edit').hidden = mode !== 'ready'
    button('share').hidden =
      mode !== 'ready' || !sourceFile || !navigator.canShare?.({ files: [sourceFile] })
    button('encode').hidden = mode !== 'setup'
    canvas.hidden = mode === 'ready'
    video.hidden = save.hidden = mode !== 'ready'
  }
  function report(current, total, size, live) {
    if (live)
      note(
        live === 'audio'
          ? 'Preparing engine and road audio…'
          : 'Recording in real time. Keep this tab open.',
      )
    const pct = Math.floor((current / total) * 100)
    $('.rv-task strong').textContent =
      live === 'audio'
        ? 'Mixing audio · ' + pct + '%'
        : pct === 100
          ? 'Finishing video…'
          : 'Creating video · ' + pct + '%'
    $('.rv-task progress').value = current / total
    $('.rv-task small').textContent = current + ' / ' + total + ' frames · ' + bytes(size)
  }
  function release() {
    video.pause()
    video.removeAttribute('src')
    video.load()
    save.removeAttribute('href')
    if (url) URL.revokeObjectURL(url)
    url = null
    sourceFile = null
  }
  async function encode() {
    if (job || closed) return
    stop()
    const s = configuration()
    if (s.expected > limit) return
    const cancel = (job = new AbortController())
    view('busy')
    note('Keep this tab open while the video is being created.')
    report(0, s.frames, 0)
    const start = () => {
      target(s)
      stage.reset()
      previous = null
    }
    const paint = (i, audioOnly = false) => {
      if (!i) {
        stage.reset()
        previous = null
      }
      return render(s.start + (i * s.rate) / s.fps, s, i === 0, audioOnly)
    }
    try {
      start()
      const file = await movie(canvas, s, cancel.signal, paint, report)
      if (cancel.signal.aborted || closed) return
      const ext = file.type.includes('mp4') ? 'mp4' : 'webm'
      const name = 'Rover-Rally-' + String(race.track.name).replace(/[^a-z0-9]+/gi, '-') + '.' + ext
      const link = (url = URL.createObjectURL(file))
      save.href = link
      save.download = name
      video.src = link
      video.onloadedmetadata = () => {
        if (!closed && url === link) video.currentTime = Math.min(0.01, s.seconds / 4)
      }
      if (typeof File === 'function') sourceFile = new File([file], name, { type: file.type })
      view('ready')
      $('.rv-quote').textContent =
        ext.toUpperCase() + ' · ' + duration(s.seconds) + ' · ' + bytes(file.size)
      note('Video ready')
    } catch (error) {
      if (closed) return
      const stopped = cancel.signal.aborted
      release()
      view('setup')
      note(
        stopped
          ? 'Export cancelled. Your settings are still here.'
          : /^(Try |Large clip|Return |This encoder)/.test(error.message)
            ? error.message
            : 'Could not create the clip. Try 480p or silent video.',
      )
    } finally {
      job = null
      if (!closed && !url) repaint()
    }
  }
  function close() {
    if (job) {
      job.abort()
      return
    }
    dispose()
    restore()
  }
  function dispose() {
    if (closed) return
    closed = true
    stop()
    cancelAnimationFrame(frameWanted)
    job?.abort()
    release()
    document.removeEventListener('visibilitychange', hide)
    host.canvas.removeEventListener('webglcontextlost', hide)
    resize.disconnect()
    canvas.width = canvas.height = 1
    modal.close()
    modal.remove()
  }
  function hide(e) {
    if (!document.hidden && e.type === 'visibilitychange') return
    stop()
    job?.abort()
  }
  const api = { size: null, close, dispose }
  modal.addEventListener('keydown', e => e.stopPropagation())
  modal.addEventListener('cancel', e => {
    e.preventDefault()
    close()
  })
  modal.addEventListener('click', async e => {
    e.stopPropagation()
    const key = e.target.closest('[data-film]')?.dataset.film
    if (!key) return
    if (key === 'close') return close()
    if (key === 'abort') return job?.abort()
    if (key === 'encode') return encode()
    if (key === 'edit') {
      release()
      view('setup')
      update()
      return
    }
    if (key === 'share') {
      try {
        await navigator.share({ files: [sourceFile] })
      } catch (error) {
        if (error.name !== 'AbortError') note('Use Save video to keep this clip.')
      }
      return
    }
    if (key === 'preview') {
      if (playing) return stop()
      const s = configuration()
      if (snap.current >= s.end) snap.current = s.start
      playing = true
      button('preview').textContent = 'Ⅱ'
      button('preview').setAttribute('aria-label', 'Pause preview')
      return run(performance.now())
    }
    if (key === 'all') rangeTo(from, to, now)
    if (key === 'finish') {
      const end = Math.min(to, (race.results.find(r => r.index === focus)?.finished || to) + 0.75)
      rangeTo(Math.max(from, end - 8), end, Math.max(from, end - 8))
    }
    if (key === 'around') rangeTo(now - 6, now + 6, now)
    if (['story', 'wide', 'square', 'source'].includes(key)) {
      snap.frame = key
      update()
    }
  })
  const change = e => {
    const node = e.target
    const key = node.dataset.range ?? node.name
    if (key === 'preview') {
      stop()
      snap.current = +node.value
      repaint()
    } else if (key === 'start' || key === 'end') {
      if (e.type === 'input' && node.type === 'number') return
      const n = Number.isFinite(node.valueAsNumber)
        ? node.valueAsNumber
        : key === 'start'
          ? from
          : to
      const start = key === 'start' ? clip(n, from, +get('end').value - min) : +get('start').value
      const end = key === 'end' ? clip(n, start + min, to) : +get('end').value
      rangeTo(start, end, key === 'start' ? start : end)
    } else if (node.matches('select,input')) update()
  }
  modal.addEventListener('input', change)
  modal.addEventListener('change', change)
  document.addEventListener('visibilitychange', hide)
  host.canvas.addEventListener('webglcontextlost', hide)
  modal.showModal()
  view('setup')
  update()
  return api
}
