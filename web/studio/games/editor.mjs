import { liveFault } from '../live-message.mjs'
import { gameTestSource } from '@veyra-lang/engine/play'
import { createPainter } from '@veyra-lang/engine/paint'
import { mountTrace, traceHTML } from '@veyra-lang/veyra/trace'
import { termHelp } from '../../site/term-help.mjs'
import { icon } from '../icons.mjs'
import { receiveTake, fillTimeline } from '../courses.mjs'
import { library, projectLink } from '../library.mjs'
import { Playback, playbackBar } from '../playback.mjs'
import { departure } from '../departure.mjs'
import { inspectTake } from '../compare.mjs'
import { bindControls, startClock, updateMeters } from './device.mjs'
import { Board, templates } from './project.mjs'
import { download } from './ship.mjs'
import { menus } from './menu.mjs'
import { gestures } from './gestures.mjs'
import { scripts, gameWorker } from './code.mjs'
import { openTiming } from '../playtest/ui.mjs'
import { boardRenderer } from '../playtest/board.mjs'
import { $, put, panels, selected } from './widgets.mjs'

const small = matchMedia(
  '(max-width:860px), (max-width:1050px) and (max-height:500px) and (orientation:landscape)',
)
const root = $('workspace')
const canvas = $('canvas')
const json = JSON.stringify
const hash = location.hash.slice(1).split('/')
let ru = hash.includes('ru') || (!hash.includes('en') && navigator.language.startsWith('ru'))
try {
  if (!hash.includes('ru') && !hash.includes('en')) {
    const lang = localStorage.getItem('veyra-studio-lang')
    if (lang) ru = lang === 'ru'
  }
} catch {}
const tr = word => String(word).split('|')[+ru] ?? String(word).split('|')[0]
const lang = () => (ru ? 'ru' : 'en')
let timeout
function notify(message, error = false) {
  clearTimeout(timeout)
  const target = $('message')
  target.classList.toggle('error', error)
  target.textContent = ru && message?.ru ? message.ru : String(message)
  target.hidden = false
  timeout = setTimeout(() => (target.hidden = true), error ? 7900 : 3600)
}
function updateLabels() {
  document.documentElement.lang = lang()
  for (const item of document.querySelectorAll('[data-t]')) item.textContent = tr(item.dataset.t)
  for (const item of document.querySelectorAll('[data-label]')) {
    const title = tr(item.dataset.label)
    item.setAttribute('aria-label', title)
    item.title = title
    if (item.tagName === 'INPUT' && item.type === 'search') item.placeholder = title
  }
  for (const item of document.querySelectorAll('[data-icon]')) {
    item.querySelector('svg')?.remove()
    item.prepend(icon(item.dataset.icon))
  }
  put('language', ru ? 'EN' : 'RU')
  $('language').title = ru ? 'English' : 'Русский'
}
const size = n =>
  n < 1024
    ? n + ' B'
    : n < 1048576
      ? (n / 1024).toFixed(1) + ' KiB'
      : (n / 1048576).toFixed(2) + ' MiB'

async function start() {
  let storage = 'template'
  function saveStatus() {
    root.dataset.storage = storage
    put(
      'local',
      tr(
        {
          template: 'Template|Шаблон',
          saved: 'Saved locally|Сохранено',
          saving: 'Saving…|Сохраняю…',
          failed: 'Tab only|В этой вкладке',
        }[storage],
      ),
    )
  }
  const shelf = await library('game', ({ state, id, branched }) => {
    storage = state
    saveStatus()
    if (state === 'saved') projectLink(id, ru)
    if (branched)
      notify(
        tr(
          'A second tab edited this game. Saved a separate copy.|Есть правки в другой вкладке. Сохранена отдельная копия.',
        ),
      )
    if (state === 'failed')
      notify(
        tr(
          'Storage unavailable. Save the game and any draft before closing.|Не удалось сохранить. Скачай проект и черновик перед закрытием.',
        ),
        true,
      )
  })
  let entry = Object.hasOwn(templates, hash[0]) ? hash[0] : null
  let initial, doc
  if (!entry)
    try {
      initial = await shelf.open(hash[0] === 'draft' && hash[1]?.length === 32 ? hash[1] : null)
      if (initial) {
        doc = new Board(initial.data)
        shelf.activate(initial.info)
        storage = 'saved'
        projectLink(shelf.id, ru)
      }
    } catch (error) {
      initial = null
      notify(error, true)
    }
  if (!doc) {
    entry ??= 'tidepost'
    doc = new Board(templates[entry].create())
  }
  const painter = createPainter(canvas, doc.project, {
    language: lang(),
    letterbox: '#14191d',
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  })
  let list = 'objects',
    current = doc.project.objects[0]?.id ?? null
  let pane = 'tune',
    mode = 'edit',
    input,
    dirty = true
  const playback = new Playback()
  const playbackStatus = playbackBar({
    playback,
    tr,
    panel: $('timeline'),
    step: $('step'),
    changed: refresh,
  })
  let pin = null,
    base = entry ? doc.project : null,
    events = [],
    lastMarker = '',
    traceDispose
  const playing = () => mode !== 'edit'
  const api = {
    doc,
    painter,
    shelf,
    tr,
    notify,
    edit,
    select,
    show,
    open,
    pause,
    apply,
    example,
    openReplay(project, commands, state) {
      return protect(() => {
        if (project) replaceProject(project)
        replay(commands, state)
        return true
      })
    },
    saveDraft,
    addAction: () => menu.addAction(),
    dirty() {
      dirty = true
    },
    get playing() {
      return playing()
    },
    get lang() {
      return lang()
    },
    get pane() {
      return pane
    },
    get list() {
      return list
    },
    get current() {
      return current
    },
    get draft() {
      return code.changed ? code.draft : null
    },
  }
  const protect = departure({
    root,
    shelf,
    tr,
    pause,
    project: () => doc.project,
    draft: () => api.draft,
    download,
  })
  const side = panels(api)
  const menu = menus(api)
  const camera = gestures(api)
  const code = scripts(api)
  const clock = startClock({
    step,
    render,
    frequency: () => doc.project.hz,
    active: () => mode === 'run' && !document.hidden,
    error: onError,
  })
  function saveDraft() {
    shelf.save(doc.project, api.draft)
  }
  function show(next, toggle = false) {
    if (next === 'scene' && !small.matches) next = 'inspect'
    if (toggle && small.matches && playing() && pane === 'script' && next === 'script')
      next = 'tune'
    if (next === 'script' && mode === 'run') pause()
    const changed = pane !== next
    pane = next
    root.dataset.pane = pane
    for (const button of document.querySelectorAll('button[data-pane]'))
      selected(button, button.dataset.pane === pane)
    $('script').hidden = pane !== 'script'
    $('properties').hidden = pane === 'script'
    if (pane === 'script') code.render()
    side.paint(changed)
    dirty = true
  }
  function select(kind, id, focus = false) {
    list = kind
    current = id
    if (focus) {
      $('filter').value = ''
      show('inspect')
      const b = $('tree').querySelector('[aria-pressed=true]')
      if (b && !small.matches) b.scrollIntoView({ block: 'nearest' })
    } else {
      side.paint()
      dirty = true
    }
  }
  function edit(change) {
    if (playing()) {
      notify(tr('Stop play before editing the scene.|Сначала останови игру.'))
      return false
    }
    const draft = api.draft
    try {
      if (!doc.edit(change)) return false
      sync({ draft })
      saveDraft()
      return true
    } catch (error) {
      notify(error, true)
      side.paint()
      return false
    }
  }
  function apply(source) {
    pause()
    if (playing() && doc.engine.tick > 0) {
      doc.live(source)
      mode = 'paused'
    } else {
      doc.edit(p => {
        p.source = source
      })
      mode = 'edit'
    }
    sync({})
    saveDraft()
  }
  function historyStep(reverse) {
    if (playing()) return
    const draft = api.draft
    if (reverse ? doc.undo() : doc.redo()) {
      if (!doc.project[list].some(o => o.id === current)) current = doc.project[list][0]?.id ?? null
      sync({ draft })
      saveDraft()
    }
  }
  function open(project, options) {
    return protect(() => replaceProject(project, options))
  }
  function replaceProject(inputProject, { record, template, draft } = {}) {
    doc.open(inputProject)
    shelf.activate(record?.info)
    storage = record ? 'saved' : 'template'
    entry = template ?? null
    base = entry ? doc.project : null
    if (record) projectLink(record.info.id, ru)
    else if (entry)
      try {
        history.replaceState(null, '', '#' + entry + '/' + lang())
      } catch {}
    pane = 'tune'
    mode = 'edit'
    list = 'objects'
    current = doc.project.objects[0]?.id ?? null
    $('filter').value = ''
    sync({ home: true, draft: record?.draft ?? draft })
    if (!entry && !record) saveDraft()
    if (code.changed) show('script')
    return true
  }
  function example(id) {
    if (!Object.hasOwn(templates, id)) throw Error('Unknown template.')
    return open(templates[id].create(), { template: id })
  }
  function controls() {
    input?.dispose()
    input = bindControls({
      canvas,
      controls: $('pad'),
      project: doc.project,
      painter,
      tr,
      enabled: () => mode === 'run' && !document.querySelector('dialog[open]'),
      changed: () => {
        if (playback.following) {
          playback.select(false)
          feedback()
          notify(tr('You have control.|Теперь управляешь ты.'))
        }
      },
    })
  }
  function sync({ home = false, draft }) {
    playback.clear()
    events = []
    lastMarker = ''
    input?.clear()
    camera.cancel()
    if (home) camera.fit()
    painter.setProject(doc.project)
    code.rebuild(draft)
    controls()
    refresh()
    show(pane)
    clock.reset()
    dirty = true
  }
  function playbackAvailable() {
    return !!(entry && templates[entry].run)
  }
  function feedback() {
    const playingNow = playing()
    $('demo').hidden = !playingNow && !playbackAvailable()
    put(
      'demo',
      playingNow
        ? tr('Restart|Заново')
        : doc.sequence
          ? tr('Try earlier input|Старые команды')
          : tr('Show a run|Прохождение'),
    )
    put(
      'hint',
      playback.following
        ? tr('Recorded input. Move to take control.|Запись игры. Начни играть для перехвата.')
        : playingNow
          ? tr(doc.project.instructions)
          : tr(
              'Drag a piece to move it. Choose Game to change the rules.|Перетаскивай детали на сцене. Правила на вкладке «Игра».',
            ),
    )
    for (const id of ['pin', 'pinCode']) put(id, tr(pin ? 'Unpin|Открепить' : 'Pin run|Запомнить'))
  }
  function refresh() {
    root.dataset.mode = mode
    const active = playing(),
      running = mode === 'run',
      over = mode === 'done'
    $('play').replaceChildren(
      icon(running ? 'pause' : 'play'),
      document.createTextNode(
        tr(running ? 'Pause|Пауза' : mode === 'paused' ? 'Resume|Дальше' : 'Play|Играть'),
      ),
    )
    $('stop').disabled = !active
    $('step').disabled = running || over
    $('undo').disabled = $('backEdit').disabled = active || !doc.past.length
    $('redo').disabled = $('forwardEdit').disabled = active || !doc.future.length
    for (const control of document.querySelectorAll(
      '#toolset button,#toolset input,#toolset select,#add,#import',
    ))
      control.disabled = active
    $('result').hidden = !over
    $('record').disabled = !doc.engine.loop.replayable
    $('pad').hidden = !running
    if (over) {
      put('outcome', tr(doc.engine.result === 'won' ? 'You won|Победа' : 'Try again|Ещё попытка'))
      put(
        'finalValues',
        doc.engine.values.map(v => tr(v.label) + ' ' + v.value.toFixed(v.digits)).join(' · '),
      )
    }
    if (!running) input.clear()
    const name = tr(doc.project.name)
    put('projectName', name)
    document.title = name + ' · Veyra Studio'
    canvas.setAttribute('aria-label', name)
    put(
      'summary',
      doc.project.width +
        ' × ' +
        doc.project.height +
        '   ·   ' +
        doc.project.hz +
        ' Hz   ·   ' +
        doc.project.objects.length +
        tr(' objects| объектов'),
    )
    put('spaceUsed', 'Wasm ' + size(doc.engine.vm.exports.memory.buffer.byteLength))
    feedback()
    camera.cursor()
    saveStatus()
    side.paint()
    dirty = true
  }
  function newRun() {
    camera.cancel()
    doc.engine.reset()
    events = []
    lastMarker = ''
    playback.clear()
    clock.reset()
  }
  function begin(restart = false) {
    $('message').hidden = true
    if (mode === 'edit' || mode === 'done' || restart) newRun()
    if (small.matches || pane === 'script') show('tune')
    mode = 'run'
    refresh()
    canvas.focus({ preventScroll: true })
    if (code.changed)
      notify(
        tr(
          'Playing the applied code. Your draft is still in Code.|Игра запущена с последним применённым кодом. Черновик остался на вкладке «Код».',
        ),
      )
  }
  function replay(commands, state) {
    begin(true)
    playback.load(commands, state)
    feedback()
  }
  function pause() {
    if (mode === 'run') {
      mode = 'paused'
      refresh()
    }
  }
  function stop() {
    if (!playing()) return
    newRun()
    mode = 'edit'
    refresh()
  }
  function jump(tick) {
    if (!playing()) return
    try {
      playback.seek(doc.engine, tick)
    } catch (error) {
      return onError(error)
    }
    mode = doc.engine.result === 'running' ? 'paused' : 'done'
    $('message').hidden = true
    refresh()
  }
  function step() {
    const g = doc.engine
    if (!playback.following && g.tick < g.loop.latest) events = events.filter(e => e.tick <= g.tick)
    playback.advance(g, playback.following ? 0 : input.read(true))
    const finished = g.result !== 'running'
    if (playback.complete(g, finished, tr, notify) && !finished) {
      if (mode === 'run') pause()
      else refresh()
    }
    if (finished) {
      mode = 'done'
      refresh()
    }
    dirty = true
  }
  function onError(error) {
    mode = 'paused'
    playback.clear()
    if (error.reverted) {
      const draft = code.draft
      doc.reverted()
      sync({ draft })
      saveDraft()
    } else refresh()
    notify(liveFault(error, doc.engine.loop, tr, code.changed), true)
    // Render the restored frame once. Do not retry an unrelated render failure.
    dirty = !!error.reverted
  }
  function bookmark(frame, g) {
    const from = g.loop.earliest,
      to = g.loop.latest
    const live = frame.events
    for (const event of live) {
      const last = events.at(-1)
      if (last && event.tick <= last.tick) continue
      if (last && last.id === event.id && event.tick - last.tick < doc.project.hz / 2) continue
      events.push({ tick: event.tick, id: event.id, label: event.label })
    }
    events = events.filter(e => e.tick >= from)
    if (events.length > 128) events.splice(0, events.length - 128)
    const here = events.findLast(e => e.tick <= frame.tick)
    put(
      'event',
      here
        ? tr(here.label) + ' · ' + (here.tick / doc.project.hz).toFixed(2) + ' s'
        : !playing()
          ? tr('Play to record your input.|Запусти игру, чтобы записать действия.')
          : tr('Recording|Идёт запись'),
    )
    const key = [from, to, events.length, events.at(-1)?.tick, lang()].join('/')
    if (lastMarker === key) return
    lastMarker = key
    const markers = $('markers')
    const newMarks = []
    let previous = -1
    for (let i = events.length - 1; i >= 0 && newMarks.length < 28; i--) {
      const e = events[i],
        pct = ((e.tick - from) * 100) / Math.max(1, to - from)
      if (previous >= 0 && previous - pct < 4.2) continue
      previous = pct
      const item = document.createElement('button')
      item.style.left = pct + '%'
      item.title = tr(e.label) + ' · ' + e.tick
      item.setAttribute('aria-label', item.title)
      item.onclick = () => jump(e.tick)
      newMarks.push(item)
    }
    markers.replaceChildren(...newMarks.reverse())
  }
  function render() {
    if (!dirty || document.hidden) return
    const g = doc.engine
    const frame = g.frame()
    camera.draw(frame)
    updateMeters($('meters'), frame.values, tr)
    playbackStatus(mode === 'paused', g.tick)
    const range = $('seek')
    const from = g.loop.earliest,
      to = g.loop.latest
    range.min = String(from)
    range.max = String(to)
    range.value = String(g.tick)
    range.disabled = to === from
    range.style.setProperty('--play', ((g.tick - from) * 100) / Math.max(1, to - from) + '%')
    $('back').disabled = g.tick <= from
    put('clock', (g.tick / doc.project.hz).toFixed(2) + tr(' s| с'))
    put('tick', tr('Tick |Шаг ') + g.tick)
    put('memory', tr('Replay |Запись ') + size(g.loop.historyBytes))
    bookmark(frame, g)
    dirty = false
  }
  function take() {
    if (doc.engine.tick > 0 && doc.engine.loop.replayable)
      return { commands: doc.engine.loop.commands(), before: doc.project }
    if (playbackAvailable()) return { commands: templates[entry].run(), before: base }
    throw Error(
      tr(
        'Play from the start, then pause or finish to keep the input.|Начни игру и поставь на паузу или пройди её.',
      ),
    )
  }
  function holdRun() {
    pause()
    pin = pin ? null : take()
    feedback()
    notify(
      pin
        ? tr('Pinned |Сохранено шагов: ') + pin.commands.length
        : tr('Run unpinned.|Запись откреплена.'),
    )
  }
  function compare() {
    pause()
    const { before, commands } = pin ?? take()
    const after = { ...doc.project, source: code.draft }
    inspectTake({
      tr,
      workerSource: gameWorker,
      commands,
      before,
      after,
      save: download,
      hz: before.hz,
      label: tr(before.name),
      makeTest: (inputs, state) => gameTestSource(after, inputs, state),
    })
  }
  function timing() {
    pause()
    const own = doc.engine.tick > 0
    if (!pin && own && !doc.engine.loop.replayable)
      throw Error(
        tr(
          'Record from the start after changing the rules.|После изменения правил начни запись с начала.',
        ),
      )
    const { before, commands } = pin ?? take()
    const source = tr(
      pin
        ? 'Pinned run|Закреплённая запись'
        : own
          ? 'Current run|Своя попытка'
          : 'Example run|Пример',
    )
    openTiming({
      project: before,
      commands,
      source,
      tr,
      workerSource: gameWorker,
      save: download,
      renderer: boardRenderer(before, lang()),
    })
  }
  function trace() {
    const next = playback.inspect(doc.engine.loop, input.read(), tr)
    pause()
    const report = doc.engine.loop.inspect(next, { frames: 144, focus: 'playObject.x' })
    traceDispose?.()
    traceDispose = mountTrace($('traceView'), report, {
      save: traceHTML,
      close: () => $('replay').close(),
    })
    $('replay').showModal()
  }
  $('replay').onclose = () => {
    traceDispose?.()
    traceDispose = null
  }
  function command(id, handler) {
    $(id).onclick = () => {
      try {
        handler()
      } catch (error) {
        notify(error, true)
      }
    }
  }
  for (const [id, handler] of Object.entries({
    projects: menu.projects,
    publish: menu.share,
    record: menu.record,
    save: () => (api.draft !== null ? menu.share() : menu.save()),
    ask: menu.ask,
    shortcuts: menu.shortcuts,
    add: menu.add,
    import: menu.openImage,
    language() {
      ru = !ru
      try {
        localStorage.setItem('veyra-studio-lang', lang())
      } catch {}
      if (shelf.id) projectLink(shelf.id, ru)
      else if (entry)
        try {
          history.replaceState(null, '', '#' + entry + '/' + lang())
        } catch {}
      updateLabels()
      controls()
      refresh()
      code.render()
    },
    objectTab: () => select('objects', doc.project.objects[0]?.id ?? null),
    layerTab: () => select('graphics', doc.project.graphics[0]?.id ?? null),
    undo: () => historyStep(true),
    backEdit: () => historyStep(true),
    redo: () => historyStep(false),
    forwardEdit: () => historyStep(false),
    play: () => (mode === 'run' ? pause() : begin()),
    stop,
    restart: () => begin(true),
    step() {
      if (!playing()) begin()
      pause()
      step()
    },
    demo: () => (playing() ? begin(true) : replay(templates[entry].run())),
    back: () => jump(Math.max(doc.engine.loop.earliest, doc.engine.tick - doc.project.hz)),
    pin: holdRun,
    pinCode: holdRun,
    compare,
    compareCode: compare,
    timing,
    timingRun: timing,
    trace,
  }))
    command(id, handler)
  $('seek').oninput = e => jump(Number(e.target.value))
  $('filter').oninput = side.scene
  for (const b of document.querySelectorAll('button[data-pane]'))
    b.onclick = () => show(b.dataset.pane, true)
  document.addEventListener('keydown', e => {
    if (
      e.defaultPrevented ||
      document.querySelector('dialog[open]') ||
      e.target.closest?.('input,textarea,select,[contenteditable=true]')
    )
      return
    if (e.metaKey || e.ctrlKey) {
      if (e.code === 'KeyS') {
        e.preventDefault()
        if (api.draft !== null) menu.share()
        else menu.save()
      }
      if (e.code === 'KeyD' && !playing()) {
        e.preventDefault()
        side.duplicate()
      }
      if (e.code === 'KeyZ' && !playing()) {
        e.preventDefault()
        historyStep(!e.shiftKey)
      }
      return
    }
    if (e.repeat || e.altKey) return
    if (e.code === 'Escape') {
      if (playing()) stop()
      else camera.cancel()
    }
    if (e.code === 'KeyP' && !doc.project.actions.some(a => a.keys.includes(e.code)))
      $('play').click()
    if (e.code === 'KeyR' && playing() && !doc.project.actions.some(a => a.keys.includes(e.code)))
      begin(true)
    if (!playing() && pane === 'inspect' && (e.code === 'Backspace' || e.code === 'Delete'))
      side.erase()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  new ResizeObserver(() => {
    dirty = true
  }).observe($('stage'))
  small.addEventListener('change', () => show(pane))
  updateLabels()
  termHelp()
  sync({ home: true, draft: initial?.draft })
  if (code.changed) show('script')
  render()
  if (entry && hash[2] === 'run') {
    try {
      const received = receiveTake(entry, hash)
      if (received) {
        root.inert = true
        await fillTimeline(doc.engine, received)
        mode = doc.engine.result === 'running' ? 'paused' : 'done'
        refresh()
        render()
        notify(tr('Your run is on the timeline.|Твоя попытка на шкале времени.'))
      }
    } catch (error) {
      doc.engine.reset()
      notify(error, true)
    } finally {
      root.inert = false
    }
  }
  root.dataset.ready = 'true'
}
start().catch(error => {
  notify(error, true)
  root.dataset.ready = 'error'
})
