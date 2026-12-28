import { liveFault, liveNotice } from './live-message.mjs'
import { referencePicker, codeDiagnostic } from './object-reference.mjs'
import { drawChart } from './tiles/editor.mjs'
import { takeControls, stageWorker } from './stage-compare.mjs'
import { Playback, playbackBar } from './playback.mjs'
import { ruleCheck } from './rule-check.mjs'
import { format } from '@veyra-lang/veyra'
import { mountTrace, traceHTML } from '@veyra-lang/veyra/trace'
import { sampleScene, templates } from '../../packages/engine/templates.mjs'
import { expandInputs } from '../../packages/engine/scene.mjs'
import { StageView } from '../../packages/engine/view.mjs'
import { termHelp } from '../site/term-help.mjs'
import { veyraCode } from '../lab/highlight.mjs'
import { bindInputs, gameClock } from './inputs.mjs'
import { Document } from './document.mjs'
import { icon } from './icons.mjs'
import { panels, effectNames } from './panels.mjs'
import { menus } from './menus.mjs'
import { animate } from './animation.mjs'
import { gestures } from './gestures.mjs'

import { courses, receiveTake, fillTimeline } from './courses.mjs'
import { library, projectLink } from './library.mjs'
import { departure } from './departure.mjs'
import { save } from './export.mjs'

async function openStudio() {
  const $ = id => document.getElementById(id)
  const text = (id, value) => {
    const head = $(id)
    if (head.textContent !== String(value)) head.textContent = value
  }
  const key = 'veyra-studio-scene-v1'
  const hash = location.hash.slice(1).split('/')
  const drawing = hash[0] === 'chart'
  if (drawing) hash[0] = 'empty'
  let ru = hash.includes('ru') || (!hash.includes('en') && navigator.language.startsWith('ru'))
  const tr = word => word.split('|')[+ru] ?? word.split('|')[0]
  let doc, loaded, legacy
  let explanation = ''
  const shelf = await library('stage', saveState)
  try {
    if (!hash.includes('ru') && !hash.includes('en')) {
      const lang = localStorage.getItem('veyra-studio-lang')
      if (lang) ru = lang === 'ru'
    }
    if (!Object.hasOwn(templates, hash[0])) {
      const requested = hash[0] === 'draft' && hash[1]?.length === 32 ? hash[1] : null
      loaded = await shelf.open(requested)
      if (loaded) {
        doc = new Document(loaded.data)
        shelf.activate(loaded.info)
      } else if (!requested) {
        legacy = localStorage.getItem(key)
        if (legacy) doc = new Document(legacy)
      }
    }
  } catch (err) {
    explanation = ru && err.ru ? err.ru : err.message
  }
  if (!doc) doc = new Document(sampleScene(Object.hasOwn(templates, hash[0]) ? hash[0] : 'orchard'))

  const stage = $('viewport')
  const view = new StageView($('canvas'), {
    label: tr('Interactive game scene|Игровая сцена'),
    onLost: () => {
      message(
        tr(
          'Graphics context lost. Continuing in Canvas.|Потерян контекст 3D. Включена отрисовка на Canvas.',
        ),
      )
      dirty = true
    },
  })
  let pane = 'properties',
    mode = 'edit',
    grid = false,
    follow = true,
    dirty = true,
    lastRender = -1,
    lastDetails = 0
  let savedStatus = loaded ? 'saved' : 'template',
    notify,
    inputs,
    unmountTrace
  const playback = new Playback()
  const playbackStatus = playbackBar({
    playback,
    tr,
    panel: $('track'),
    step: $('one'),
    changed: refreshMode,
  })
  let changing = false,
    objects,
    countBefore = -1,
    markerInfo = []
  const editor = $('editor')
  const references = referencePicker(editor, tr, message, 'item')
  const review = ruleCheck({
    tr,
    read: () => ({ project: doc.level, draft: editor.value, key: 'script' }),
    workerSource: stageWorker,
    pause,
    commit: apply,
    notify: message,
  })
  const media = matchMedia(
    '(max-width: 860px), (max-width: 1050px) and (max-height: 500px) and (orientation: landscape)',
  )
  const date = n => (n / 120).toFixed(2) + tr(' s| с')
  const size = n => (n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KiB')
  const errorText = e => (ru && e?.ru ? e.ru : (e?.message ?? String(e)))
  const api = {
    doc,
    view,
    tr,
    icon,
    message,
    errorText,
    select,
    pause,
    animate: () => animate(api),
    drawChart: () => drawChart(api),
    artwork: attach => menu.artwork(attach),
    editClip: () => menu.editClip(),
    saveShot: () => {
      const done = change(() =>
        doc.edit((_, level) => {
          level.shot = view.capture(level.shot?.mode ?? 'fixed')
        }),
      )
      if (done)
        message(tr('Saved this camera for play and export.|Ракурс сохранён для игры и экспорта.'))
      return done
    },
    showShot: () => {
      view.home()
      dirty = true
    },
    snapshot: () => {
      dirty = true
      return view.snapshot({
        editing: mode === 'edit',
        follow: mode !== 'edit' && follow,
        time: mode === 'edit' ? Math.max(0, lastRender) : doc.game.loop.tick / 120,
      })
    },
    changeArtwork: fn => change(fn, false, true),
    detachArtwork: () => change(() => doc.detachAsset()),
    placeArtwork: (file, attach, at, settings) => {
      const done = change(
        () => doc.placeAsset(file, at ?? placement(), attach, settings),
        false,
        true,
      )
      if (done) {
        $('filter').value = ''
        select(doc.id, true)
        if (!attach) view.recenter(doc.world())
        dirty = true
      }
      return done
    },
    get playing() {
      return mode !== 'edit'
    },
    dirty() {
      dirty = true
    },
    commit: fn => change(() => doc.edit(fn)),
    placement,
    commitProject: (next, id = doc.id) => change(() => doc.replace(next, id), false, true),
    duplicate: () => change(() => doc.duplicate()),
    remove: () => change(() => doc.remove()),
    focus: id => {
      view.recenter(doc.world(id))
      view.zoom = Math.max(view.zoom, 1.65)
      dirty = true
    },
    keepGroup: () => menu.keepGroup(),
    paste: pattern => change(() => doc.paste(pattern, placement())),
    reparent: id => change(() => doc.reparent(id)),
    setView: next => change(() => doc.setView(next)),
    shelf,
    open: (level, id, options = {}) => {
      if (id) return change(() => doc.replace(level, id))
      return protect(() => {
        const result = change(() => {
          doc.replace(level)
          doc.past.length = doc.future.length = 0
          shelf.activate(options.record?.info)
          savedStatus = options.record ? 'saved' : 'template'
          storedRevision = options.record || options.template ? doc.revision : -1
          if (options.template)
            try {
              history.replaceState(null, '', '#' + options.template + '/' + (ru ? 'ru' : 'en'))
            } catch {}
          return true
        }, true)
        if (result && options.record) {
          projectLink(shelf.id, ru)
          recoverSource(options.record)
        }
        if (result && typeof options.draft === 'string') {
          recoverSource(options)
          autosave(true)
        }
        return result
      })
    },
    openReplay: async (level, commands, state) => {
      if (!state || !Number.isInteger(state.tick) || state.tick !== commands.length)
        throw Error(tr('Invalid replay state.|Неверные данные повтора.'))
      if (level === undefined) {
        // A desktop recording carries only inputs and final observations.
        // Restart the active level, keeping its undo history and draft.
        return protect(() => {
          reset()
          playTape(commands, state)
          return true
        })
      }
      if (!(await api.open(level))) return false
      playTape(commands, state)
      return true
    },
    add: kind => {
      if (change(() => doc.add(kind, placement()))) {
        $('filter').value = ''
        select(doc.id, true)
      }
    },
    hasDraft: () => editor.value !== doc.level.script,
  }
  const protect = departure({
    root: $('app'),
    shelf,
    tr,
    pause,
    project: () => doc.project,
    draft: () => (api.hasDraft() ? editor.value : null),
    download: save,
  })
  const takes = takeControls(api, exampleRoute)
  const ui = panels(api)
  const menu = menus(api)
  const gesture = gestures(api)
  function message(value, error = false, lifetime = 3200) {
    clearTimeout(notify)
    $('message').hidden = false
    $('message').classList.toggle('error', error)
    text('message', value)
    notify = setTimeout(
      () => {
        $('message').hidden = true
      },
      error ? 7600 : lifetime,
    )
  }
  let storedRevision = legacy ? -1 : doc.revision
  function saveLabel() {
    text(
      'local',
      tr(
        {
          template: 'Template|Шаблон',
          saving: 'Saving…|Сохраняю…',
          saved: 'Saved locally|Сохранено',
          failed: 'Tab only|В этой вкладке',
        }[savedStatus],
      ),
    )
    $('app').dataset.storage = savedStatus
  }
  function saveState({ state, id, branched }) {
    savedStatus = state
    if (state === 'saved') projectLink(id, ru)
    if (branched)
      message(
        tr(
          'Another tab changed the project. Saved this version as a separate copy.|В другой вкладке есть изменения. Создана отдельная копия.',
        ),
      )
    if (state === 'failed')
      message(
        tr(
          'Local saving failed. Download the project and any draft before closing.|Не удалось сохранить. Скачай проект и черновик перед закрытием.',
        ),
        true,
      )
    saveLabel()
  }
  function recoverSource(record) {
    if (
      typeof record?.draft !== 'string' ||
      record.draft === doc.level.script ||
      record.draft.length > 32768
    )
      return
    editor.value = record.draft
    highlight()
    choose('script', true)
    message(
      tr(
        'Recovered an unapplied edit. The game still uses the last working code.|Восстановлен черновик. Игра работает на последней принятой версии.',
      ),
    )
  }
  function autosave(raw = false) {
    if (!raw && storedRevision === doc.revision) return
    storedRevision = doc.revision
    shelf.save(doc.project, api.hasDraft() ? editor.value : null)
  }
  function controls() {
    inputs?.dispose()
    inputs = bindInputs($('touch'), {
      ru,
      side: doc.level.mode === '2d',
      active: () => mode === 'run' && !document.querySelector('dialog[open]'),
      onChange: mask => {
        if (mask && playback.following) {
          text('stageNote', '')
          playback.select(false)
          message(tr('You have control.|Теперь управляешь ты.'))
        }
      },
    })
  }
  function localize() {
    document.documentElement.lang = ru ? 'ru' : 'en'
    for (const el of document.querySelectorAll('[data-t]')) el.textContent = tr(el.dataset.t)
    for (const el of document.querySelectorAll('[data-label]')) {
      const value = tr(el.dataset.label)
      el.setAttribute('aria-label', value)
      el.title = value
      if (el.tagName === 'INPUT') el.placeholder = value
    }
    for (const el of document.querySelectorAll('[data-icon]')) {
      el.querySelector('svg')?.remove()
      el.prepend(icon(el.dataset.icon))
    }
    text('language', ru ? 'EN' : 'RU')
    references(objects)
    review.sync()
    $('language').title = ru ? 'English' : 'Русский'
    controls()
  }
  function placeGrid(x) {
    return $('snap').checked ? Math.round(x * 4) / 4 : +x.toFixed(3)
  }
  function placement() {
    const { x, y, z } = doc.world()
    const n = doc.selection
    return {
      x: placeGrid(x + (n.kind === 'floor' ? 0 : 1.55)),
      y: placeGrid(y + (n.kind === 'wall' ? n.height : 0)),
      z: placeGrid(z),
    }
  }
  function choose(next, initial = false) {
    if (next === 'tree' && !media.matches) next = 'properties'
    if (mode !== 'edit' && next === 'script' && pane === 'script' && media.matches && !initial)
      next = 'properties'
    pane = next
    $('app').dataset.pane = pane
    for (const el of document.querySelectorAll('button[data-pane]')) {
      el.classList.toggle('active', el.dataset.pane === pane)
      el.setAttribute('aria-pressed', String(el.dataset.pane === pane))
    }
    for (const key of ['properties', 'script', 'rules']) $(key).hidden = key !== pane
    dirty = true
  }
  function select(id, touch = false) {
    doc.id = id
    ui.inspect()
    ui.tree()
    menu.markCopies()
    $('properties').scrollTop = 0
    if (touch || pane === 'properties') choose('properties')
    const b = $('objects').querySelector('.active')
    if (b && !media.matches) {
      const viewport = $('objects').getBoundingClientRect(),
        at = b.getBoundingClientRect()
      if (at.top < viewport.top || at.bottom > viewport.bottom)
        b.scrollIntoView({ block: 'nearest' })
    }
    dirty = true
  }
  function restore() {
    editor.value = doc.level.script
    review.reset()
    editor.scrollTop = editor.scrollLeft = 0
    highlight()
    text('diagnostic', '')
  }
  function highlight() {
    $('syntax').innerHTML = veyraCode(editor.value, { overlay: true }) + '\n'
    scrollEditor()
    $('restore').disabled = !api.hasDraft()
    review.sync()
    takes.update()
  }
  function scrollEditor() {
    $('syntax').scrollLeft = editor.scrollLeft
    $('syntax').scrollTop = editor.scrollTop
  }
  function scriptError(e) {
    $('message').hidden = true
    $('diagnostic').classList.remove('good')
    text('diagnostic', codeDiagnostic(e))
    $('diagnostic').scrollTop = 0
    if (e.file === 'rules.vey' && e.line > 0) {
      const rows = editor.value.split('\n')
      let p = rows.slice(0, e.line - 1).reduce((sum, s) => sum + s.length + 1, 0) + e.column - 1
      editor.focus()
      editor.setSelectionRange(p, p + Math.max(1, e.length || 1))
      editor.scrollTop = Math.max(0, e.line - 3) * parseFloat(getComputedStyle(editor).lineHeight)
    }
    $('diagnostic').scrollIntoView({ block: 'nearest' })
  }
  function apply() {
    if (!api.hasDraft()) return
    const keep = mode !== 'edit'
    try {
      const proposal = editor.value
      if (keep) doc.applyScript(proposal)
      else
        doc.edit((_, level) => {
          level.script = proposal
        })
      playback.clear()
      setup(false, true)
      message(keep ? liveNotice(doc.game.loop, tr) : tr('Script compiled.|Код скомпилирован.'))
      return true
    } catch (e) {
      scriptError(e)
    }
  }
  function setup(home = false, refreshCode = false) {
    if (home) playback.clear()
    objects = doc.objects
    references(objects)
    review.sync()
    const shotChanged = JSON.stringify(view.shot ?? null) !== JSON.stringify(doc.level.shot ?? null)
    view.setup(doc.game)
    if (home) view.home()
    if (home || shotChanged) follow = doc.level.shot?.mode !== 'fixed'
    if (home || view.path !== 'WebGL 2') gesture.mode('select')
    document.querySelector('[data-tool=orbit]').disabled = view.path !== 'WebGL 2'
    $('path').textContent = view.path
    if (refreshCode) restore()
    text('projectName', doc.level.name)
    document.title = doc.level.name + ' · Veyra Studio'
    countBefore = -1
    markerInfo = []
    $('markers').replaceChildren()
    $('summary').textContent =
      (doc.level.mode === '2d' ? '2D' : '3D') +
      '   ·   ' +
      objects.length +
      tr(' nodes| объектов') +
      '   ·   ' +
      view.path
    autosave()
    refreshMode()
    dirty = true
  }
  function change(action, home = false, reportToModal = false) {
    if (changing) return false
    if (mode !== 'edit' && !home) {
      message(tr('Stop play before editing the scene.|Сначала останови игру.'))
      return false
    }
    changing = true
    try {
      const old = doc.level.script
      const hadDraft = api.hasDraft()
      const beforeMode = doc.level.mode
      if (!action()) return false
      if (home || beforeMode !== doc.level.mode) {
        mode = 'edit'
        controls()
        $('filter').value = ''
        choose('properties')
      }
      // Undoing a previous rules edit must not erase a later, unapplied draft.
      setup(home, home || (!hadDraft && old !== doc.level.script))
      if (hadDraft && !home && old !== doc.level.script) highlight()
      return true
    } catch (e) {
      ui.inspect()
      if (reportToModal) throw e
      message(errorText(e), true)
      return false
    } finally {
      changing = false
    }
  }
  function refreshMode() {
    countBefore = -1
    const playing = mode !== 'edit',
      running = mode === 'run'
    $('app').dataset.playing = String(playing)
    $('play').replaceChildren(
      icon(running ? 'pause' : 'play'),
      document.createTextNode(
        tr(running ? 'Pause|Пауза' : mode === 'pause' ? 'Resume|Дальше' : 'Play|Играть'),
      ),
    )
    $('play').dataset.icon = running ? 'pause' : 'play'
    $('stop').disabled = !playing
    $('animate').disabled = playing || doc.level.nodes.length === 1
    $('one').disabled = running || mode === 'done'
    $('touch').hidden = !running
    $('hud').hidden = !playing
    $('finish').hidden = mode !== 'done'
    $('follow').setAttribute('aria-pressed', String(follow))
    $('grid').setAttribute('aria-pressed', String(grid))
    for (const btn of document.querySelectorAll('[data-tool],#grid,#snap,#minus,#plus,#home'))
      btn.disabled = playing || (btn.dataset.tool === 'orbit' && view.path !== 'WebGL 2')
    $('undo').disabled = $('mUndo').disabled = playing || !doc.past.length
    $('redo').disabled = $('mRedo').disabled = playing || !doc.future.length
    $('prefabs').disabled = $('add').disabled = $('assets').disabled = playing
    $('keep').disabled = !doc.game.loop.replayable
    takes.update()
    $('demo').hidden = !exampleRoute() && mode === 'edit'
    text('demo', playing ? tr('Restart|Заново') : tr('Show a run|Прохождение'))
    const touch = media.matches || matchMedia('(pointer:coarse)').matches
    text(
      'help',
      playing && touch
        ? tr(
            'Use the pad. Hold Jump across the gap. Collect every light.|Двигайся кнопками. Удерживай прыжок над пропастью. Собери огоньки.',
          )
        : playing
          ? tr(
              doc.level.mode === '2d'
                ? 'Move left or right. Hold Jump across the gap.|Двигайся вбок. Удерживай прыжок над пропастью.'
                : 'WASD to move. Hold Space to jump. Collect the lights.|Движение WASD. Зажми пробел для прыжка. Собери огоньки.',
            )
          : tr(
              'Drag an object to move it. Scroll or pinch to zoom.|Перетащи объект. Колесо и щипок меняют масштаб.',
            ),
    )
    text(
      'stageNote',
      running && playback.following
        ? tr('Replay · Move to take control|Повтор · Начни двигаться для перехвата')
        : '',
    )
    saveLabel()
    ui.tree()
    menu.markCopies()
    ui.inspect()
    ui.rules()
    details()
    if (!running) inputs.clear()
    dirty = true
  }
  function exampleRoute() {
    // Only present a recorded solution while its topology still matches.
    const key = Object.keys(templates).find(k => templates[k] === doc.level.name)
    if (!key) return null
    // Camera and lighting change the image but never the controller.
    const layout = ({ appearance, shot, theme, camera, ...scene }) => JSON.stringify(scene)
    return layout(doc.level) === layout(sampleScene(key)) ? courses[key] : null
  }
  function begin() {
    $('message').hidden = true
    gesture.cancel()
    if (mode === 'done' || mode === 'edit') {
      doc.game.reset()
      follow = doc.level.shot?.mode !== 'fixed'
      view.setup(doc.game)
      countBefore = -1
      playback.clear()
    }
    if (media.matches) choose('properties')
    view.home()
    mode = 'run'
    refreshMode()
    stage.focus({ preventScroll: true })
    if (api.hasDraft())
      message(
        tr(
          'Playing the last applied code. Your draft is still in Code.|Игра запущена с применённым кодом. Черновик остался на вкладке «Код».',
        ),
      )
  }
  function playTape(commands, state) {
    begin()
    playback.load(commands, state)
    text('stageNote', tr('Replay · Move to take control|Повтор · Начни двигаться для перехвата'))
  }
  function pause() {
    if (mode !== 'run') return
    mode = 'pause'
    refreshMode()
  }
  function reset() {
    if (mode === 'edit') return
    doc.game.reset()
    mode = 'edit'
    setup(true)
  }
  function jump(tick) {
    if (mode === 'edit') return
    const game = doc.game
    try {
      playback.seek(game, tick)
    } catch (error) {
      return failedStep(error)
    }
    $('message').hidden = true
    if (game.won) return finish()
    mode = 'pause'
    refreshMode()
  }
  function finish() {
    mode = 'done'
    const s = doc.game.state
    text(
      'result',
      s.score + tr(' pts · | очков · ') + date(s.tick) + tr(' · Falls | · Падений ') + s.falls,
    )
    refreshMode()
  }
  function step() {
    const game = doc.game
    try {
      playback.advance(game, inputs.mask)
      if (playback.complete(game, game.won, tr, message) && !game.won) pause()
      if (game.won) finish()
    } catch (err) {
      failedStep(err)
    }
    dirty = true
  }
  function failedStep(error) {
    mode = 'pause'
    playback.clear()
    if (error.reverted) {
      // Leave the text available for a correction, even after reopening
      // the project. Only the successfully restored rules run or export.
      doc.noteRollback()
      highlight()
      setup()
    } else refreshMode()
    message(liveFault(error, doc.game.loop, tr, api.hasDraft()), true)
    dirty = true
  }
  function details() {
    const game = doc.game,
      e = game.vm.exports,
      loop = game.loop
    const k = loop.tick
    playbackStatus(mode === 'pause', k)
    text('seconds', date(k))
    text('ticks', tr('Tick |Шаг ') + k)
    text(
      'tally',
      e.waitingForRoom?.value
        ? tr('Waiting for space at the checkpoint|Ждём свободного места для возврата')
        : tr('Lights |Огоньки ') +
            e.lights.value +
            ' / ' +
            e.required.value +
            '  ·  ' +
            e.score.value +
            tr(' pts| очков'),
    )
    const slider = $('seek')
    slider.min = String(loop.earliest)
    slider.max = String(loop.latest)
    slider.value = String(k)
    slider.disabled = loop.latest <= loop.earliest
    slider.style.setProperty(
      '--play',
      ((k - loop.earliest) * 100) / Math.max(1, loop.latest - loop.earliest) + '%',
    )
    $('back').disabled = loop.tick <= loop.earliest
    const allocated = game.vm.exports.memory.buffer.byteLength
    text('bytes', tr('Replay |Запись ') + size(loop.historyBytes))
    text('status', '120 Hz   ·   ' + tr('Wasm memory |Память Wasm ') + size(allocated))
    if ($('runtime'))
      text(
        'runtime',
        tr('One saved state uses |Один снимок занимает ') +
          size(loop.frameBytes) +
          tr('. Wasm allocated |. Для Wasm выделено ') +
          size(allocated) +
          tr('. Replay uses |. Для перемотки используется ') +
          size(loop.historyBytes) +
          '.',
      )
    if (countBefore !== e.messageCount.value) {
      countBefore = e.messageCount.value
      const history = game.events,
        last = history.at(-1)
      text(
        'eventText',
        last
          ? tr(effectNames[last.kind] ?? 'Event|Событие') + ' · ' + date(last.tick)
          : mode === 'edit'
            ? tr('Play to record a timeline.|Запусти игру для записи.')
            : tr('Recording|Идёт запись'),
      )
      if (mode === 'run' && !playback.following && last?.kind === 'LOCKED')
        text('stageNote', tr('Collect the remaining lights.|Собери оставшиеся огоньки.'))
      else if (!playback.following && mode !== 'edit') text('stageNote', '')
      $('markers').replaceChildren()
      const seen = new Set()
      markerInfo = []
      for (const ev of history.toReversed()) {
        if (seen.has(ev.tick) || ev.tick < loop.earliest || ev.tick > loop.latest) continue
        seen.add(ev.tick)
        const mark = document.createElement('button')
        mark.title = tr(effectNames[ev.kind] ?? 'Event|Событие') + ' · ' + date(ev.tick)
        mark.setAttribute('aria-label', mark.title)
        mark.onclick = () => jump(ev.tick)
        mark.dataset.event = ev.kind
        $('markers').append(mark)
        markerInfo.push({ mark, tick: ev.tick })
      }
    }
    for (const { mark, tick } of markerInfo) {
      mark.hidden = tick < loop.earliest
      mark.style.left =
        ((tick - loop.earliest) * 100) / Math.max(1, loop.latest - loop.earliest) + '%'
    }
  }
  function draw(time) {
    if ($('animation').open) return
    if (!dirty && mode !== 'run' && (mode !== 'edit' || time - lastRender < 1 / 24)) return
    if (document.hidden) return
    lastRender = time
    view.render({
      editing: mode === 'edit',
      selection: doc.index,
      grid,
      follow: mode !== 'edit' && follow,
      time: mode === 'edit' ? time : doc.game.loop.tick / 120,
    })
    if (time - lastDetails > 1 / 24 || mode !== 'run') {
      details()
      lastDetails = time
    }
    dirty = false
  }
  function trace() {
    const next = playback.inspect(doc.game.loop, inputs.mask, tr)
    pause()
    try {
      const report = doc.game.loop.inspect(next, { frames: 144, focus: 'item.x' })
      const dialog = $('replay')
      unmountTrace?.()
      unmountTrace = mountTrace($('traceView'), report, {
        save: traceHTML,
        close: () => dialog.close(),
      })
      dialog.showModal()
    } catch (err) {
      message(err.message, true)
    }
  }
  function command(id, callback) {
    $(id).onclick = () => {
      try {
        callback()
      } catch (err) {
        message(err.message, true)
      }
    }
  }
  for (const btn of document.querySelectorAll('[data-pane]'))
    btn.onclick = () => choose(btn.dataset.pane)
  for (const dismiss of document.querySelectorAll('[data-dismiss]'))
    dismiss.onclick = () => $('modal').close()
  $('replay').onclose = () => {
    unmountTrace?.()
    unmountTrace = undefined
  }
  command('projects', menu.projects)
  command('export', menu.share)
  command('save', () => (api.hasDraft() ? menu.share() : menu.quickSave()))
  command('keep', menu.saveRun)
  command('prefabs', menu.prefabs)
  command('assets', () => menu.artwork())
  command('add', menu.add)
  command('animate', api.animate)
  command('assistant', menu.ask)
  command('shortcuts', menu.shortcuts)
  command('language', () => {
    ru = !ru
    try {
      localStorage.setItem('veyra-studio-lang', ru ? 'ru' : 'en')
      if (shelf.id) projectLink(shelf.id, ru)
    } catch {}
    localize()
    refreshMode()
    countBefore = -1
    if (mode === 'done') finish()
  })
  command('play', () => (mode === 'run' ? pause() : begin()))
  command('stop', reset)
  command('one', () => {
    if (mode === 'edit') begin()
    pause()
    step()
  })
  command('back', () => jump(Math.max(doc.game.loop.earliest, doc.game.loop.tick - 120)))
  command('compareRules', takes.compareNow)
  command('timing', takes.timing)
  command('timingRun', takes.timing)
  command('pinTake', takes.pinRun)
  command('demo', () => {
    const route = exampleRoute()
    if (mode === 'edit' && route) playTape(expandInputs(route))
    else {
      reset()
      begin()
    }
  })
  command('again', () => {
    reset()
    begin()
  })
  command('follow', () => {
    follow = !follow
    refreshMode()
  })
  command('trace', trace)
  $('seek').oninput = e => jump(+e.target.value)
  $('filter').oninput = () => {
    ui.tree()
    menu.markCopies()
  }
  for (const id of ['undo', 'mUndo']) command(id, () => change(() => doc.undo()))
  for (const id of ['redo', 'mRedo']) command(id, () => change(() => doc.redo()))
  command('grid', () => {
    grid = !grid
    $('grid').setAttribute('aria-pressed', String(grid))
    dirty = true
  })
  command('plus', () => {
    view.zoom *= 1.24
    dirty = true
  })
  command('minus', () => {
    view.zoom /= 1.24
    dirty = true
  })
  command('home', () => {
    view.home(false)
    dirty = true
  })
  command('restore', () => {
    restore()
    autosave(true)
  })
  command('format', () => {
    try {
      editor.value = format(editor.value, { file: 'rules.vey' })
      highlight()
      autosave(true)
      text('diagnostic', '')
    } catch (err) {
      scriptError(err)
    }
  })
  editor.oninput = () => {
    text('diagnostic', '')
    $('message').hidden = true
    highlight()
    autosave(true)
  }
  editor.onscroll = scrollEditor
  editor.onkeydown = e => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault()
      editor.setRangeText('    ', editor.selectionStart, editor.selectionEnd, 'end')
      highlight()
      autosave(true)
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      if (!e.repeat && !e.isComposing) $('apply').click()
    }
  }
  window.addEventListener('keydown', e => {
    if (
      e.defaultPrevented ||
      document.querySelector('dialog[open]') ||
      e.target.closest?.('input,textarea,select,[contenteditable=true]')
    )
      return
    const mod = e.ctrlKey || e.metaKey
    if (mod && e.code === 'KeyS') {
      e.preventDefault()
      if (api.hasDraft()) menu.share()
      else menu.quickSave()
      return
    }
    if (mod && e.code === 'KeyZ') {
      e.preventDefault()
      $(e.shiftKey ? 'redo' : 'undo').click()
      return
    }
    if (mod && e.code === 'KeyD') {
      e.preventDefault()
      if (!api.playing) api.duplicate()
      return
    }
    if (mod || e.repeat) return
    if (e.code === 'Escape') {
      if (api.playing) reset()
      else gesture.cancel()
    }
    if (e.code === 'KeyP') $('play').click()
    if (api.playing && e.code === 'KeyR') {
      reset()
      begin()
    }
    if (api.playing) return
    if (e.code === 'KeyF') api.focus(doc.id)
    if (e.code === 'KeyG') {
      e.preventDefault()
      menu.prefabs()
    }
    if (e.code === 'Delete' || e.code === 'Backspace') {
      e.preventDefault()
      api.remove()
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  const resize = new ResizeObserver(() => (dirty = true))
  resize.observe(stage)
  media.addEventListener('change', () => choose(pane, true))
  localize()
  termHelp()
  setup(true, true)
  choose(pane, true)
  if (loaded && shelf.id) {
    projectLink(shelf.id, ru)
    recoverSource(loaded)
  }
  if (explanation)
    message(
      tr('Saved project could not be opened. |Не удалось открыть сохранённую сцену. ') +
        explanation,
      true,
    )
  if (Object.hasOwn(templates, hash[0]) && hash[2] === 'run') {
    try {
      const received = receiveTake(hash[0], hash, true)
      if (received) {
        $('app').inert = true
        await fillTimeline(doc.game, received)
        mode = 'pause'
        if (doc.game.won) finish()
        else refreshMode()
        message(tr('Your run is on the timeline.|Твоя попытка на шкале времени.'))
      }
    } catch (error) {
      doc.game.reset()
      message(errorText(error), true)
    } finally {
      $('app').inert = false
    }
  }
  gameClock(step, draw, () => mode === 'run' && !document.hidden)
  if (drawing) drawChart(api)
}
openStudio().catch(error => {
  const label = document.getElementById('message')
  label.hidden = false
  label.textContent = String(error)
  label.classList.add('error')
})
