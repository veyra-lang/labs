import { clamp, download } from '../paint.mjs'
import { audition } from '../loop/player.mjs'
import { inspectWav, readWindow, previewChannel, exportWav, limit } from './wav.mjs'
import { meters } from './meters.mjs'
import { dive } from './dive.mjs'
import { snow, water, waters, whale } from './sea.mjs'

const rate = 24000
const seconds = frame => (frame / rate).toFixed(2)
const names = { input: 'original', clean: 'filtered', removed: 'removed' }

export default function make(app) {
  document.body.classList.add('sound')
  const under = dive(app)
  if (under) return under
  const { a, e, get, $, extra } = app
  let sec, unit, db

  sec = ' s'
  unit = ' Hz'
  db = ' dB'

  const history = []
  let request = 0,
    mode = 'clean',
    anchor = null,
    pointer = null,
    hover = null,
    slider = null,
    title = '',
    local = null
  extra.innerHTML = `
    <div id="restorer">
      <div id="audioHeader"><div id="clipTop">
        <div id="sourceName"><strong id="clipName"></strong><small id="clipInfo"></small></div>
        <div id="selection"><span id="selectionTitle">Selection</span><output id="bounds"></output></div>
        <div id="readLevel"><span id="focusHz"></span><output id="drop"></output><a id="diveCall" href="?rush=1">Song watch</a></div>
      </div>
<div id="waveWindow" hidden>
          <div class="recordLine">
            <output id="recordFormat"></output>
            <button id="exportInfo">File details</button>
          </div>
          <div class="seekLine">
            <label id="windowLabel" for="windowStart">From, s</label>
            <input id="windowStart" type="number" step=".01" min="0" value="0">
            <input id="windowSeek" type="range" min="0" step="1" value="0" aria-label="Window start">
            <button id="windowEnd">End</button>
            <select id="previewChannel" aria-label="Preview channel">
              <option value="mix">Mix</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </div>
          <dialog id="audioInfo" aria-labelledby="audioInfoTitle">
            <h2 id="audioInfoTitle">Recording and export</h2>
            <p id="fileData"></p>
            <p>Display and playback preview a single window in mono at 24 kHz. Changing windows replaces the selection. Choose left or right to compare stereo channels.</p>
            <p>The full file keeps its original rate and channels. Filtered mode treats each channel separately, only inside the selection. Removed mode leaves silence elsewhere. Original returns your source file.</p>
            <p>Original WAV metadata is preserved. It can contain personal details. Processing stays on this device.</p>
            <button id="closeAudioInfo">Done</button>
          </dialog>
        </div>
      </div>
      <div id="graphDeck">
        <section id="spectral">
          <div class="sectionTop">
            <h2 id="spectrum-title"></h2>
            <button id="whole">Full clip</button>
            <button id="undoAudio">Undo</button>
          </div>
          <div id="heat">
            <div id="freqTicks"><span>360</span><span>300</span><span>240</span><span>180</span><span>120</span><span>60</span><span>20</span></div>
            <div id="timePlot" role="img">
              <canvas id="waterline"></canvas><canvas id="brushPaint"></canvas>
              <i class="sweep"></i><i id="audioHead" hidden></i>
            </div>
            <span id="axes">Hz</span><div id="timeTicks"></div>
            <div id="previewWave"><canvas id="previewShape"></canvas></div>
          </div>
        </section>
        <section id="comparison">
          <div class="sectionTop">
            <h2>Selection spectrum</h2>
            <div class="reading before">Before <span id="dbIn"></span></div>
            <div class="reading after">After <span id="dbOut"></span></div>
          </div>
          <div id="bandsFrame"><canvas id="bands" role="img"></canvas></div>
        </section>
      </div>
      <div id="listenRow">
        <output id="brushHint"></output>
        <div id="monitor"></div>
      </div>
    </div>`

  const activeWindow = () => (clips.value === 'local' ? local?.part : null)
  const offset = () => {
    const p = activeWindow()
    return p ? p.start / p.recording.sr : 0
  }
  const map = meters(app, offset)
  const plot = $('timePlot')
  const clips = app.select(
    'example',
    [
      ['late', () => 'Late hum'],
      ['steady', () => 'Steady hum'],
    ],
    key => sample(key),
  )

  clips.setAttribute('aria-label', 'Recording')

  app.upload('track', 'Open WAV', '.wav,audio/wav', load)
  const harmonic = app.select(
    'harmonics',
    [
      [1, () => 'One tone'],
      [2, () => 'Two tones'],
      [3, () => 'Three tones'],
    ],
    n => change(() => e.filter(get('hz'), get('width'), +n)),
  )

  harmonic.setAttribute('aria-label', 'Fundamental and harmonics')

  const hz = app.range(
    'hz',
    'Frequency',
    20,
    360,
    60,
    1,
    value => change(() => e.filter(value, get('width'), get('harmonics')), 'hz'),
    v => v + unit,
  )
  const width = app.range(
    'width',
    'Width',
    0.5,
    25,
    4,
    0.5,
    value => change(() => e.filter(get('hz'), value, get('harmonics')), 'width'),
    v => v + unit,
  )
  for (const node of [hz, width])
    node.onchange = () => {
      slider = null
    }
  const choice = app.select(
    'audition',
    [
      ['input', () => 'Original'],
      ['clean', () => 'Filtered'],
      ['removed', () => 'Removed'],
    ],
    key => {
      mode = key
      map.waveform(mode)
      if (activeWindow()) player.replace(samples())
      saveLabel()
    },
  )

  choice.setAttribute('aria-label', 'Playback and export')

  const listen = app.button(
    'listen',
    'Listen',
    () => activeWindow() && player.toggle(samples),
    'action',
  )
  const save = app.button('save', 'Save WAV', () => {
    const part = activeWindow()
    const filename = names[mode] + '.wav'
    if (!part) return
    try {
      const { data, limited } = exportWav(app.vm, part, mode)
      download(data, filename, 'audio/wav')
      if (limited) app.say('Limited peak samples ' + limited, 3800)
    } catch {
      app.say('Could not save this WAV. Check the original file.', 4200)
    }
  })
  const modelData = app.button('model-data', 'Save spectrum', () => {
    if (activeWindow() || !get('diagram')) return
    const csv = [
      'frequency_hz,model_db,estimated_db,start_seconds,end_seconds,filter_hz,width_hz,notches',
    ]
    const settings = ['first', 'last']
      .map(key => get(key) / rate)
      .concat(['hz', 'width', 'harmonics'].map(get))
    for (let i = 0; i < 341; i++)
      csv.push([20 + i, a['bin.before'][i], a['bin.after'][i], ...settings].join(','))
    download(csv.join('\r\n') + '\r\n', 'filter-model.csv', 'text/csv;charset=utf-8')
  })
  $('monitor').append(choice, listen, save, modelData)
  const player = audition({
    loop: false,
    change(on) {
      listen.textContent = on ? 'Stop' : 'Listen'
      listen.setAttribute('aria-pressed', String(on))
      $('audioHead').hidden = !on
    },
    error: () => app.say('The browser could not play the recording.'),
  })
  function samples() {
    return a[mode].subarray(0, get('length'))
  }
  function saveLabel() {
    save.title = choice.selectedOptions[0].text + ' · ' + names[mode] + '.wav'
    save.setAttribute('aria-label', save.textContent + ' · ' + choice.selectedOptions[0].text)
    $('monitor').dataset.mode = mode
  }

  function clearBrush() {
    pointer = null
    anchor = null
    hover = null
  }
  function change(fn, range = null) {
    if (!range || range !== slider) {
      if (history.length === 32) history.shift()
      history.push(['first', 'last', 'hz', 'width', 'harmonics'].map(get))
    }
    slider = range
    clearBrush()
    fn()
    if (activeWindow()) player.replace(samples())
    sync()
  }
  $('whole').onclick = () =>
    change(() => {
      e.region(0, get('length'))
      e.filter(get('hz'), get('width'), get('harmonics'))
    })
  $('undoAudio').onclick = () => {
    if (anchor || pointer) {
      clearBrush()
      sync()
      return
    }
    const previous = history.pop()
    if (!previous) return
    slider = null
    const [start, end, center, band, count] = previous
    e.region(start, end)
    e.filter(center, band, count)
    if (activeWindow()) player.replace(samples())
    sync()
  }
  function label(region) {
    const first = region?.lo ?? get('first')
    const last = region?.hi ?? get('last')
    const clock = i => (i / rate + offset()).toFixed(2)
    $('bounds').textContent = clock(first) + '–' + clock(last) + sec
    $('focusHz').textContent = (region?.center ?? get('hz')) + unit
    $('drop').textContent = region
      ? '…'
      : a['bin.before'][get('hz') - 20] < -80
        ? '—'
        : (get('difference') < 0 ? '+' : '−') + Math.abs(get('difference')).toFixed(1) + db
  }
  function hint() {
    const message = anchor
      ? 'Tap the other end of the stripe. Undo cancels the first tap.'
      : get('limited') > 0
        ? 'Limited samples inside the selection ' + get('limited')
        : 'Drag along a hum stripe, or tap its start and end.'
    $('brushHint').textContent =
      !activeWindow() && !anchor
        ? 'Select a strip. Open your own WAV to listen or save audio.'
        : message
    $('undoAudio').disabled = !anchor && !history.length
    plot.setAttribute(
      'aria-label',
      'Time on the horizontal axis and frequency on the vertical. ' + message,
    )
  }
  function sync(preserveControls = false) {
    if (!preserveControls) {
      hz.update(get('hz'))
      width.update(get('width'))
      harmonic.value = String(get('harmonics'))
      choice.value = mode
    }
    saveLabel()
    label()
    hint()
    contextInfo(preserveControls)
    const loaded = !!activeWindow()
    $('clipName').textContent = loaded ? title : clips.selectedOptions[0].text
    choice.hidden = listen.hidden = save.hidden = !loaded
    modelData.hidden = loaded
    $('restorer').dataset.source = loaded ? 'file' : 'model'
    $('spectrum-title').textContent = loaded ? 'Original recording' : 'Model spectrum'
    $('readLevel').title = loaded
      ? 'Comparison over the selection with a Hann window.'
      : 'Predicted reduction in a one-hertz bin.'
    $('clipInfo').textContent = loaded
      ? 'Preview · ' + seconds(get('length')) + sec + ' · 24 kHz · Mono'
      : 'Frequency model · silent'
    const slot = get('hz') - 20
    const measured = key => Math.max(-120, a[key][slot]).toFixed(1)
    $('dbIn').textContent = measured('bin.before') + db
    $('dbOut').textContent = measured('bin.after') + db
    $('bands').setAttribute(
      'aria-label',
      $('focusHz').textContent + '. ' + $('dbIn').textContent + ' / ' + $('dbOut').textContent,
    )
    map.patch()
    map.levels()
    if (loaded) map.waveform(mode)
  }
  function initialise(name, n, start) {
    player.stop()
    mode = 'clean'
    slider = null
    history.length = 0
    title = name
    clearBrush()
    if (activeWindow()) e.analyse(n)
    e.region(start, n)
    e.filter(60, 4, 3)
    map.prepare()
    map.record()
    sync()
  }
  function setLoading(flag) {
    for (const element of [
      save,
      listen,
      $('windowSeek'),
      $('windowEnd'),
      $('windowStart'),
      $('previewChannel'),
    ])
      element.disabled = flag
  }
  function contextInfo(preserveControls = false) {
    const part = activeWindow()
    $('waveWindow').hidden = !part
    $('selectionTitle').textContent = part && app.phone ? 'Mono · 24 kHz' : 'Selection'
    $('whole').textContent = part?.recording.lastStart ? 'Full window' : 'Full clip'
    if (!part) return
    const { recording, start } = part
    const { sr, frames, channels, bits, lastStart, type } = recording
    const long = lastStart > 0
    const slider = $('windowSeek')
    slider.max = String(lastStart)
    if (!preserveControls) slider.value = String(start)
    $('windowStart').max = String(Math.ceil((lastStart * 100) / sr) / 100)
    if (!preserveControls) $('windowStart').value = (start / sr).toFixed(2)
    for (const id of ['windowStart', 'windowLabel', 'windowSeek', 'windowEnd']) $(id).hidden = !long
    $('previewChannel').hidden = channels === 1
    if (!preserveControls) $('previewChannel').value = local.channel
    const details =
      (frames / sr).toFixed(2) +
      sec +
      ' · ' +
      sr +
      unit +
      ' · ' +
      (channels === 2 ? 'Stereo' : 'Mono')
    $('recordFormat').textContent = 'Full WAV · ' + details
    $('fileData').textContent = details + ' · ' + (type === 3 ? 'Float ' : 'PCM ') + bits + ' bit'
  }
  function release(part) {
    if (!part) return
    part.pcm.fill(0)
    new Uint8Array(part.view.buffer).fill(0)
  }
  function clearData() {
    // Both the raw window and its derived spectra belong to the previous
    // input. A shorter window must not leave the old tail in Wasm.
    for (const values of Object.values(a)) values.fill(0)
    for (const key of [
      'wetA',
      'wetB',
      'wetC',
      'wetU',
      'wetV',
      'measured',
      'cached',
      'peak',
      'limited',
      'difference',
    ])
      e[key].value = 0
    map.clear()
  }
  function forget() {
    ++request
    player.stop()
    release(local?.part)
    local = null
    title = ''
    history.length = 0
    slider = null
    clearBrush()
    $('clipName').textContent = $('fileData').textContent = $('recordFormat').textContent = ''
    clearData()
  }
  window.addEventListener('pagehide', forget)
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload()
  })
  function displayPart() {
    const part = local.part
    clearData()
    a.input.set(part.pcm)
    clips.value = 'local'
    initialise(local.name, part.pcm.length, 0)
  }
  async function seekWindow(start) {
    const previous = activeWindow()
    if (!previous) return
    const id = ++request
    setLoading(true)
    player.stop()
    try {
      const next = await readWindow(previous.recording, start, local.channel)
      if (id !== request) return release(next)
      release(previous)
      local.part = next
      displayPart()
    } catch {
      if (id === request) {
        contextInfo()
        app.say('Could not read the selected window.', 3500)
      }
    } finally {
      if (id === request) setLoading(false)
    }
  }
  $('windowSeek').oninput = () => {
    const rec = activeWindow()?.recording
    if (rec) $('windowStart').value = (+$('windowSeek').value / rec.sr).toFixed(2)
  }
  $('windowSeek').onchange = () => seekWindow(+$('windowSeek').value)
  $('windowEnd').onclick = () => seekWindow(activeWindow().recording.lastStart)
  $('windowStart').onchange = () => {
    const { sr, lastStart } = activeWindow().recording
    const seconds = $('windowStart').valueAsNumber
    if (!Number.isFinite(seconds)) return contextInfo()
    seekWindow(clamp(Math.round(seconds * sr), 0, lastStart))
  }
  $('previewChannel').onchange = () => {
    const part = activeWindow()
    if (!part) return
    const next = $('previewChannel').value
    player.stop()
    clearBrush()
    const first = get('first'),
      last = get('last')
    part.pcm.fill(0)
    part.pcm = previewChannel(part, next)
    local.channel = next
    a.input.set(part.pcm)
    e.analyse(part.pcm.length)
    e.region(first, last)
    e.filter(get('hz'), get('width'), get('harmonics'))
    map.prepare()
    map.record()
    sync()
  }
  $('exportInfo').onclick = () => {
    player.stop()
    $('audioInfo').showModal()
  }
  $('closeAudioInfo').onclick = () => $('audioInfo').close()
  function sample(which) {
    ++request
    player.stop()
    setLoading(false)
    clips.value = which
    if (which === 'local' && local) {
      displayPart()
      return
    }
    const late = which === 'late'
    clearData()
    e.calibration(late)
    initialise(clips.selectedOptions[0].text, get('length'), late ? 4 * rate : 0)
  }
  async function load(file) {
    const id = ++request
    setLoading(true)
    player.stop()
    try {
      if (file.size > limit) throw Error('Choose a file up to 128 MiB.')
      const recording = await inspectWav(file)
      if (id !== request) return
      const part = await readWindow(recording)
      if (id !== request) return release(part)
      release(local?.part)
      local = { name: file.name, part, channel: 'mix' }
      if (!clips.querySelector('option[value="local"]'))
        clips.add(new Option('Local file', 'local'))
      displayPart()
    } catch (error) {
      if (id === request) {
        if (error.message.includes('normalised range'))
          throw Error('Float WAV samples must be finite and between −1 and 1.')
        throw error
      }
    } finally {
      if (id === request) setLoading(false)
    }
  }

  function point(event) {
    const box = plot.getBoundingClientRect()
    const time = clamp((event.clientX - box.x) / box.width)
    const freq = clamp(1 - (event.clientY - box.y) / box.height)
    return {
      frame: clamp(Math.round((get('length') * time) / 240) * 240, 0, get('length')),
      hz: Math.round(20 + 340 * freq),
      x: event.clientX,
      y: event.clientY,
    }
  }
  function preview(p) {
    const origin = anchor ?? pointer?.origin
    if (!origin) {
      map.patch(null, p)
      return
    }
    const lo = Math.min(origin.frame, p.frame),
      hi = Math.max(origin.frame, p.frame)
    const center = Math.round((origin.hz + p.hz) / 2)
    const extent = Math.abs(origin.hz - p.hz)
    const region = { lo, hi, center, band: extent < 3 ? get('width') : Math.min(25, extent) }
    label(region)
    map.patch(region, p)
  }
  plot.onpointerdown = event => {
    if (event.button !== 0 || pointer) return
    event.preventDefault()
    plot.setPointerCapture(event.pointerId)
    pointer = { id: event.pointerId, origin: point(event) }
    preview(pointer.origin)
  }
  plot.onpointermove = event => {
    if (pointer && pointer.id !== event.pointerId) return
    hover = point(event)
    preview(hover)
  }
  plot.onpointerleave = () => {
    if (!pointer) {
      hover = null
      map.patch()
      label()
      if (anchor) preview(anchor)
    }
  }
  plot.onpointercancel = () => {
    clearBrush()
    sync()
  }
  plot.onpointerup = event => {
    if (!pointer || pointer.id !== event.pointerId) return
    const start = anchor ?? pointer.origin,
      end = point(event)
    pointer = null
    if (!anchor && Math.hypot(start.x - end.x, start.y - end.y) < 5) {
      anchor = start
      hint()
      preview(start)
      return
    }
    change(() => e.brush(start.frame, end.frame, start.hz, end.hz, get('harmonics')))
  }

  sample('late')
  return {
    reset() {
      forget()
      clips.querySelector('option[value="local"]')?.remove()
      sample('late')
    },
    resize() {
      map.record()
      sync(true)
      if (anchor) preview(anchor)
    },
    key(k) {
      if (k === 'Escape' && (pointer || anchor)) {
        clearBrush()
        sync()
      }
    },
    pause(paused) {
      if (paused) {
        player.stop()
        clearBrush()
        hint()
        label()
        map.patch()
      }
    },
    draw(t) {
      // A humpback swims past behind the desk while you work.
      const { g, w, h } = app
      water(g, w, h, t, { place: waters[1], shade: 0.8 })
      whale(g, 2, w * 1.06 - ((t * 22) % (w * 1.9)), h * 0.3, w * 0.5, t, 0.5)
      snow(g, w, h, t, 14)
      if (player.playing) $('audioHead').style.left = player.phase() * 100 + '%'
    },
  }
}
