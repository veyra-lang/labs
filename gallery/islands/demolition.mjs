import { blastScene } from './blast-scene.mjs'
import { clamp } from '../paint.mjs'

const symbol = (path, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
const spark = symbol(
  '<path d="m8 10-2-7 6 5 5-6-.6 7 6 1-5 4 2 6-7-3-4 5-1-6-6-1z" fill="#ffcc72"/><path d="m2 6 2 1m16 0 2-2m-1 14 1 1M9 2l1 1" />',
)
const rewind = symbol('<path d="M4 10a8 8 0 1 1 2.2 8M4 4v6h6"/>', 19)
const play = symbol('<path d="M7 4v16l12-8z" fill="currentColor"/>', 18)
const hold = symbol('<path d="M8 5v14m8-14v14" stroke-width="4"/>', 18)
const clock = symbol(
  '<circle cx="12" cy="12" r="9" stroke-dasharray="2 3.27"/><path d="M12 7v5l3 2"/>',
  19,
)
const number = {
  ru: new Intl.NumberFormat('ru-RU'),
  en: new Intl.NumberFormat('en-US'),
}

// One session owns one fixed-size backup. It is never stored, exported or
// written to the autosave slot. Only explicit "Keep craters" replays edits.
export function demolition(app, view, colors, log, change, back) {
  const { $, a, e, tr, c } = app
  const root = document.createElement('div')
  root.id = 'blast'
  root.hidden = true
  app.extra.append(root)
  app.markup(
    root,
    tr => `
    <div class="blast-top">
      <div class="blast-count">
        <span>${tr('Блоков осталось', 'Blocks left')}</span>
        <strong id="blast-count"></strong>
        <span id="blast-delta"></span>
      </div>
      <div class="blast-nav">
        <button id="blast-mode"></button>
        <button id="blast-undo">${rewind}${tr('Вернуть мир', 'Restore world')}</button>
        <button id="blast-out">${tr('Выйти', 'Exit')}</button>
      </div>
    </div>
    <div id="blast-aim" aria-hidden="true"></div>
    <div class="blast-dock">
      <div id="blast-end" hidden></div>
      <div id="blast-note" role="status"></div>
      <div class="blast-row">
        <button id="blast-slow" aria-pressed="false">${clock}${tr('Замедлить', 'Slow motion')}</button>
        <button id="blast-fire">${spark}<span></span></button>
        <button id="blast-stop" aria-pressed="false"></button>
      </div>
      <button id="blast-keep" hidden>${tr('Оставить воронки в постройке', 'Keep craters in my build')}</button>
    </div>`,
  )
  let stage,
    backup,
    free,
    original,
    ready,
    active = false,
    slow,
    paused,
    lastText
  let pointer, second, pinch, lastHit, level, samples, lag, timer, warmed
  const edits = []
  const touch = matchMedia('(pointer:coarse)').matches
  const profiles = [
    { pixels: 320000, work: 2400 },
    { pixels: 680000, work: 3200 },
    { pixels: 1250000, work: 4000 },
    { pixels: 2270000, work: 5500 },
  ]
  function copyIn() {
    backup ??= {
      cells: new Uint8Array(a.Land_cells.length),
      count: new Int32Array(a.Land_filled.length),
      dirty: new Int32Array(a.Land_dirty.length),
      skin: new Int32Array(a.crust.length),
      height: new Uint8Array(a.skyline.length),
    }
    backup.cells.set(a.Land_cells)
    backup.count.set(a.Land_filled)
    backup.dirty.set(a.Land_dirty)
    original = e.Land_solid.value
    backup.step = 0
  }
  function restore() {
    a.Land_cells.set(backup.cells)
    a.Land_filled.set(backup.count)
    a.Land_dirty.set(backup.dirty)
    e.Land_solid.value = original
  }
  function prepare() {
    const end = performance.now() + 1.45
    do {
      if (e.prepareBlast(6)) {
        stage.ground()
        if (!backup.step) {
          backup.skin.set(a.crust)
          backup.height.set(a.skyline)
          backup.faces = e.crustCount.value
          backup.step = e.crustStep.value
        }
        ready = true
        break
      }
    } while (performance.now() < end)
  }
  function reset() {
    if (!e.beginBlast()) {
      app.say(
        tr(
          'Не хватило памяти. Мир сохранён без изменений.',
          'Not enough memory. The original island is untouched.',
        ),
      )
      return close()
    }
    if (stage && !stage.usable()) {
      stage.dispose()
      stage = null
    }
    if (!stage) stage = blastScene(app, view, colors)
    if (stage.device.backend === 'raster') level = 0
    stage.size(profiles[level].pixels)
    stage.reset()
    ready = !!backup.step
    if (ready) {
      a.crust.set(backup.skin)
      a.skyline.set(backup.height)
      e.crustCount.value = backup.faces
      e.crustStep.value = backup.step
      e.crustCursor.value = a.Land_filled.length
      stage.ground()
    } else prepare()
    timer = samples = lag = 0
    paused = false
    edits.length = 0
    lastHit = pointer = second = null
    c.style.cursor = 'grab'
    lastText = ''
    refresh()
    // Put the first upload and shader compilation before the first shot.
    stage.draw()
  }
  function open(inBuild) {
    free = inBuild
    active = true
    change('blast')
    root.hidden = false
    copyIn()
    level =
      (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 2
        ? 0
        : touch || app.phone
          ? 1
          : navigator.hardwareConcurrency >= 8
            ? 3
            : 2
    warmed = 0
    slow = false
    reset()
    if (new URLSearchParams(location.search).has('capture')) {
      while (!ready) prepare()
      stage.draw()
      refresh()
    }
  }
  function close(keep = false) {
    if (!active) return
    restore()
    active = false
    root.hidden = true
    c.style.cursor = ''
    if (keep && free && e.blastRadius.value < 0 && edits.length) {
      for (const cut of edits) {
        a.cut.set(cut)
        if (e.replayCut(cut.length, false)) log.saveCut(cut)
      }
      view.redraw(true)
    }
    edits.length = 0
    e.endBlast()
    stage?.hide?.()
    view.resize()
    if (free) change('live')
    else back()
  }
  function refresh() {
    const count = e.Land_solid.value
    const broken = original - count
    const world = e.blastRadius.value >= 0
    const over = !count && !e.airborne.value && !e.moving.value
    const burning = e.fuses.value || (world && e.blastAge.value < 0)
    const status = !ready ? 'loading' : paused ? 'paused' : over ? 'clear' : world ? 'wave' : 'aim'
    const text = [status, slow, app.lang, broken > 0, level, burning, stage.overview].join(':')
    const print = number[app.lang]
    $('blast-count').textContent = print.format(count)
    $('blast-delta').textContent = broken
      ? tr('Выбито ', 'Dislodged ') + print.format(e.launched.value)
      : tr('Копия мира', 'Sandbox copy')
    if (text === lastText) return
    lastText = text
    $('blast-end').hidden = !over
    $('blast-end').textContent =
      tr('Взорвано блоков ', 'Blocks shattered ') + print.format(e.launched.value)
    $('blast-mode').textContent = stage.overview
      ? tr('Вблизи', 'Close up')
      : tr('С высоты', 'Aerial view')
    $('blast-aim').hidden = world || stage.overview || touch
    $('blast-undo').hidden = !broken && !world && !burning
    $('blast-fire').disabled = !ready
    $('blast-fire').lastElementChild.textContent = world
      ? tr('Повторить взрыв', 'Replay blast')
      : tr('Взорвать мир', 'Shatter world')
    $('blast-keep').hidden = !free || !edits.length || world || !ready || !!burning
    $('blast-slow').setAttribute('aria-pressed', String(slow))
    $('blast-stop').setAttribute('aria-pressed', String(paused))
    $('blast-stop').innerHTML = paused
      ? play + tr('Продолжить', 'Resume')
      : hold + tr('Пауза', 'Pause')
    $('blast-stop').disabled = !ready || !!over
    $('blast-note').textContent = !ready
      ? tr('Готовим острова…', 'Preparing islands…')
      : paused
        ? tr('Пауза. Оглянись вокруг, пока время стоит.', 'Time is frozen. Drag to look around.')
        : over
          ? tr(
              'Верни мир или повтори взрыв в замедленной съёмке.',
              'Restore the islands or replay in slow motion.',
            )
          : burning
            ? world
              ? tr(
                  'Заряды связаны. Взрыв пройдёт по всем островам.',
                  'Charges linked across the archipelago.',
                )
              : tr(
                  'Ещё одно нажатие на заряд запустит его сразу.',
                  'Tap a lit block again to set it off now.',
                )
            : world
              ? tr(
                  'Поверни камеру или поставь взрыв на паузу.',
                  'Drag to look around or pause the blast.',
                )
              : touch
                ? tr(
                    'Нажми на блок, чтобы поставить заряд. Веди пальцем, чтобы осмотреться.',
                    'Tap to plant a charge. Drag to look around.',
                  )
                : tr(
                    'Нажми на блок, чтобы поставить заряд. WASD — полёт.',
                    'Click a block to plant a charge. Fly with WASD.',
                  )
    if (e.crustStep.value > 1 && ready && !world)
      $('blast-note').textContent += tr(
        ' Крупная сетка для плотного мира.',
        ' Dense world shown at lower detail.',
      )
  }
  function resetWorld() {
    restore()
    reset()
  }
  function fire() {
    if (!active || !ready) return
    const replay = e.blastRadius.value >= 0
    const x = replay ? e.blastX.value : (lastHit?.x ?? 80)
    const z = replay ? e.blastZ.value : (lastHit?.z ?? 80)
    const y = replay ? e.blastY.value : (lastHit?.y ?? Math.max(0, e.Land_top(x, z)))
    if (replay || !e.Land_solid.value) resetWorld()
    if (!e.shatter(x, y, z)) return
    paused = false
    stage.clear()
    c.style.cursor = 'grab'
    lastText = ''
    refresh()
  }
  function hole(p) {
    if (!active || !ready || paused || e.blastRadius.value >= 0 || !stage.hit(p)) return
    const x = e.Land_hitX.value,
      y = e.Land_hitY.value,
      z = e.Land_hitZ.value
    if (!e.arm(x, y, z, p.shift ? 9 : 7)) {
      app.say(tr('Дождись взрыва одного из зарядов.', 'Wait for a charge to go off.'))
      return
    }
    lastHit = { x, y, z }
    stage.clear()
    c.style.cursor = 'grab'
    ready = e.crustCursor.value === a.Land_filled.length
    if (ready) stage.ground()
    refresh()
  }
  function press(p) {
    if (pointer && pointer.id !== p.id) {
      second = p
      pointer.dragged = true
      pinch = Math.hypot(p.x - pointer.x, p.y - pointer.y)
      return
    }
    pointer = { ...p, distance: 0, dragged: false }
    stage.clear()
    c.style.cursor = 'grabbing'
  }
  function move(p) {
    if (!pointer) {
      if (ready && !paused && e.blastRadius.value < 0)
        c.style.cursor = stage.hit(p) ? 'crosshair' : 'grab'
      return
    }
    if (second && (second.id === p.id || pointer.id === p.id)) {
      const point = pointer.id === p.id ? pointer : second
      point.x = p.x
      point.y = p.y
      const now = Math.hypot(pointer.x - second.x, pointer.y - second.y)
      if (now > 1 && pinch > 1) stage.magnify(pinch / now)
      pinch = now
      return
    }
    if (pointer.id !== p.id) return
    const dx = p.x - pointer.x
    const dy = p.y - pointer.y
    pointer.distance += Math.hypot(dx, dy)
    if (pointer.distance > 6) pointer.dragged = true
    if (pointer.dragged) stage.move((dx * 4.8) / app.w, (dy * 2.5) / app.h)
    pointer.x = p.x
    pointer.y = p.y
  }
  function release(p) {
    if (second?.id === p.id) {
      second = null
      return
    }
    if (pointer?.id !== p.id) return
    if (!p.cancelled && !pointer.dragged && pointer.button === 0) hole(p)
    pointer = second = null
    c.style.cursor = 'grab'
  }
  function pause() {
    if (!ready || (!e.Land_solid.value && !e.airborne.value && !e.moving.value)) return
    paused = !paused
    stage.clear()
    refresh()
  }
  function speed() {
    slow = !slow
    refresh()
  }
  function switchView() {
    stage.changeView(!stage.overview)
    refresh()
  }
  function key(k, ev) {
    if (ev?.target?.matches?.('button') && k === 'Enter') return
    if (k === 'Escape' || k === 'KeyG') close()
    else if (k === 'KeyC') switchView()
    else if (k === 'Space') hole({ x: app.w / 2, y: app.h / 2 })
    else if (k === 'KeyR') resetWorld()
    else if (k === 'KeyP') pause()
    else if (k === 'KeyL') speed()
    else if (k === 'Enter') hole({ x: app.w / 2, y: app.h / 2 })
    else if (k === 'Equal' || k === 'Minus') stage.magnify(k === 'Equal' ? 0.86 : 1.16)
  }
  function update(dt) {
    if (!ready) {
      prepare()
      if (ready) refresh()
      return
    }
    const keys = app.keys
    if (keys.size)
      stage.move(
        1.4 * dt * (keys.has('ArrowRight') - keys.has('ArrowLeft')),
        dt * (keys.has('ArrowUp') - keys.has('ArrowDown')),
      )
    if (keys.size)
      stage.travel(
        dt * 12 * (keys.has('KeyD') - keys.has('KeyA')),
        dt * 12 * (keys.has('KeyW') - keys.has('KeyS')),
        dt * 12 * (keys.has('KeyE') - keys.has('KeyQ')),
      )
    if (paused || dt <= 0) return
    timer += dt
    if (stage.device.backend === 'webgl' && warmed > 0.23) {
      samples++
      if (dt > 0.023) lag++
      if (samples === 18) {
        if (!level && lag > 12) stage.fallback()
        else if (level && lag > 6) {
          level--
          stage.size(profiles[level].pixels)
        }
        samples = lag = 0
      }
    }
    warmed += dt
    const before = e.blastBroken.value
    const lit = e.fuses.value
    // Keep the fuse short. Slow motion starts when the charge goes off.
    const impact = e.blastRadius.value >= 0 ? e.blastAge.value >= 0 : !lit
    e.blastStep(slow && impact ? dt * 0.25 : dt, profiles[level].work)
    if (e.fuses.value !== lit) {
      if (free && e.cutCount.value) edits.push(a.cut.slice(0, e.cutCount.value))
      ready = e.crustCursor.value === a.Land_filled.length
      if (ready) stage.ground()
      lastText = ''
    }
    if (timer >= 0.1 || e.blastBroken.value !== before || lit !== e.fuses.value) {
      timer = 0
      refresh()
    }
  }
  $('blast-mode').onclick = switchView
  $('blast-fire').onclick = fire
  $('blast-stop').onclick = pause
  $('blast-slow').onclick = speed
  $('blast-undo').onclick = resetWorld
  $('blast-out').onclick = () => close()
  $('blast-keep').onclick = () => close(true)
  return {
    open,
    update,
    key,
    press,
    move,
    release,
    get device() {
      return stage?.device
    },
    get level() {
      return level
    },
    get camera() {
      return stage?.camera
    },
    language() {
      if (active) refresh()
    },
    wheel(_p, d) {
      stage.magnify(Math.exp(clamp(d, -180, 180) * 0.0016))
    },
    resize() {
      if (active) stage.size()
    },
    draw() {
      stage.draw()
    },
  }
}
