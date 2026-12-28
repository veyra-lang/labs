import { assetBytes, assetInfo } from '../../packages/engine/assets/index.mjs'
import { clipFrame } from '../../packages/engine/assets/clips.mjs'
import { animationPreview } from '../../packages/engine/assets/raster.mjs'
import { element as el, button } from './panels.mjs'
import { save } from './export.mjs'

const field = (name, control) => {
  const label = el('label', null, 'clipField')
  label.append(el('span', name), control)
  return label
}
function select(id, list, current) {
  const node = el('select')
  node.id = id
  for (const [key, name] of list) node.add(new Option(name, String(key)))
  node.value = String(current)
  return node
}
function action(id, label, fn, style = 'bordered') {
  const b = button(label, fn, null, style)
  b.id = id
  return b
}
export function clipEditor(api, { show, issue, close, body, modal }) {
  const { doc, tr } = api
  let release
  modal.addEventListener('close', () => {
    if (!modal.open) release?.()
  })

  return function configure(file, settings, { hero = false, actor, assign } = {}) {
    release?.()
    const info = assetInfo(file)
    const player = hero || (actor ?? doc.selection.kind === 'player')
    const sample = file.name === 'harbour-tern.glb' && info.clips.length === 4
    const names = ['Lookout|Дозор', 'Run|Бег', 'Glide|Полёт', 'Signal|Сигнал']
    const seconds = v => v.toFixed(2) + tr(' s| с')
    const choices = info.clips.map(c => [
      c.index,
      (sample && names[c.index].split('|')[0] === c.name
        ? tr(names[c.index])
        : c.name || tr('Clip |Клип ') + (c.index + 1)) +
        ' · ' +
        seconds(c.duration),
    ])
    const variants = [['', tr('Use default|Основной клип')], ...choices]
    const clip = settings ?? { index: 0 }
    const preview = el('canvas')
    preview.id = 'clipPreview'
    preview.width = 600
    preview.height = 418
    preview.setAttribute('role', 'img')
    preview.setAttribute('aria-label', tr('Animated GLB preview|Предпросмотр модели GLB'))
    const viewer = animationPreview(file, preview)
    show(hero ? 'Harbour tern|Почтовая крачка' : 'Model animation|Анимация модели')
    const host = el('div')
    host.id = 'clipEditor'
    body.append(host)
    const stage = el('section', null, 'clipStage')
    const fields = el('div', null, 'clipFields')
    const footer = el('div', null, 'clipFooter')
    host.append(stage, fields, footer)
    const chosen = select('clipSelect', choices, clip.index)
    const move = select('clipMoving', variants, clip.moving ?? '')
    const air = select('clipAir', variants, clip.airborne ?? '')
    const mode = select(
      'clipMode',
      [
        ['loop', tr('Loop|Повторять')],
        ['pingpong', tr('Out and back|Туда и обратно')],
        ['once', tr('Once|Один раз')],
        ['pose', tr('Hold pose|Одна поза')],
      ],
      clip.mode ?? 'loop',
    )
    const speed = el('input')
    Object.assign(speed, {
      id: 'clipSpeed',
      type: 'number',
      step: 'any',
      min: '.1',
      max: '4',
      inputMode: 'decimal',
      required: true,
      value: String(clip.speed ?? 1),
    })
    const face = el('input')
    Object.assign(face, { id: 'clipFace', type: 'checkbox', checked: clip.face ?? false })
    const rate = el('div', null, 'clipRate')
    rate.append(field(tr('Playback|Режим'), mode), field(tr('Speed ×|Скорость ×'), speed))
    const actions = el('div', null, 'clipRoles')
    actions.append(field(tr('Running|При беге'), move), field(tr('In the air|В воздухе'), air))
    const turn = el('label', null, 'clipTurn')
    turn.append(
      face,
      document.createTextNode(tr('Face the direction of travel|Поворачиваться по ходу движения')),
    )
    fields.append(field(tr('Default clip|Основной клип'), chosen), rate)
    if (player) fields.append(actions, turn)

    const tape = el('input')
    Object.assign(tape, {
      id: 'clipPosition',
      type: 'range',
      min: 0,
      max: 1,
      value: 0,
      step: 'any',
    })
    tape.setAttribute('aria-label', tr('Clip time|Время анимации'))
    const time = el('output')
    time.id = 'clipTime'
    time.setAttribute('aria-live', 'off')
    time.htmlFor.add('clipPosition')
    const stageToolbar = el('div', null, 'clipToolbar')
    const camera = action('clipRotate', tr('Turn|Ракурс'), () => {
      yaw = (yaw + Math.PI / 2) % (Math.PI * 2)
      draw()
    })
    const toggle = action('clipPlay', '', () => {
      if (!playing && mode.value === 'once' && timeNow >= duration()) cursor = timeNow = 0
      play(!playing)
    })
    stageToolbar.append(toggle, time, camera)
    const poses = el('div', null, 'clipTabs')
    poses.setAttribute('role', 'group')
    poses.setAttribute('aria-label', tr('Preview action|Проверить движение'))
    const start = action('clipStart', '', () => {
      if (mode.value === 'pose') return
      offset = cursor = timeNow
      play(false)
      labels()
    })
    const reset = action('clipZero', tr('Reset|Сначала'), () => {
      offset = cursor = timeNow = 0
      play(false)
      draw()
    })
    const setStart = el('div', null, 'clipOrigin')
    setStart.append(start, reset)
    const instruction = el(
      'p',
      tr(
        'Scrub to a frame, then use Set start. Hold pose keeps a single frame throughout play.|Выбери кадр на шкале и нажми «Задать старт». В режиме «Одна поза» кадр сохранится на всю игру.',
      ),
      'note',
    )
    fields.append(setStart, instruction)
    const details = el('p', null, 'clipDetails')
    details.append(
      el('strong', file.name),
      el(
        'span',
        [
          tr('Clips |Клипы ') + info.clips.length,
          tr('Joints |Суставы ') + info.joints,
          tr('Triangles |Треугольники ') + info.triangles,
        ].join(' · '),
      ),
    )
    const download = action('clipDownload', tr('Save GLB|Скачать GLB'), () =>
      save(assetBytes(file), file.name, 'model/gltf-binary'),
    )
    fields.append(details, download)

    let active = 'idle',
      frame,
      last = 0,
      disposed = false
    let timeNow = clip.offset ?? 0,
      offset = timeNow,
      yaw = 0
    let playing = mode.value !== 'pose' && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const selected = () =>
      +(active === 'air' && air.value !== ''
        ? air.value
        : active === 'run' && move.value !== ''
          ? move.value
          : chosen.value)
    const duration = () => info.clips[selected()].duration
    for (const [role, label] of [
      ['idle', 'Idle|Покой'],
      ['run', 'Run|Бег'],
      ['air', 'Air|Полёт'],
    ]) {
      const tab = action(
        'clipTab-' + role,
        tr(label),
        () => {
          active = role
          timeNow = 0
          refresh()
        },
        '',
      )
      tab.dataset.role = role
      poses.append(tab)
    }
    const scene = el('div', null, 'clipScene')
    scene.append(preview)
    stage.append(scene, tape, stageToolbar)
    if (player) stage.append(poses)
    function labels() {
      time.textContent = timeNow.toFixed(2) + ' / ' + seconds(duration())
      const startLabel = tr('Set start|Задать старт') + ' · ' + seconds(offset)
      if (start.textContent !== startLabel) start.textContent = startLabel
      if (toggle.getAttribute('aria-pressed') !== String(playing)) {
        toggle.textContent = tr(playing ? 'Pause|Пауза' : 'Play|Играть')
        toggle.setAttribute('aria-pressed', String(playing))
      }
      toggle.disabled = mode.value === 'pose' || duration() === 0
    }
    function draw() {
      if (disposed) return
      timeNow = Math.min(Math.max(0, timeNow), duration())
      tape.max = String(duration() || 1)
      tape.value = String(timeNow)
      tape.setAttribute('aria-valuetext', seconds(timeNow))
      viewer.draw(selected(), timeNow, yaw)
      labels()
    }
    // Keep an unfolded clock across pauses so an out-and-back clip
    // resumes in its current direction even on the return leg.
    let startedAt = 0,
      cursor = timeNow,
      origin = 0
    function step(stamp) {
      if (disposed) return
      if (!modal.open || !host.isConnected) {
        release?.()
        return
      }
      if (!playing) return
      if (stamp - last >= 1000 / 30) {
        const speedValue = Number.isFinite(speed.valueAsNumber)
          ? Math.min(4, Math.max(0.1, speed.valueAsNumber))
          : 1
        const elapsed = Math.max(0, Math.floor((stamp - startedAt) * 0.12))
        cursor = origin + (elapsed * speedValue) / 120
        const sample = clipFrame(
          info.clips,
          { index: selected(), mode: mode.value, offset: origin, speed: speedValue },
          elapsed,
        )
        timeNow = sample.seconds
        if (mode.value === 'once' && timeNow >= duration()) playing = false
        last = stamp
        draw()
      }
      if (playing) frame = requestAnimationFrame(step)
    }
    function play(value) {
      cancelAnimationFrame(frame)
      playing = value && mode.value !== 'pose' && duration() > 0
      startedAt = performance.now()
      origin = cursor
      last = 0
      if (playing) frame = requestAnimationFrame(step)
      labels()
    }
    function refresh() {
      const still = mode.value === 'pose'
      actions.hidden = turn.hidden = poses.hidden = still
      setStart.hidden = speed.parentElement.hidden = still
      rate.classList.toggle('clipStill', still)
      tape.disabled = duration() === 0
      if (still) active = 'idle'
      for (const tab of poses.children)
        tab.setAttribute('aria-pressed', String(tab.dataset.role === active))
      draw()
      cursor = timeNow
      play(playing)
    }
    tape.oninput = () => {
      play(false)
      cursor = timeNow = tape.valueAsNumber
      draw()
    }
    chosen.onchange = () => {
      active = 'idle'
      offset = timeNow = 0
      refresh()
    }
    move.onchange = () => {
      active = 'run'
      timeNow = 0
      refresh()
    }
    air.onchange = () => {
      active = 'air'
      timeNow = 0
      refresh()
    }
    speed.onchange = () => play(playing)
    mode.onchange = () => {
      if (mode.value === 'pose') {
        chosen.value = String(selected())
        playing = false
      }
      refresh()
    }
    function finish(data) {
      try {
        const result = assign
          ? assign(data)
          : api.changeArtwork(() =>
              doc.edit(n => {
                if (data) n.clip = data
                else delete n.clip
              }),
            )
        if (result) api.dirty()
        release?.()
        close()
      } catch (error) {
        issue(error)
      }
    }
    function saveClip() {
      if (mode.value === 'pose') {
        finish({ index: +chosen.value, mode: 'pose', offset: timeNow })
        return
      }
      if (!speed.reportValidity()) return
      finish({
        index: +chosen.value,
        mode: mode.value,
        speed: speed.valueAsNumber,
        offset,
        ...(player && move.value !== '' ? { moving: +move.value } : {}),
        ...(player && air.value !== '' ? { airborne: +air.value } : {}),
        ...(player && face.checked ? { face: true } : {}),
      })
    }
    if (!hero && settings)
      footer.append(
        action('clipOff', tr(assign ? 'Use still|Без движения' : 'Disable|Отключить'), () =>
          finish(null),
        ),
      )
    footer.append(
      action(
        'clipCancel',
        tr('Cancel|Отмена'),
        () => {
          release?.()
          close()
        },
        '',
      ),
      action(
        'clipApply',
        tr(hero ? 'Use as hero|Сделать героем' : 'Apply|Применить'),
        saveClip,
        'primary',
      ),
    )
    release = () => {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(frame)
      viewer.dispose()
      release = null
    }
    refresh()
    const heading = document.getElementById('modalHeading')
    heading.tabIndex = -1
    heading.focus({ preventScroll: true })
  }
}
