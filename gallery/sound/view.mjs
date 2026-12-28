import { clamp, download } from '../paint.mjs'
import { audition } from '../loop/player.mjs'
import { inspectWav, readWindow, previewChannel, exportWav, limit } from './wav.mjs'
import { meters } from './meters.mjs'

const rate = 24000
const seconds = frame => (frame / rate).toFixed(2)
const names = { input: 'original', clean: 'filtered', removed: 'removed' }

export default function make(app) {
  document.body.classList.add('sound')
  const { a, e, get, tr, $, extra } = app
  let sec, unit, db
  app.localize(() => {
    sec = tr(' с', ' s')
    unit = tr(' Гц', ' Hz')
    db = tr(' дБ', ' dB')
  })
  const history = []
  let request = 0,
    mode = 'clean',
    anchor = null,
    pointer = null,
    hover = null,
    slider = null,
    title = '',
    local = null
  app.markup(
    extra,
    tr => `
    <div id="restorer">
      <div id="audioHeader"><div id="clipTop">
        <div id="sourceName"><strong id="clipName"></strong><small id="clipInfo"></small></div>
        <div id="selection"><span id="selectionTitle">${tr('Участок', 'Selection')}</span><output id="bounds"></output></div>
        <div id="readLevel"><span id="focusHz"></span><output id="drop"></output></div>
      </div>
<div id="waveWindow" hidden>
          <div class="recordLine">
            <output id="recordFormat"></output>
            <button id="exportInfo">${tr('О файле', 'File details')}</button>
          </div>
          <div class="seekLine">
            <label id="windowLabel" for="windowStart">${tr('От, с', 'From, s')}</label>
            <input id="windowStart" type="number" step=".01" min="0" value="0">
            <input id="windowSeek" type="range" min="0" step="1" value="0" aria-label="${tr('Начало окна', 'Window start')}">
            <button id="windowEnd">${tr('Конец', 'End')}</button>
            <select id="previewChannel" aria-label="${tr('Канал для прослушивания', 'Preview channel')}">
              <option value="mix">${tr('Микс', 'Mix')}</option>
              <option value="left">${tr('Левый', 'Left')}</option>
              <option value="right">${tr('Правый', 'Right')}</option>
            </select>
          </div>
          <dialog id="audioInfo" aria-labelledby="audioInfoTitle">
            <h2 id="audioInfoTitle">${tr('Запись и выгрузка', 'Recording and export')}</h2>
            <p id="fileData"></p>
            <p>${tr('График и прослушивание показывают одно окно в моно при 24 кГц. При смене окна выделение начинается заново. Для сравнения каналов выберите левый или правый.', 'Display and playback preview a single window in mono at 24 kHz. Changing windows replaces the selection. Choose left or right to compare stereo channels.')}</p>
            <p>${tr('Весь файл сохранится с исходными частотой и каналами. В режиме «Очищено» фильтр работает отдельно в каждом канале, только на выделенном участке. В режиме «Удалено» вне участка будет тишина. «Оригинал» возвращает исходный файл.', 'The full file keeps its original rate and channels. Filtered mode treats each channel separately, only inside the selection. Removed mode leaves silence elsewhere. Original returns your source file.')}</p>
            <p>${tr('Служебные поля WAV сохраняются. Они могут содержать личные данные. Файл остаётся на устройстве.', 'Original WAV metadata is preserved. It can contain personal details. Processing stays on this device.')}</p>
            <button id="closeAudioInfo">${tr('Понятно', 'Done')}</button>
          </dialog>
        </div>
      </div>
      <div id="graphDeck">
        <section id="spectral">
          <div class="sectionTop">
            <h2 id="spectrum-title"></h2>
            <button id="whole">${tr('Всё время', 'Full clip')}</button>
            <button id="undoAudio">${tr('Отмена', 'Undo')}</button>
          </div>
          <div id="heat">
            <div id="freqTicks"><span>360</span><span>300</span><span>240</span><span>180</span><span>120</span><span>60</span><span>20</span></div>
            <div id="timePlot" role="img">
              <canvas id="waterline"></canvas><canvas id="brushPaint"></canvas>
              <i id="audioHead" hidden></i>
            </div>
            <span id="axes">${tr('Гц', 'Hz')}</span><div id="timeTicks"></div>
            <div id="previewWave"><canvas id="previewShape"></canvas></div>
          </div>
        </section>
        <section id="comparison">
          <div class="sectionTop">
            <h2>${tr('В выделении', 'Selection spectrum')}</h2>
            <div class="reading before">${tr('До', 'Before')} <span id="dbIn"></span></div>
            <div class="reading after">${tr('После', 'After')} <span id="dbOut"></span></div>
          </div>
          <div id="bandsFrame"><canvas id="bands" role="img"></canvas></div>
        </section>
      </div>
      <div id="listenRow">
        <output id="brushHint"></output>
        <div id="monitor"></div>
      </div>
    </div>`,
  )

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
      ['late', () => tr('Поздний гул', 'Late hum')],
      ['steady', () => tr('Постоянный гул', 'Steady hum')],
    ],
    key => sample(key),
  )
  app.localize(() => {
    clips.setAttribute('aria-label', tr('Запись', 'Recording'))
  })
  app.upload('track', () => tr('Свой WAV', 'Open WAV'), '.wav,audio/wav', load)
  const harmonic = app.select(
    'harmonics',
    [
      [1, () => tr('Один тон', 'One tone')],
      [2, () => tr('Два тона', 'Two tones')],
      [3, () => tr('Три тона', 'Three tones')],
    ],
    n => change(() => e.filter(get('hz'), get('width'), +n)),
  )
  app.localize(() => {
    harmonic.setAttribute('aria-label', tr('Основной тон и гармоники', 'Fundamental and harmonics'))
  })
  const hz = app.range(
    'hz',
    () => tr('Частота', 'Frequency'),
    20,
    360,
    60,
    1,
    value => change(() => e.filter(value, get('width'), get('harmonics')), 'hz'),
    v => v + unit,
  )
  const width = app.range(
    'width',
    () => tr('Ширина', 'Width'),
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
      ['input', () => tr('Оригинал', 'Original')],
      ['clean', () => tr('Очищено', 'Filtered')],
      ['removed', () => tr('Удалено', 'Removed')],
    ],
    key => {
      mode = key
      map.waveform(mode)
      if (activeWindow()) player.replace(samples())
      saveLabel()
    },
  )
  app.localize(() => {
    choice.setAttribute('aria-label', tr('Что слушать и сохранять', 'Playback and export'))
  })
  const listen = app.button(
    'listen',
    () => tr('Слушать', 'Listen'),
    () => activeWindow() && player.toggle(samples),
    'action',
  )
  const save = app.button(
    'save',
    () => tr('Сохранить WAV', 'Save WAV'),
    () => {
      const part = activeWindow()
      const filename = names[mode] + '.wav'
      if (!part) return
      try {
        const { data, limited } = exportWav(app.vm, part, mode)
        download(data, filename, 'audio/wav')
        if (limited)
          app.say(tr('Ограничены пики. Отсчётов ', 'Limited peak samples ') + limited, 3800)
      } catch {
        app.say(
          tr(
            'Не удалось сохранить файл. Проверьте исходную запись.',
            'Could not save this WAV. Check the original file.',
          ),
          4200,
        )
      }
    },
  )
  const modelData = app.button(
    'model-data',
    () => tr('Сохранить спектр', 'Save spectrum'),
    () => {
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
    },
  )
  $('monitor').append(choice, listen, save, modelData)
  const player = audition({
    loop: false,
    change(on) {
      listen.textContent = on ? tr('Стоп', 'Stop') : tr('Слушать', 'Listen')
      listen.setAttribute('aria-pressed', String(on))
      $('audioHead').hidden = !on
    },
    error: () =>
      app.say(
        tr('Браузер не смог воспроизвести запись.', 'The browser could not play the recording.'),
      ),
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
      ? tr(
          'Укажи конец полосы. Отмена сбросит первое касание.',
          'Tap the other end of the stripe. Undo cancels the first tap.',
        )
      : get('limited') > 0
        ? tr('Ограничены пики в выделении. Отсчётов ', 'Limited samples inside the selection ') +
          get('limited')
        : tr(
            'Проведи по полосе гула или коснись её начала и конца.',
            'Drag along a hum stripe, or tap its start and end.',
          )
    $('brushHint').textContent =
      !activeWindow() && !anchor
        ? tr(
            'Выбери участок на карте. Звук доступен для своего WAV.',
            'Select a strip. Open your own WAV to listen or save audio.',
          )
        : message
    $('undoAudio').disabled = !anchor && !history.length
    plot.setAttribute(
      'aria-label',
      tr(
        'Время по горизонтали, частота по вертикали. ',
        'Time on the horizontal axis and frequency on the vertical. ',
      ) + message,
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
    $('spectrum-title').textContent = loaded
      ? tr('Исходная запись', 'Original recording')
      : tr('Модель', 'Model spectrum')
    $('readLevel').title = loaded
      ? tr(
          'Сравнение в окне Ханна на выделенном участке.',
          'Comparison over the selection with a Hann window.',
        )
      : tr('Расчётное ослабление в полосе 1 Гц.', 'Predicted reduction in a one-hertz bin.')
    $('clipInfo').textContent = loaded
      ? tr('Просмотр · ', 'Preview · ') +
        seconds(get('length')) +
        sec +
        tr(' · 24 кГц · Моно', ' · 24 kHz · Mono')
      : tr('Модель без звука', 'Frequency model · silent')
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
    $('selectionTitle').textContent =
      part && app.phone ? tr('Моно · 24 кГц', 'Mono · 24 kHz') : tr('Участок', 'Selection')
    $('whole').textContent = part?.recording.lastStart
      ? tr('Всё окно', 'Full window')
      : tr('Всё время', 'Full clip')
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
      (channels === 2 ? tr('Стерео', 'Stereo') : tr('Моно', 'Mono'))
    $('recordFormat').textContent = tr('Весь WAV · ', 'Full WAV · ') + details
    $('fileData').textContent =
      details + ' · ' + (type === 3 ? 'Float ' : 'PCM ') + bits + tr(' бит', ' bit')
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
        app.say(
          tr('Не удалось открыть выбранное окно записи.', 'Could not read the selected window.'),
          3500,
        )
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
      if (file.size > limit)
        throw Error(tr('Максимальный размер файла 128 МиБ.', 'Choose a file up to 128 MiB.'))
      const recording = await inspectWav(file, tr)
      if (id !== request) return
      const part = await readWindow(recording)
      if (id !== request) return release(part)
      release(local?.part)
      local = { name: file.name, part, channel: 'mix' }
      if (!clips.querySelector('option[value="local"]'))
        clips.add(new Option(tr('Свой файл', 'Local file'), 'local'))
      displayPart()
    } catch (error) {
      if (id === request) {
        if (error.message.includes('normalised range'))
          throw Error(
            tr(
              'Отсчёты Float WAV должны быть конечными и лежать между −1 и 1.',
              'Float WAV samples must be finite and between −1 and 1.',
            ),
          )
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
    language() {
      const option = clips.querySelector('option[value="local"]')
      if (option) option.textContent = tr('Свой файл', 'Local file')
      listen.textContent = player.playing ? tr('Стоп', 'Stop') : tr('Слушать', 'Listen')
      map.ticks()
      sync(true)
      const point = hover ?? anchor ?? pointer?.origin
      if (point) preview(point)
    },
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
    draw() {
      if (player.playing) $('audioHead').style.left = player.phase() * 100 + '%'
    },
  }
}
