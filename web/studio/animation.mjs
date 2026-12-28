import { hasDepthMotion } from '../../packages/engine/scene.mjs'
import { StageView } from '../../packages/engine/view.mjs'
import { stepRate, maxFrame, maxKeys } from '../../packages/engine/motion.mjs'
import { previewScene, preset, samplePath } from './animation-model.mjs'
import { trail } from './path-trail.mjs'
import { curveChart } from './animation-chart.mjs'
import { save } from './export.mjs'
import { veyraCode } from '../lab/highlight.mjs'
import { icon } from './icons.mjs'

const $ = id => document.getElementById(id)
const clamp = (v, b) => Math.max(0, Math.min(v, b))
const seconds = frame => +(frame / stepRate).toFixed(5)
const text = (id, value) => {
  const head = $(id)
  if (head.textContent !== value) head.textContent = value
}
const axisId = axis => 'path' + axis.toUpperCase()
const copy = source => structuredClone(source)
const format = n => Number(n).toFixed(2)
const endPosition = (path, head) => Math.max(0, Math.min(path.last.frame, Math.round(head)))
export function animate(api) {
  const { doc, tr } = api
  if (api.playing) return
  const dialog = $('animation')
  const flat = doc.level.mode === '2d'
  if (flat && hasDepthMotion(doc.selection)) {
    api.message(
      tr(
        'Switch to 3D to edit this path. Its depth keys are saved.|Чтобы изменить эту траекторию, перейди в 3D. Движение по глубине сохранено.',
      ),
    )
    return
  }
  const candidates = doc.objects.filter(n => n.kind !== 'player' && (!flat || !hasDepthMotion(n)))
  if (!candidates.length) {
    api.message(
      tr(
        flat && doc.objects.some(hasDepthMotion)
          ? 'Switch to 3D to see the saved motion.|Перейди в 3D, чтобы изменить движение по глубине.'
          : 'Add a platform or a group first.|Сначала добавь платформу или группу.',
      ),
    )
    return
  }
  const picked =
    doc.selection.kind !== 'player'
      ? doc.selection
      : (candidates.find(o => o.track) ??
        candidates.find(o => o.id === 'quay') ??
        candidates.find(o => o.kind === 'floor') ??
        candidates[0])
  const axes = flat ? ['x', 'y'] : ['x', 'y', 'z']
  let target,
    ghost,
    path,
    chosen,
    axis,
    head,
    view,
    running = false,
    reverse = false,
    anchor = 0,
    lastUpdate = 0,
    frameId = 0
  let dirty = true,
    closed = false,
    changed = false
  const preview = $('pathPreview')
  const snapshots = []
  const listeners = new AbortController()
  const listen = (id, event, action) =>
    $(id).addEventListener(event, action, { signal: listeners.signal })
  const handle = (id, fn) => listen(id, 'click', fn)
  const report = err => text('pathProblem', err?.message ?? '')
  const controller = {
    get path() {
      return path
    },
    get axis() {
      return axis
    },
    get head() {
      return head
    },
    get chosen() {
      return chosen
    },
    axes,
    choose,
    seek,
    move(frame, value, record) {
      const p = path.track.keys[chosen]
      if (p[axis] === value && p.frame === frame) return
      edit(keys => {
        keys[chosen].frame = frame
        keys[chosen][axis] = value
      }, record)
    },
  }
  const chart = curveChart($('pathChart'), controller)
  const overlay = trail($('pathTrail'), controller, () => view)
  function stop() {
    running = false
    $('pathPlay').replaceChildren(icon('play'))
    $('pathPlay').setAttribute('aria-label', tr('Preview motion|Запустить движение'))
    $('pathPlay').title = $('pathPlay').getAttribute('aria-label')
  }
  function toggle() {
    if (running) {
      stop()
      return
    }
    if (head === path.last.frame) {
      head = 0
      reverse = false
    }
    running = true
    const base = reverse ? 2 * path.last.frame - head : head
    anchor = performance.now() - (base / stepRate) * 1000
    $('pathPlay').replaceChildren(icon('pause'))
    $('pathPlay').setAttribute('aria-label', tr('Pause motion|Пауза'))
    $('pathPlay').title = $('pathPlay').getAttribute('aria-label')
  }
  function seek(tick) {
    stop()
    head = endPosition(path, tick)
    reverse = false
    dirty = true
  }
  function choose(i) {
    chosen = clamp(i, path.track.keys.length - 1)
    seek(path.track.keys[chosen].frame)
    refresh()
  }
  function refresh() {
    const keys = path.track.keys,
      p = keys[chosen]
    const first = chosen === 0
    $('pathMode').value = path.track.mode
    $('pathSeek').max = path.last.frame
    $('pathWhich').replaceChildren(
      ...keys.map(
        (p, i) =>
          new Option(
            tr('Key |Кадр ') + (i + 1) + ' · ' + seconds(p.frame) + tr(' s| с'),
            String(i),
          ),
      ),
    )
    $('pathWhich').value = String(chosen)
    $('pathSeconds').value = String(seconds(p.frame))
    $('pathSeconds').disabled = first
    $('pathEase').disabled = first
    $('pathEase').value = p.ease
    $('pathUndo').disabled = !snapshots.length
    $('pathRemove').disabled = first || keys.length === 2
    $('pathPrev').disabled = first
    $('pathNext').disabled = chosen === keys.length - 1
    $('pathClear').hidden = !target.track
    $('pathAdd').disabled = keys.length >= maxKeys
    $('pathTarget').disabled = changed
    $('pathCode').disabled = !path.source
    $('pathApply').disabled = !path.source
    for (const key of ['x', 'y', 'z']) {
      const input = $(axisId(key))
      input.value = String(+p[key].toFixed(4))
      input.closest('label').hidden = flat && key === 'z'
      input.disabled = first
    }
    for (const button of dialog.querySelectorAll('[data-axis]')) {
      button.hidden = flat && button.dataset.axis === 'z'
      button.setAttribute('aria-pressed', String(axis === button.dataset.axis))
    }
    text(
      'pathDescription',
      tr(
        !path.source
          ? 'Move a key away from zero or choose a preset.|Смести хотя бы одну точку или выбери заготовку.'
          : first
            ? 'Key 1 stays at the origin. Change the node position to move the whole path.|Начало совпадает с положением объекта. Перемести сам объект, чтобы сместить весь путь.'
            : path.track.mode === 'loop' && axes.some(k => path.last[k] !== 0)
              ? 'The last point differs from the first. Each restart will jump to the origin.|Последняя точка отличается от первой. При повторе объект прыгнет в начало.'
              : target.axis !== 'none'
                ? 'Applying a path replaces the current axis motion.|Применение заменит движение вдоль оси.'
                : 'Distances are offsets from the object. Its children follow the same path.|Расстояния отсчитываются от объекта. Вместе с ним движутся дочерние элементы.',
      ),
    )
    dirty = true
  }
  function replace(next, i, record = true) {
    try {
      const p = samplePath(next)
      if (record) {
        if (snapshots.length === 60) snapshots.shift()
        snapshots.push({ track: path.track, chosen, axis })
      }
      changed = true
      report()
      path = p
      choose(i)
    } catch (err) {
      report(err)
      refresh()
    }
  }
  function edit(editKeys, record = true) {
    const t = copy(path.track)
    const next = editKeys(t.keys, t)
    replace(t, Number.isInteger(next) ? next : chosen, record)
  }
  function focus() {
    const values = path.track.keys
    const mid = { ...ghost.origin }
    let span = 0
    for (const key of axes) {
      const nums = values.map(p => p[key]),
        lo = Math.min(...nums),
        hi = Math.max(...nums)
      span = Math.max(span, hi - lo)
      mid[key] += (hi + lo) / 2
    }
    mid.y += target.kind === 'floor' ? -0.4 : Math.min(1.5, target.height * 0.38)
    view.recenter(mid)
    view.zoom = Math.min(
      3.2,
      doc.level.camera / Math.max(11, span * 2.35 + 6, target.width * 1.6, target.height * 3.1),
    )
  }
  function selectTarget(id) {
    stop()
    const n = candidates.find(v => v.id === id)
    const p = samplePath(n.track ?? preset('lift', flat))
    const sample = previewScene(doc.level, n.id)
    target = n
    ghost = sample
    path = p
    axis = axes.find(k => path.track.keys.some(p => p[k] !== 0)) ?? 'y'
    changed = false
    snapshots.length = 0
    $('pathTarget').value = id
    report()
    view.setup(ghost)
    preview.classList.toggle('orbit', view.path === 'WebGL 2')
    focus()
    choose(Math.min(2, path.track.keys.length - 1))
  }
  function add() {
    const keys = path.track.keys
    if (keys.length >= maxKeys) return
    let at = head
    if (keys.some(p => p.frame === at)) {
      const index = keys.findIndex(p => p.frame === at)
      if (index + 1 < keys.length && keys[index + 1].frame - at > 1)
        at = Math.floor((at + keys[index + 1].frame) / 2)
      else if (index > 0 && at - keys[index - 1].frame > 1)
        at = Math.floor((at + keys[index - 1].frame) / 2)
      else at = Math.min(maxFrame, path.last.frame + stepRate / 2)
    }
    if (keys.some(p => p.frame === at)) {
      report(Error(tr('Move the playhead to an empty tick.|Выбери свободный момент на шкале.')))
      return
    }
    const position = path.position(Math.min(at, path.last.frame))
    edit(next => {
      next.push({ frame: at, ease: 'smooth', ...position })
      next.sort((a, b) => a.frame - b.frame)
      return next.findIndex(p => p.frame === at)
    })
  }
  function frame(now) {
    if (closed) return
    if (
      !document.hidden &&
      $('pathListing').hidden &&
      (dirty || (running && now - lastUpdate >= 1000 / 60 - 1))
    ) {
      if (running) {
        const raw = Math.floor((Math.max(0, now - anchor) * stepRate) / 1000)
        head = path.fold(raw)
        reverse = path.track.mode === 'pingpong' && raw % (path.last.frame * 2) > path.last.frame
        if (path.track.mode === 'once' && head === path.last.frame) stop()
      }
      const point = path.position(head)
      ghost.pose(head, point)
      view.render({ editing: true, selection: ghost.index, time: head / stepRate })
      overlay.draw(point, ghost.center())
      text('pathTime', format(head / stepRate) + tr(' s| с'))
      text(
        'pathReadout',
        axis.toUpperCase() +
          '  ' +
          format(point[axis]) +
          tr(' m  | м  ') +
          format(path.velocity(axis, head, reverse)) +
          tr(' m/s   ·   Tick | м/с   ·   Шаг ') +
          head,
      )
      $('pathSeek').value = head
      chart.plot()
      dirty = false
      lastUpdate = now
    }
    frameId = requestAnimationFrame(frame)
  }
  function cleanup() {
    if (closed) return
    closed = true
    cancelAnimationFrame(frameId)
    listeners.abort()
    observer.disconnect()
    chart.dispose()
    view?.dispose()
    api.dirty()
  }
  function commit(value) {
    const id = target.id
    if (target.axis === 'none' && JSON.stringify(target.track) === JSON.stringify(value)) {
      dialog.close()
      return
    }
    const ok = api.commit((_, level) => {
      const dest = level.nodes.find(n => n.id === id)
      dest.axis = 'none'
      if (value) dest.track = copy(value)
      else delete dest.track
      return id
    })
    if (ok) {
      dialog.close()
      api.select(id, true)
      api.message(
        tr(
          value
            ? 'Path saved. Play to try it.|Готово. Запусти игру и проверь движение.'
            : 'Path removed.|Траектория удалена.',
        ),
      )
    } else report(Error($('message').textContent))
  }
  const observer = new ResizeObserver(() => (dirty = true))
  try {
    $('pathListing').hidden = true
    const picker = $('pathTarget')
    picker.replaceChildren(...candidates.map(n => new Option(n.name + ' · ' + n.id, n.id)))
    dialog.showModal()
    dialog.scrollTop = 0
    view = new StageView(preview, {
      label: tr('Animation preview|Просмотр движения'),
      software: api.view.path === 'Canvas axonometric',
      onLost: () => (dirty = true),
    })
    selectTarget(picked.id)
    observer.observe(preview)
    observer.observe($('pathChart'))
    dialog.addEventListener('close', cleanup, { once: true })
    handle('pathApply', () => commit(path.track))
    handle('pathClear', () => commit(undefined))
    handle('pathCancel', () => dialog.close())
    handle('pathPlay', toggle)
    handle('pathPlus', () => {
      view.zoom *= 1.22
      dirty = true
    })
    handle('pathMinus', () => {
      view.zoom /= 1.22
      dirty = true
    })
    handle('pathPrev', () => choose(chosen - 1))
    handle('pathNext', () => choose(chosen + 1))
    handle('pathAdd', add)
    handle('pathRemove', () =>
      edit(keys => {
        keys.splice(chosen, 1)
        return chosen - 1
      }),
    )
    handle('pathUndo', () => {
      if (!snapshots.length) return
      const step = snapshots.pop()
      axis = step.axis
      replace(step.track, step.chosen, false)
      changed = snapshots.length > 0
      refresh()
    })
    handle('pathCode', () => {
      stop()
      $('pathText').innerHTML = veyraCode(path.source)
      $('pathListing').hidden = false
      dialog.querySelector('.path-editor').inert = true
      $('pathBack').focus({ preventScroll: true })
    })
    handle('pathBack', () => {
      $('pathListing').hidden = true
      dialog.querySelector('.path-editor').inert = false
      $('pathCode').focus()
      dirty = true
    })
    handle('pathSave', () => save(path.source + '\n', 'path.vey', 'text/plain'))
    dialog.querySelector('.path-editor').inert = false
    for (const id of ['lift', 'ferry', 'arc'])
      handle('path' + id[0].toUpperCase() + id.slice(1), () => {
        axis = id === 'ferry' ? 'x' : 'y'
        replace(preset(id, flat), id === 'arc' ? 1 : 2)
        focus()
      })
    listen('pathTarget', 'change', () => selectTarget(picker.value))
    listen('pathSeek', 'input', e => seek(+e.target.value))
    listen('pathWhich', 'change', e => choose(+e.target.value))
    listen('pathSeconds', 'change', e =>
      edit(keys => {
        keys[chosen].frame = Math.round(e.target.valueAsNumber * stepRate)
      }),
    )
    listen('pathEase', 'change', e =>
      edit(keys => {
        keys[chosen].ease = e.target.value
      }),
    )
    listen('pathMode', 'change', e =>
      edit((_, t) => {
        t.mode = e.target.value
      }),
    )
    for (const a of axes) {
      listen(axisId(a), 'change', e => {
        axis = a
        edit(keys => {
          keys[chosen][a] = e.target.valueAsNumber
        })
      })
    }
    for (const button of dialog.querySelectorAll('[data-axis]')) {
      button.addEventListener(
        'click',
        () => {
          axis = button.dataset.axis
          refresh()
        },
        { signal: listeners.signal },
      )
    }
    let drag
    listen('pathPreview', 'pointerdown', e => {
      if (overlay.press(e, preview)) return
      if (view.path !== 'WebGL 2') return
      preview.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId }
    })
    listen('pathPreview', 'pointermove', e => {
      if (!drag && overlay.move(e, preview)) return
      if (!drag || drag.id !== e.pointerId) return
      view.orbit((e.clientX - drag.x) * 0.008, (e.clientY - drag.y) * 0.006)
      drag.x = e.clientX
      drag.y = e.clientY
      dirty = true
    })
    listen('pathPreview', 'lostpointercapture', () => {
      drag = null
      overlay.release()
      preview.style.cursor = ''
    })
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) stop()
      },
      { signal: listeners.signal },
    )
    frameId = requestAnimationFrame(frame)
  } catch (err) {
    cleanup()
    dialog.close()
    api.message(err.message, true)
  }
}
