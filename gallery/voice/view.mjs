import { cleanLabel as clean } from './dictionary.mjs'
import { dictionaryDialog } from './files.mjs'
import { layout, icon } from './screen.mjs'
import { sensor } from './model.mjs'
import { paintFrame, ink, lips } from './films.mjs'
import { source, exportClip, exportFormat } from './input.mjs'

const defaultMarker = '#04d8ee'
const frames = 64,
  seconds = 2.6
const number = value => value.toFixed(3)
const names = [lips, ink]

export default function silentWords(app) {
  layout(app)
  const { get, a, e } = app
  const $ = name => app.$('v-' + name)
  const text = (key, value) => {
    if ($(key).textContent !== String(value)) $(key).textContent = value
  }
  const press = (key, on) => $(key).setAttribute('aria-pressed', String(!!on))
  const model = sensor(app.vm)
  const film = $('film').getContext('2d', { alpha: false, willReadFrequently: true })
  const overlay = $('mark').getContext('2d')
  const chart = $('chart').getContext('2d')
  let mode = 1,
    personal = false,
    clip = 0,
    variation = 2,
    selected = -1
  let job = null,
    outcome = null,
    tracked = false,
    picking = false,
    drag = null,
    stale = true
  let liveAt = -1,
    liveStamp = -1,
    capturedAt = 0,
    review = 34,
    previewed = false
  const books = [Array(8).fill(null), Array(8).fill(null)]
  const media = source(() => {
    closeInput()
    alertUser('camera')
  })
  const demo = () => media.kind === 'demo'
  const book = () => books[mode]
  const labels = () => (personal ? book() : names[mode])
  const trained = () => labels().filter((entry, i) => entry && e.examples(i) >= 2).length
  const samples = () => (selected < 0 ? 0 : e.examples(selected))
  const motion = () => (mode ? 'Pen tip' : 'Lip movement')
  const message = key =>
    ({
      file: 'Choose a local MP4, MOV, WebM or Ogg file up to 256 MiB.',
      video: 'Cannot read the video. Check the recording format.',
      camera: 'The camera is unavailable. Check permission or use a local video.',
      duration: 'Use a clip between half a second and ten minutes.',
      export: 'This browser could not export the drawing.',
      name: 'Enter both the word and its language.',
      exists: 'That entry exists. Select it from the dictionary.',
      color: 'Pick a bright, saturated patch on the pen tip.',
      [-1]: 'First capture one motion.',
      [-2]: mode
        ? 'Marker lost. Pick the marker colour and keep the tip in frame.'
        : 'Lips not found. Frame the mouth more tightly in even light.',
      [-3]: 'Too little movement for a comparison.',
      [-4]: 'Three examples are already saved.',
      [-5]: 'That example is already saved. Use a different take.',
      [-6]: 'This is too close to another word. Choose a more distinct motion.',
      [-7]: 'This differs too much from the first example. Try another take.',
      [-8]: 'Save two examples each of two distinct words first.',
      [-9]: 'The nearest word is outside its distance limit.',
      [-11]: 'This take is already in your dictionary. Show a new movement.',
      [-10]: 'Two words are too close to distinguish.',
    })[key] || 'Try another example.'
  function alertUser(key) {
    $('alert').hidden = !key
    text('alert', key ? message(key) : '')
    if (key) app.say(message(key), 4200)
  }
  function applyMarker(value) {
    const digits = value
      .slice(1)
      .match(/../g)
      .map(s => parseInt(s, 16))
    return !!e.color(...digits)
  }
  function begin() {
    e.begin(mode, personal)
    applyMarker(demo() ? defaultMarker : $('color').value)
    outcome = null
    tracked = false
    stale = true
    $('progress').style.width = '0%'
    $('countdown').hidden = true
    alertUser(null)
    a.pixels.fill(0)
  }
  function updateBook(preferred = selected) {
    const choice = $('slot')
    choice.replaceChildren()
    const empty = book().includes(null)
    if (empty) choice.add(new Option('+ New word', '-1'))
    book().forEach((entry, i) => {
      if (entry)
        choice.add(
          new Option(entry[0] + ' · ' + entry[1] + ' (' + e.examples(i) + '/3)', String(i)),
        )
    })
    selected = book()[preferred] ? preferred : empty ? -1 : 0
    choice.value = String(selected)
    $('entry').hidden = selected >= 0
    $('erase').hidden = selected < 0
  }
  function newEntry() {
    if (selected >= 0) return { index: selected, label: book()[selected] }
    const label = [clean($('name').value), clean($('lang').value)]
    if (!label.every(Boolean)) {
      alertUser('name')
      return null
    }
    if (
      book().some(
        row =>
          row &&
          row[0].toLowerCase() === label[0].toLowerCase() &&
          row[1].toLowerCase() === label[1].toLowerCase(),
      )
    ) {
      alertUser('exists')
      return null
    }
    const index = book().indexOf(null)
    return index < 0 ? null : { index, label }
  }

  function controls() {
    const busy = !!job
    const test = demo()
    const file = media.kind === 'file'
    for (const id of [
      'pen',
      'lips',
      'demo',
      'file',
      'camera',
      'zoom',
      'center',
      'start',
      'length',
      'color',
      'pick',
      'ink',
      'slot',
      'erase',
      'name',
      'lang',
      'personal',
      'library',
      'examine',
      'frame',
      'export',
      'clip0',
      'clip1',
      'clip2',
      'clip3',
    ])
      $(id).disabled = busy
    press('pen', mode === 1)
    press('lips', mode === 0)
    press('demo', test)
    press('file', file)
    press('camera', media.kind === 'camera')
    for (let i = 0; i < 4; i++) press('clip' + i, i === clip)
    $('source-settings').hidden = test
    $('timing').hidden = !file
    $('marker').hidden = mode !== 1
    $('review').hidden = !test
    $('clips').hidden = !test
    $('export').hidden = !exportFormat()
    $('ink-label').hidden = !test || !mode
    $('ink-note').hidden = !test || !mode
    text('ink-note', $('ink').checked ? 'Ink visible' : 'No ink')
    $('device-off').hidden = test
    text('off-label', file ? 'Close video' : 'Stop camera')
    text('draw-label', mode ? 'Recovered path' : 'Lip region')
    text(
      'frame-tip',
      mode
        ? 'Zoom in and pick the marker colour. Drag the frame to move the crop.'
        : 'Drag the frame to centre the mouth and leave a small border of skin.',
    )
    text(
      'source',
      job?.kind === 'opening'
        ? 'Opening'
        : test
          ? 'Drawn example'
          : file
            ? 'Local video'
            : 'Camera active',
    )
    $('training').hidden = !personal
    $('ranking').hidden = !outcome?.scores || personal
    $('personal').disabled = busy
    text('personal', personal ? 'Back to examples' : 'Teach my own words')
    $('train').disabled = busy || samples() >= 3
    $('examine').hidden = !personal || trained() < 2
    $('examine').disabled = busy || samples() < 2
    $('run').disabled = !busy && personal && trained() < 2
    $('run-icon').innerHTML = icon(busy ? 'stop' : personal ? 'play' : 'replay')
    text('run-label', busy ? 'Cancel' : personal ? 'Recognize word' : 'Run again')
    text(
      'add-label',
      samples() >= 3 ? 'Three examples saved' : 'Capture example ' + (samples() + 1) + '/3',
    )
    text(
      'teach-hint',
      trained() >= 2
        ? 'Choose the expected word and press Test a take.'
        : 'Add at least two examples for each of two words.',
    )
    $('mark').style.pointerEvents = test ? 'none' : 'auto'
    $('mark').style.cursor = picking ? 'crosshair' : 'grab'
    press('pick', picking)
  }
  function decision() {
    let title = '',
      word = '',
      language = '',
      hint = ''
    const valid = outcome && outcome.code >= 0
    if (job) {
      title =
        job.kind === 'export'
          ? 'Exporting a drawing'
          : job.kind === 'opening'
            ? 'Opening input'
            : 'Reading motion'
      word = motion()
      hint =
        job.kind === 'capture' ? 'One movement from start to finish.' : 'Keep this tab visible.'
    } else if (!outcome) {
      title = 'My dictionary'
      word = motion()
      hint = demo()
        ? 'Label clips A and B with different words. Each take varies slightly.'
        : 'Capture one word at a time. Use a fresh take for testing.'
    } else if (valid) {
      title = outcome.saved ? 'Example saved' : 'Matched word'
      word = outcome.label[0]
      language = outcome.label[1]
      hint = outcome.saved
        ? 'Examples of this word in this tab · ' + outcome.saved
        : mode
          ? 'The marker’s motion matched a learned example.'
          : 'The lip shape and timing matched a learned example.'
    } else {
      title = 'Result'
      word = outcome.training ? 'Not saved' : 'No match'
      hint = message(outcome.code)
    }
    if (!job && outcome?.expected >= 0) {
      const expected = book()[outcome.expected]
      title =
        outcome.expected === outcome.code
          ? 'Correct'
          : outcome.code >= 0
            ? 'Different word'
            : outcome.scores
              ? 'No match'
              : 'Not counted'
      hint = 'Expected ' + expected.join(' · ') + '. ' + hint
    }
    if (personal && !job && outcome?.scores)
      hint += ' Distance ' + number(get('distance')) + ', limit ' + number(get('limit')) + '.'
    text('result-title', title)
    text('word', word)
    text('language', language)
    text('explain', hint)
    $('word').classList.toggle('long', word.length > 9)
    $('word').classList.toggle('refused', !!outcome && !valid && !job)
    $('language').hidden = !language
    text('feature-label', mode ? 'Marker position' : 'Lip shape')
    const list = $('ranks')
    list.replaceChildren()
    if (outcome?.scores) {
      for (const row of outcome.scores) {
        const div = document.createElement('div')
        div.className = 'v-rank' + (row.index === outcome.code ? ' match' : '')
        const name = document.createElement('bdi')
        name.textContent = row.label[0]
        const language = document.createElement('span')
        language.textContent = row.label[1]
        const score = document.createElement('b')
        score.textContent = number(row.score)
        div.append(name, language, score)
        list.append(div)
      }
      text('threshold', 'Limit ' + number(outcome.limit) + ' · smaller is closer')
    }
    text('count', get('frames') ? get('seen') + ' / ' + get('frames') + ' frames' : '')
  }
  function status() {
    if (job)
      text(
        'status',
        job.kind === 'export' ? 'Export' : job.kind === 'opening' ? 'Loading' : 'Tracking',
      )
    else if (demo()) text('status', 'Clip ' + ['A', 'B', 'C', '?'][clip])
    else text('status', tracked ? 'In view' : 'Adjust crop')
  }
  function refresh() {
    controls()
    decision()
    status()
    stale = true
  }
  function plot() {
    const n = get('seen')
    const width = chart.canvas.width,
      height = chart.canvas.height
    chart.clearRect(0, 0, width, height)
    chart.lineCap = chart.lineJoin = 'round'
    for (let i = 1; i < 4; i++) {
      chart.fillStyle = '#414c63'
      chart.fillRect(0, (height * i) / 4, width, 1)
    }
    const feature = mode ? 'X / Y' : 'Height / width'
    if ($('feature-info').textContent !== feature) {
      const [x, y] = feature.split(' / ')
      const first = document.createElement('span'),
        second = document.createElement('span')
      first.textContent = x
      second.textContent = y
      $('feature-info').replaceChildren(first, ' / ', second)
    }
    if (n < 2) return
    for (const [field, color, max] of [
      ['y', '#fbac82', mode ? 80 : 128],
      ['x', '#87ebd4', mode ? 128 : 80],
    ]) {
      const samples = a['raw.' + field]
      chart.beginPath()
      for (let j = 0; j < n; j++) {
        const x = 6 + (j / (n - 1)) * (width - 12)
        const y = height - 8 - (samples[j] / max) * (height - 16)
        chart.lineTo(x, y)
      }
      chart.strokeStyle = color
      chart.lineWidth = 4
      chart.stroke()
    }
    if (!job && demo() && get('frames') === frames) {
      chart.fillStyle = '#fbf4dfb0'
      chart.fillRect(6 + (review / (frames - 1)) * (width - 12), 0, 2, height)
    }
  }
  function drawOverlay() {
    overlay.clearRect(0, 0, 768, 480)
    if (!$('overlay').checked) return
    overlay.lineCap = overlay.lineJoin = 'round'
    const n = get('seen')
    if (mode) {
      if (n > 1) {
        overlay.beginPath()
        for (let i = 0; i < n; i++) overlay.lineTo(a['raw.x'][i] * 6, a['raw.y'][i] * 6)
        overlay.strokeStyle = '#06466de0'
        overlay.lineWidth = 7
        overlay.stroke()
        overlay.strokeStyle = '#39dcd6'
        overlay.lineWidth = 3.2
        overlay.stroke()
      }
      if (tracked) {
        overlay.beginPath()
        overlay.arc(get('mx') * 6, get('my') * 6, 24, 0, Math.PI * 2)
        overlay.lineWidth = 5
        overlay.strokeStyle = '#113652'
        overlay.stroke()
        overlay.lineWidth = 2
        overlay.strokeStyle = '#fffef1'
        overlay.stroke()
      }
    } else {
      const width = tracked ? get('mw') * 6 : 480,
        height = tracked ? get('mh') * 6 : 176
      const x = tracked ? get('mx') * 6 : 384,
        y = tracked ? get('my') * 6 : 240
      const w = width * 0.51,
        h = height * 0.55
      overlay.beginPath()
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) {
          overlay.moveTo(x + dx * (w - 31), y + dy * h)
          overlay.lineTo(x + dx * w, y + dy * h)
          overlay.lineTo(x + dx * w, y + dy * (h - 22))
        }
      overlay.strokeStyle = '#412c47cc'
      overlay.lineWidth = 6
      overlay.stroke()
      overlay.strokeStyle = tracked ? '#9dfbea' : '#fff'
      overlay.lineWidth = 2.8
      overlay.stroke()
    }
  }
  function draw() {
    if (!stale) return
    stale = false
    drawOverlay()
    plot()
  }
  function showFrame(i, inspect = true) {
    review = Math.max(0, Math.min(frames - 1, i))
    if (demo()) {
      paintFrame(film, mode, clip, variation, review / (frames - 1), $('ink').checked)
      if (inspect) {
        model.read(film.canvas)
        tracked = !!e.inspect()
        a.pixels.fill(0)
      }
    }
    $('frame').value = String(review)
    text('frame-count', review + 1 + ' / ' + frames)
    stale = true
    draw()
  }
  function respond(task, preparation) {
    job = null
    $('countdown').hidden = true
    $('progress').style.width = '100%'
    let code = preparation
    if (!code && task.expected >= 0 && e.trainingTake()) code = -11
    if (!code && task.training) {
      const { index, label } = task.training
      const saved = e.learn(index)
      if (saved > 0) {
        book()[index] = label
        $('name').value = $('lang').value = ''
        updateBook(index)
        outcome = { code: index, label, saved }
      } else code = saved
    } else if (!code) {
      code = e.recognize()
      const scores =
        get('closest') >= 0
          ? labels()
              .map((label, index) => ({ index, label, score: a.scores[index] }))
              .filter(row => row.label && row.score >= 0)
              .sort((a, b) => a.score - b.score)
          : null
      outcome = { code, label: labels()[code], scores, limit: get('limit') }
      if (personal && code >= 0 && !(task.expected >= 0)) updateBook(code)
    }
    if (code < 0 && (!outcome || task.training)) outcome = { code, training: !!task.training }
    if (task.expected >= 0) outcome.expected = task.expected
    a.pixels.fill(0)
    if (demo()) showFrame(mode ? 36 : 20)
    else media.pause()
    refresh()
    draw()
  }
  function preview() {
    if (!demo() || personal || job) return
    model.teach(mode)
    begin()
    const result = model.clip(mode, clip, variation, frames, $('ink').checked)
    respond({}, result)
    previewed = true
  }
  function cancel() {
    const previous = job
    job = null
    previous?.controller?.abort()
    media.pause()
    if (previous?.kind === 'opening') media.close()
    begin()
    $('countdown').hidden = true
    if (demo()) showFrame(0)
    refresh()
  }
  async function record(training = false, expected = -1) {
    if (job) {
      cancel()
      return
    }
    const target = training ? newEntry() : null
    if (training && !target) return
    if (personal && !training && trained() < 2) {
      alertUser(-8)
      return
    }
    begin()
    const file = media.kind === 'file'
    const camera = media.kind === 'camera'
    const start = file ? Number($('start').value) : 0
    const duration = file ? Math.min(Number($('length').value), media.duration - start) : seconds
    const task = (job = {
      kind: 'capture',
      training: target,
      expected,
      duration,
      start,
      time: 0,
      stamp: -1,
      index: 0,
      waiting: file,
      lead: camera ? 1.5 : 0,
    })
    picking = false
    if (demo()) variation = variation >= 32 ? 2 : variation + 1
    refresh()
    if (file)
      try {
        await media.seek(start)
        if (job !== task) return
        await media.play()
        task.waiting = false
      } catch {
        if (job === task) {
          cancel()
          alertUser('video')
        }
      }
  }

  function track(source, stamp) {
    model.read(source)
    tracked = !!e.sample(stamp)
    a.pixels.fill(0)
    stale = true
    text('count', get('seen') + ' / ' + get('frames') + ' frames')
  }
  function update(dt) {
    const task = job
    if (task && task.kind !== 'capture') return
    if (task?.waiting) return
    if (demo()) {
      if (!task) return
      task.time += dt
      const ratio = Math.min(1, task.time / task.duration)
      const next = Math.floor(ratio * (frames - 1))
      while (task.index <= next) {
        const at = task.index / (frames - 1)
        model.draw(mode, clip, variation, at, $('ink').checked)
        tracked = !!e.sample(at * task.duration)
        task.index++
      }
      showFrame(next, false)
      text('count', get('seen') + ' / ' + get('frames') + ' frames')
      $('progress').style.width = 100 * ratio + '%'
      if (ratio >= 1) respond(task, e.prepare())
      return
    }
    const now = performance.now()
    const file = media.kind === 'file'
    if (!task) {
      if (now - liveAt < 65 || Math.abs(liveStamp - media.time) < 0.001) return
      if (!media.draw(film)) return
      liveAt = now
      liveStamp = media.time
      model.read(film.canvas)
      const found = !!e.inspect()
      a.pixels.fill(0)
      if (found !== tracked) {
        tracked = found
        status()
      }
      stale = true
      return
    }
    if (!capturedAt) capturedAt = now
    task.time = file ? Math.max(0, media.time - task.start) : Math.max(0, (now - capturedAt) / 1000)
    if (task.time < task.lead) {
      $('countdown').hidden = false
      text('countdown', Math.ceil(task.lead - task.time))
      media.draw(film)
      return
    }
    $('countdown').hidden = true
    const elapsed = task.time - task.lead
    const done = elapsed >= task.duration || (file && media.ended)
    // Keep dense samples on short videos, reserving room for both endpoints.
    const spacing = file ? Math.max(1 / 60, task.duration / 178) : 1 / 32
    if (
      (task.stamp < 0 || elapsed - task.stamp >= spacing || (done && elapsed > task.stamp)) &&
      media.draw(film)
    ) {
      track(film.canvas, elapsed)
      task.stamp = elapsed
    }
    $('progress').style.width = Math.min(100, (elapsed * 100) / task.duration) + '%'
    if (done || get('frames') >= 180) {
      capturedAt = 0
      respond(task, e.prepare())
    } else if (file && now - capturedAt > 10000) {
      cancel()
      alertUser('video')
    }
  }

  function frameControls() {
    $('zoom').value = String(media.zoom)
    text('magnification', media.zoom.toFixed(2) + '×')
    if (media.kind === 'file') {
      $('start').max = String(Math.max(0, media.duration - 0.5))
      $('start').value = '0'
      text('time', '0.00 s')
    }
    liveAt = liveStamp = -1
  }
  function choose(nextMode, nextPersonal, resetClip = false) {
    if (job) cancel()
    if (!nextPersonal) {
      media.close()
      model.clear()
    }
    mode = nextMode
    personal = nextPersonal
    if (resetClip) {
      variation = 2
      clip = 0
    }
    picking = false
    capturedAt = 0
    liveAt = liveStamp = -1
    $('name').value = $('lang').value = ''
    begin()
    updateBook(-1)
    if (!personal) preview()
    else if (demo()) showFrame(0)
    refresh()
    draw()
  }
  async function open(file) {
    if (job) return
    const task = (job = { kind: 'opening' })
    const operation = media.open(mode, file)
    personal = true
    begin()
    updateBook(selected)
    film.clearRect(0, 0, 768, 480)
    refresh()
    try {
      const ok = await operation
      if (job !== task || !ok) return
      job = null
      frameControls()
      refresh()
      update(0)
      draw()
    } catch (error) {
      if (job !== task) return
      job = null
      media.close()
      choose(mode, true)
      alertUser(
        file
          ? error.message === 'file' || error.message === 'duration'
            ? error.message
            : 'video'
          : 'camera',
      )
    }
  }
  function closeInput() {
    if (job) cancel()
    media.close()
    model.clear()
    film.clearRect(0, 0, 768, 480)
    a.pixels.fill(0)
    choose(mode, true)
  }
  function redrawCrop() {
    if (job || demo()) return
    begin()
    liveAt = liveStamp = -1
    update(0)
    refresh()
    draw()
  }
  function position(event) {
    const box = $('mark').getBoundingClientRect()
    return [(event.clientX - box.x) / box.width, (event.clientY - box.y) / box.height]
  }
  $('mark').onpointerdown = event => {
    if (job || demo()) return
    const [x, y] = position(event)
    if (picking) {
      const pixel = film.getImageData(Math.floor(768 * x) - 1, Math.floor(480 * y) - 1, 3, 3).data
      const rgb = [0, 1, 2].map(channel => {
        let sum = 0
        for (let i = channel; i < pixel.length; i += 4) sum += pixel[i]
        return Math.round(sum / 9)
      })
      const color = '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('')
      if (!applyMarker(color)) {
        alertUser('color')
        return
      }
      $('color').value = color
      picking = false
      redrawCrop()
      return
    }
    $('mark').setPointerCapture(event.pointerId)
    drag = { x, y, id: event.pointerId }
  }
  $('mark').onpointermove = event => {
    if (!drag || drag.id !== event.pointerId || job) return
    const [x, y] = position(event)
    media.pan(x - drag.x, y - drag.y)
    drag.x = x
    drag.y = y
    redrawCrop()
  }
  $('mark').onpointerup = $('mark').onpointercancel = () => {
    drag = null
  }
  $('pick').onclick = () => {
    picking = !picking
    controls()
  }
  $('color').onchange = () => {
    if (!applyMarker($('color').value)) {
      $('color').value = defaultMarker
      applyMarker(defaultMarker)
      alertUser('color')
    } else redrawCrop()
  }
  $('zoom').oninput = () => {
    media.zoom = Number($('zoom').value)
    text('magnification', media.zoom.toFixed(2) + '×')
    redrawCrop()
  }
  $('center').onclick = () => {
    media.center()
    redrawCrop()
  }
  $('start').oninput = async () => {
    if (job) return
    const at = Number($('start').value)
    text('time', at.toFixed(2) + ' s')
    try {
      await media.seek(at)
      if (!job && media.kind === 'file') redrawCrop()
    } catch {
      if (media.kind === 'file' && !job) alertUser('video')
    }
  }
  $('length').onchange = redrawCrop
  $('pen').onclick = () => {
    if (mode !== 1) choose(1, personal, true)
  }
  $('lips').onclick = () => {
    if (mode !== 0) choose(0, personal, true)
  }
  $('demo').onclick = () => choose(mode, false, true)
  $('file').onclick = () => $('upload').click()
  $('upload').onchange = event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) open(file)
  }
  $('camera').onclick = () => {
    if (media.kind !== 'camera') open()
  }
  $('device-off').onclick = closeInput
  $('ink').onchange = () => {
    if (!personal) preview()
    else {
      begin()
      showFrame(review)
      refresh()
    }
  }
  $('overlay').onchange = () => {
    stale = true
    draw()
  }
  $('frame').oninput = () => showFrame(Number($('frame').value))
  for (let i = 0; i < 4; i++)
    $('clip' + i).onclick = () => {
      clip = i
      if (!personal) {
        record()
        return
      }
      begin()
      showFrame(0)
      refresh()
    }
  $('run').onclick = () => {
    capturedAt = 0
    record()
  }
  $('train').onclick = () => {
    capturedAt = 0
    record(true)
  }
  $('examine').onclick = () => {
    if (!personal || selected < 0 || samples() < 2 || trained() < 2) return
    capturedAt = 0
    record(false, selected)
  }
  const hideLibrary = dictionaryDialog(app, {
    books,
    beforeOpen() {
      if (job) return null
      if (media.kind === 'camera') closeInput()
      return mode
    },
    loaded(next) {
      choose(next, true, true)
      updateBook(book().findIndex(Boolean))
      refresh()
      app.say('Dictionary opened in this tab.', 2400)
    },
  })
  $('personal').onclick = () => choose(mode, !personal)
  $('slot').onchange = () => {
    updateBook(Number($('slot').value))
    controls()
  }
  $('erase').onclick = () => {
    if (selected < 0 || !window.confirm('Delete all examples of this word?')) return
    e.erase(selected)
    book()[selected] = null
    begin()
    updateBook(-1)
    refresh()
    draw()
  }
  $('help').onclick = () => {
    if (job) cancel()
    $('guide').showModal()
  }
  $('close-guide').onclick = () => $('guide').close()
  $('export').onclick = async () => {
    if (job || !demo()) return
    const task = (job = { kind: 'export', controller: new AbortController() })
    refresh()
    try {
      const blob = await exportClip(
        mode,
        clip,
        variation,
        $('ink').checked,
        task.controller.signal,
        t => {
          $('progress').style.width = 100 * t + '%'
        },
      )
      if (job !== task) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'silent-motion.' + (blob.type === 'video/mp4' ? 'mp4' : 'webm')
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 3000)
    } catch {
      if (job === task) alertUser('export')
    } finally {
      if (job === task) {
        job = null
        refresh()
      }
    }
  }
  function purge() {
    hideLibrary()
    media.close()
    model.clear()
    job?.controller?.abort()
    job = null
    for (const values of Object.values(a)) values.fill(0)
    for (const labels of books) labels.fill(null)
    film.clearRect(0, 0, 768, 480)
    overlay.clearRect(0, 0, 768, 480)
    chart.clearRect(0, 0, 720, 136)
  }
  function reset() {
    if (
      books.some(items => items.some(Boolean)) &&
      !window.confirm('Clear my personal dictionary and return to examples?')
    )
      return
    purge()
    $('color').value = defaultMarker
    $('ink').checked = false
    $('overlay').checked = true
    choose(1, false, true)
  }
  function pause(paused) {
    if (!paused) return
    if (media.kind === 'camera') closeInput()
    else if (job) cancel()
    else media.pause()
  }
  window.addEventListener('pagehide', purge)
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload()
  })
  choose(1, false, true)
  return {
    update,
    draw,
    reset,
    pause,
    preview() {
      if (!previewed) preview()
      draw()
    },
  }
}
