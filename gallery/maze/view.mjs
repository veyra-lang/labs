import { camera } from './camera.mjs'
import { centre } from './architecture.mjs'
import { mapPage } from './notebook.mjs'
import { pad, saveCanvas } from '../paint.mjs'

const quarter = Math.PI / 2
const shortest = angle => Math.atan2(Math.sin(angle), Math.cos(angle))
const axis = (a, b, k) => a + (b - a) * k
const icons = {
  0: 'M12 21V4 M4 12L12 4L20 12',
  1: 'M3 19V15Q3 10 8 10H20M14 4L20 10L14 16',
  2: 'M20 20V10A7 7 0 0 0 6 10V19M1 14L6 19L11 14',
  3: 'M21 19V15Q21 10 16 10H4M10 4L4 10L10 16',
  mark: 'M17 3L21 7L8 20L3 21L4 16ZM14 6L18 10M4 16L8 20',
  map: 'M2 5L9 2L15 5L22 2V19L15 22L9 19L2 22ZM9 2V19M15 5V22',
  guide: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M16 7L14 14L7 17L10 10Z',
  close: 'M4 4L20 20M20 4L4 20',
}
const glyph = name =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[name] +
  '"/></svg>'
const tape =
  '<svg viewBox="0 0 36 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="1" width="34" height="22" rx="2"/><circle cx="10" cy="12" r="4"/><circle cx="26" cy="12" r="4"/><path d="M7 5H29M12 17H24"/></svg>'

export default async function make(app) {
  const { a, e, get, tr, $, extra, c, keys } = app
  document.body.classList.add('maze')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const labels = app.labels(
    ['Вперёд', 'Направо', 'Разворот', 'Налево'],
    ['Forward', 'Right', 'Turn back', 'Left'],
  )
  const directions = app.labels(['С', 'В', 'Ю', 'З'], ['N', 'E', 'S', 'W'])
  const action = (id, key, label) =>
    '<button type="button" id="' +
    id +
    '" aria-label="' +
    label +
    '" title="' +
    label +
    '">' +
    glyph(key) +
    '<span>' +
    label +
    '</span></button>'
  const actions = ['advance', 'rightTurn', 'turnBack', 'leftTurn']
  const movement = [3, 0, 1, 2].map(n => action(actions[n], n, labels[n])).join('')
  app.markup(
    extra,
    tr => `
    <div id="camcorder">
      <div id="camTop">
        <button id="vhs" aria-description="${tr('Помехи видеокассеты', 'Tape distortion')}"><i></i><b>REC</b> <time id="filmTime">00:00:00</time></button>
        <div id="tapes" role="img" aria-label="${tr('Найдено кассет', 'Tapes found')}">
          ${[1, 2, 3].map(n => '<i>' + tape + '</i>').join('')}<b id="tally"></b>
        </div>
      </div>
      <div id="lensNotches"></div>
      <div id="objective"></div>
      <div id="chalkTag" hidden></div>
      <div id="navigation">
        <div id="direction" role="status" aria-live="polite"></div>
        <div id="transport">
          <div id="moveCluster">${movement}</div>
          <div id="toolCluster">
            ${action('chalk', 'mark', tr('Метка', 'Mark'))}
            ${action('floorPlan', 'map', tr('План', 'Map'))}
            ${action('guide', 'guide', tr('Путь', 'Route'))}
          </div>
        </div>
      </div>
      <div id="deckCode"><b>SP</b><span id="levelNo"></span></div>
      <div id="compass"></div>
    </div>
    <div id="evacuation" hidden>
      <span id="logNumber"></span>
      <h1>${tr('Лифт поднялся', 'Back upstairs')}</h1>
      <p>${tr('Все три кассеты у тебя. Этаж остался внизу.', 'All three tapes recovered. The floor is behind you.')}</p>
      <dl id="reading"></dl>
      <button id="nextFloor">${tr('Другой этаж', 'Another floor')}</button>
      <button id="savePlan">${tr('Сохранить план', 'Save floor plan')} ↓</button>
    </div>
    <dialog id="notebook" aria-labelledby="planTitle">
      <div class="paperHead">
        <strong id="planTitle">${tr('Записная книжка', 'Field notebook')}</strong>
        <button id="closeMap" aria-label="${tr('Закрыть', 'Close')}">${glyph('close')}</button>
      </div>
      <div id="paperBody">
        <div id="myMap"></div>
        <div id="mapInstructions">
          <p id="mapProgress"></p>
          <div class="mapActions">
            <button id="resumeWalk">${tr('Вернуться', 'Keep walking')}</button>
            <button id="editFloor">${tr('Другой этаж', 'Change floor')}</button>
          </div>
          <details id="planGuide"><summary>${tr('Обозначения и управление', 'Map and controls')}</summary>
          <p>${tr('Ищи кассеты под лампами. После каждой находки проходы сдвигаются. Красная стрелка на полу укажет, куда ты смотрел, когда оставил метку.', 'Look for tapes under lamps. Each one shifts the corridors. A chalk arrow on the floor remembers which way you faced when you drew it.')}</p>
          <p>${tr('Касайся центра для шага, краёв для поворота. Кнопка «Путь» подсветит следующий шаг.', 'Tap the centre to walk or either side to turn. Route lights up one step at a time.')}</p>
          </details>
        </div>
      </div>
      <div id="newPlan" hidden>
        <label>${tr('Код этажа', 'Floor code')}<input id="floorCode" type="text" inputmode="numeric" pattern="[0-9]{1,4}" maxlength="4" autocomplete="off"></label>
        <label>${tr('Размер', 'Size')}<select id="floorSize"><option value="8">${tr('Корпус', 'Wing')} · 8 × 8</option><option value="16">${tr('Комплекс', 'Complex')} · 16 × 16</option></select></label>
        <p>${tr('Один и тот же код и размер дают один и тот же этаж. Новая запись сотрёт текущие метки.', 'The same size and code give you the same floor. Starting a new tape clears your current marks.')}</p>
        <button id="enterFloor">${tr('Войти', 'Enter floor')}</button>
      </div>
    </dialog>
  `,
  )
  const menu = $('notebook'),
    cam = $('camcorder'),
    drive = actions.map($)
  app.localize(() => {
    for (const [i, button] of drive.entries()) {
      button.title = labels[i]
      button.setAttribute('aria-label', labels[i])
      button.querySelector('span').textContent = labels[i]
    }
  })
  const hud = $('direction'),
    arrows = ['↑', '→', '↶', '←']
  const lens = camera(app)
  let code = 1987,
    size = 8,
    vhs = !reduced,
    route = false,
    paused = false,
    drag = null
  let motion = null,
    trouble = 0,
    time = 0,
    clock = '',
    recording = false,
    tilt = 0,
    notice = '',
    expiry = 0
  let lastFrame = -1,
    dirty = true,
    repeat = 0,
    assists = 0
  let pose = { x: 0, z: 0, yaw: 0 }
  const current = () => {
    const [x, z] = centre(get('here'), get('size'))
    return { x, z, yaw: get('facing') * quarter }
  }
  const timestamp = () =>
    [Math.floor(time / 3600), Math.floor(time / 60) % 60, Math.floor(time) % 60]
      .map(n => pad(n))
      .join(':')
  function tell(text, seconds = 1.8) {
    notice = text
    expiry = seconds
    direction()
  }
  function direction() {
    const n = get('found')
    let text
    if (notice && expiry > 0) text = notice
    else if (route) {
      const h = e.hint()
      text =
        h >= 0
          ? arrows[h] +
            '  ' +
            labels[h] +
            '   ·   ' +
            tr(n < 3 ? 'до кассеты ' : 'до лифта ', n < 3 ? 'tape ' : 'lift ') +
            get('remaining')
          : tr('Лифт открыт', 'Lift open')
    } else if (!e.passage(0)) {
      text = tr('Стена. Повернись или открой план.', 'A wall. Turn or check your map.')
    } else if (get('steps') < 2)
      text = tr('Нажми ↑, чтобы идти к свету.', 'Press ↑ to walk towards the light.')
    else if (get('steps') < 5)
      text = tr('Оставь метку перед поворотом.', 'Leave a mark before you turn.')
    else text = tr('Заблудился? Нажми «Путь».', 'Lost? Switch on Route.')
    hud.textContent = text
  }
  function sync() {
    const n = get('found'),
      mark = a['cell.note'][get('here')]
    const complete = get('won') && !motion
    const moving = !!motion
    cam.hidden = !!complete
    $('evacuation').hidden = !complete
    if (complete) {
      $('logNumber').textContent =
        tr('ЗАПИСЬ', 'TAPE') + '  ' + pad(code, 4) + '   /   ' + timestamp()
      const stats = [
        [tr('Шаги', 'Steps'), get('steps')],
        [tr('Комнаты', 'Rooms'), get('explored') + ' / ' + get('rooms')],
        [tr('Метки', 'Marks'), get('serial')],
        [tr('Шаги с подсказкой', 'Guided steps'), assists],
      ]
      $('reading').innerHTML = stats
        .map(([label, value]) => '<dt>' + label + '</dt><dd>' + value + '</dd>')
        .join('')
      return
    }
    $('vhs').setAttribute('aria-pressed', String(vhs))
    $('vhs').title = vhs
      ? tr('Убрать помехи', 'Clean image')
      : tr('Включить помехи', 'Enable tape effect')
    $('tally').textContent = n + ' / 3'
    $('tapes').setAttribute('aria-label', tr('Найдено кассет ', 'Tapes found ') + n + ' / 3')
    for (const [i, t] of [...$('tapes').querySelectorAll('i')].entries())
      t.classList.toggle('filled', !!(get('taken') & (1 << i)))
    $('objective').textContent =
      n === 3
        ? tr('Вернись к лифту', 'Return to the lift')
        : n
          ? tr('Найди остальные кассеты', 'Recover the remaining tapes')
          : tr('Собери три кассеты и вернись к лифту', 'Find three tapes and return to the lift')
    $('levelNo').textContent = tr('ЭТАЖ −1', 'FLOOR −1') + '  /  ' + pad(code, 4)
    $('compass').textContent =
      directions[get('facing')] +
      '   ' +
      String.fromCharCode(65 + (get('here') % size)) +
      pad(Math.floor(get('here') / size) + 1)
    $('chalkTag').hidden = !mark || moving
    if (mark)
      $('chalkTag').textContent =
        tr('МЕТКА ', 'MARK ') + pad(mark) + ' · ' + directions[a['cell.facing'][get('here')]]
    $('chalk').querySelector('span').textContent = mark
      ? tr('Стереть', 'Erase')
      : tr('Метка', 'Mark')
    $('chalk').setAttribute('aria-label', $('chalk').querySelector('span').textContent)
    $('chalk').title = $('chalk').querySelector('span').textContent
    $('chalk').disabled = moving
    $('chalk').setAttribute('aria-pressed', String(!!mark))
    $('guide').setAttribute('aria-pressed', String(route))
    const h = e.hint()
    for (const [i, button] of drive.entries()) {
      button.disabled = moving || (i === 0 && !e.passage(0))
      button.classList.toggle('open', !!e.passage(i))
      button.classList.toggle('suggested', route && h === i)
    }
    c.style.cursor = moving ? 'progress' : e.passage(0) ? 'pointer' : 'default'
    $('floorPlan').disabled = moving
    cam.dataset.moving = String(moving)
    direction()
    dirty = true
  }
  function reset() {
    if (menu.open) menu.close()
    e.start(code, size)
    time = 0
    recording = false
    clock = ''
    motion = null
    notice = ''
    drag = null
    expiry = 0
    tilt = 0
    trouble = 0
    route = false
    assists = 0
    repeat = 0
    pose = current()
    lens.rebuild()
    sync()
  }
  function act(d) {
    if (motion || paused || menu.open || get('won')) return
    const from = current(),
      step = e.step(d)
    if (!step) {
      trouble = 0.24
      tell(tr('Здесь стена. Повернись.', 'Wall ahead. Turn to find a passage.'), 1)
      return
    }
    if (route && d === 0) assists++
    recording = true
    tilt = 0
    notice = ''
    expiry = 0
    const to = current()
    to.yaw = from.yaw + (d === 3 ? -1 : d) * quarter
    const duration = reduced
      ? 0.08
      : step === 3
        ? 0.74
        : step === 2
          ? 0.52
          : d === 2
            ? 0.37
            : d === 0
              ? 0.285
              : 0.235
    motion = { from, to, duration, age: 0, step, d, rebuilt: false }
    repeat = 0.36
    sync()
  }
  function finishMove() {
    const { step } = motion
    motion = null
    pose = current()
    if (step === 2) {
      tell(
        get('found') === 3
          ? tr('Все кассеты у тебя. Найди лифт.', 'All tapes found. Find the lift.')
          : tr('Коридоры сдвинулись. Изменено проходов — ', 'Floor shifted. Changed passages • ') +
              get('changed'),
        2.7,
      )
    } else if (step === 3) {
      pose.yaw = Math.PI
      lens.rebuild(true)
    }
    sync()
  }
  function mark() {
    if (motion || paused || menu.open || get('won')) return
    const n = e.mark()
    lens.ink()
    tilt = n && !reduced ? 1.32 : 0
    tell(
      n
        ? tr('Метка ', 'Mark ') + pad(n) + ' · ' + directions[get('facing')]
        : tr('Метка стёрта', 'Mark erased'),
    )
    sync()
  }
  function guide() {
    route = !route
    notice = ''
    expiry = 0
    sync()
  }
  function map() {
    if (motion || menu.open || paused) return
    $('myMap').replaceChildren(mapPage(app))
    $('mapProgress').textContent =
      tr('Открыто комнат ', 'Rooms seen ') +
      get('explored') +
      ' / ' +
      get('rooms') +
      ' · ' +
      tr('Шагов ', 'Steps ') +
      get('steps')
    $('paperBody').hidden = false
    $('newPlan').hidden = true
    $('planTitle').textContent = tr('Записная книжка', 'Field notebook')
    $('planGuide').open = innerWidth > 695 || innerHeight > 740
    menu.showModal()
  }
  function configure() {
    $('paperBody').hidden = true
    $('newPlan').hidden = false
    $('floorSize').value = size
    $('floorCode').value = pad((code * 173 + 907) % 10000, 4)
    $('planTitle').textContent = tr('Другая запись', 'Another tape')
    if (!menu.open) menu.showModal()
    $('enterFloor').disabled = false
  }
  function enter() {
    const text = $('floorCode').value
    if (!/^[0-9]{1,4}$/.test(text)) return
    code = Number(text)
    size = Number($('floorSize').value)
    reset()
  }
  drive.forEach((b, i) => (b.onclick = () => act(i)))
  $('floorPlan').onclick = map
  $('chalk').onclick = mark
  $('guide').onclick = guide
  $('vhs').onclick = () => {
    vhs = !vhs
    sync()
  }
  $('nextFloor').onclick = $('editFloor').onclick = configure
  $('closeMap').onclick = $('resumeWalk').onclick = () => menu.close()
  $('enterFloor').onclick = enter
  $('floorCode').oninput = () => {
    $('enterFloor').disabled = !/^[0-9]{1,4}$/.test($('floorCode').value)
  }
  $('savePlan').onclick = () => saveCanvas(mapPage(app), 'floor-' + pad(code, 4))
  const codes = {
    ArrowUp: 0,
    KeyW: 0,
    ArrowRight: 1,
    KeyD: 1,
    ArrowDown: 2,
    KeyS: 2,
    ArrowLeft: 3,
    KeyA: 3,
  }
  window.addEventListener(
    'keydown',
    ev => {
      if (!menu.open) return
      if (ev.code === 'Enter' && ev.target === $('floorCode')) enter()
      ev.stopImmediatePropagation()
    },
    true,
  )
  function key(k, ev) {
    if (paused || menu.open || get('won')) return
    if (k in codes) act(codes[k])
    if (k === 'KeyM' || (k === 'Space' && !ev.target.closest('button'))) mark()
    if (k === 'KeyP') map()
    if (k === 'KeyH') guide()
    if (k === 'KeyV') $('vhs').click()
  }
  function update(dt) {
    if (paused || menu.open || (get('won') && !motion)) return
    if (recording) time += dt
    const stamp = timestamp()
    if (clock !== stamp) {
      clock = stamp
      $('filmTime').textContent = clock
    }
    if (expiry > 0) {
      expiry -= dt
      if (expiry <= 0) direction()
    }
    repeat = Math.max(0, repeat - dt)
    if (tilt > 0 || trouble > 0) {
      trouble = Math.max(0, trouble - dt)
      tilt = Math.max(0, tilt - dt)
      dirty = true
    }
    if (!motion) {
      if (!repeat && e.passage(0) && (keys.has('KeyW') || keys.has('ArrowUp'))) act(0)
      return
    }
    const m = motion
    m.age += dt
    const u = Math.min(1, m.age / m.duration),
      t = u * u * (3 - 2 * u)
    pose = {
      x: axis(m.from.x, m.to.x, t),
      z: axis(m.from.z, m.to.z, t),
      yaw: axis(m.from.yaw, m.to.yaw, t),
    }
    if (m.step === 2 && !m.rebuilt && u >= 0.61) {
      lens.rebuild()
      m.rebuilt = true
    }
    if (m.step === 3) pose.yaw += shortest(Math.PI - m.from.yaw) * t
    if (u >= 1) finishMove()
    dirty = true
  }
  function draw(now) {
    if (!dirty && (!vhs || reduced || menu.open || now - lastFrame < 1 / 24 || get('won'))) return
    lastFrame = now
    dirty = false
    const u = motion ? Math.min(1, motion.age / motion.duration) : 0
    const arc = reduced ? 0 : Math.sin(u * Math.PI)
    const dip = tilt ? Math.sin((tilt / 1.32) * Math.PI) ** 0.72 : 0
    const shift = motion?.step === 2 ? arc : 0
    const t = reduced ? 0 : now
    lens.draw({
      ...pose,
      yaw:
        pose.yaw +
        (reduced ? 0 : Math.sin(t * 0.72) * 0.007) +
        trouble * 0.064 * Math.sin(trouble * 42),
      height: 1.52 - arc * 0.045 + Math.sin(t * 1.14) * 0.008,
      pitch: -0.027 + 0.005 * Math.cos(t * 0.83) - dip * 0.77,
      roll:
        Math.sin(t * 1.49) * 0.0036 +
        arc * (motion?.d === 1 ? -0.024 : motion?.d === 3 ? 0.024 : 0.008),
      time: t,
      shift: vhs ? shift : 0,
      fade: motion?.step === 3 ? arc * 0.37 : 0,
      vhs,
    })
  }
  const segment = p => (p.x < app.w * 0.29 ? 3 : p.x > app.w * 0.71 ? 1 : 0)
  function move(p) {
    if (motion || paused || get('won')) return
    const d = segment(p)
    c.style.cursor =
      d === 3 ? 'w-resize' : d === 1 ? 'e-resize' : e.passage(0) ? 'pointer' : 'default'
  }
  function release(p) {
    if (!drag || p.id !== drag.id) return
    const dx = p.x - drag.x,
      dy = p.y - drag.y
    const distance = Math.hypot(dx, dy) * app.scale
    drag = null
    if (p.x < 0 || p.y < 0 || p.x > app.w || p.y > app.h) return
    const d =
      distance < 24 ? segment(p) : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0
    act(d)
  }
  function pause(on) {
    paused = on
    cam.inert = on
    $('evacuation').inert = on
    drag = null
    dirty = true
  }
  reset()
  return {
    language() {
      notice = ''
      expiry = 0
      lens.language()
      sync()
    },
    draw,
    update,
    reset,
    key,
    pause,
    resize() {
      lens.resize()
      dirty = true
    },
    press(p) {
      if (!motion && !menu.open && !get('won') && p.button === 0) drag = p
    },
    move,
    release,
  }
}
