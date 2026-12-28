import { instantiate } from '@veyra-lang/veyra'
import { readFrame, readGame } from '@veyra-lang/engine/play'
import { createPainter } from '@veyra-lang/engine/paint'
import { readScene, ordered } from '../../../packages/engine/scene.mjs'
import { StageView } from '../../../packages/engine/view.mjs'
import {
  readProject,
  projectFormat,
  prefabLimits,
} from '../../../packages/engine/prefabs/index.mjs'
import { bindInputs } from '../inputs.mjs'
import { bindControls, startClock } from '../games/device.mjs'
import { icon } from '../icons.mjs'
import { library, unpackCopy } from '../library.mjs'
import { sendTake } from '../courses.mjs'

const $ = id => document.getElementById(id)
const text = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value
}
const games = __GAMES__
const args = location.hash.slice(1).split('/')
let ru = args.includes('ru') || (!args.includes('en') && navigator.language.startsWith('ru'))
try {
  const locale = localStorage.getItem('veyra-studio-lang')
  if (!args.includes('ru') && !args.includes('en') && locale) ru = locale === 'ru'
} catch {}
const tr = word => String(word).split('|')[+ru] ?? String(word).split('|')[0]
const lang = () => (ru ? 'ru' : 'en')
const strings = {
  orchard: [
    'Orchard run|Абрикосовый сад',
    '3D platformer|3D-платформер',
    'Change the height of the spring, or move an entire island. Rewind a missed jump and turn it into a test.|Поменяй силу трамплина или передвинь целый остров. Перемотай неудачный прыжок и преврати его в тест.',
    'Use A and D or the pad to run. Hold Space or Jump at the first gap. Take all three lights to the gate.|Беги на A и D или кнопками. Перед первой пропастью зажми пробел или «Прыжок». Собери три огонька и доберись до ворот.',
  ],
  tidepost: [
    'Tidepost|Морская почта',
    'Survival arcade|Аркада на выживание',
    'Deliver eight letters before the tide turns. Drag a reef into the shipping lane and see how one change affects the voyage.|Собери восемь писем и продержись минуту. Передвинь риф на пути катера и посмотри, как изменится рейс.',
  ],
  prism: [
    'Prism Foundry|Мастерская призм',
    'Optical puzzle|Задача со светом',
    'Aim three beams at the receivers. Place mirrors and splitters to design another puzzle from the same rules.|Направь три луча в приёмники. Переставь зеркала и делители, чтобы придумать свою задачу.',
  ],
  midnight: [
    'Night ferry|Ночной паром',
    'Side view|Вид сбоку',
    'Jump aboard a moving platform. Draw its path with keyframes and choose where the ferry waits.|Запрыгни на движущуюся платформу. Нарисуй её траекторию и выбери, где паром остановится.',
    'Move with A and D or the pad. Hold Jump while leaving the first ledge. Find the lights and the gate.|Беги на A и D или кнопками. Перед краем зажми пробел или «Прыжок». Собери огоньки и найди ворота.',
  ],
  crossing: [
    'Signal crossing|Сигнальная переправа',
    'Switches and doors|Кнопки и барьеры',
    'Wire a switch to a gate. Group objects into a reusable crossing and move the whole mechanism together.|Свяжи кнопку с воротами. Объедини детали перехода и передвинь весь механизм.',
    'Use WASD or the pad. Reach the switch before the barrier. Jump over the water.|Двигайся на WASD или кнопками. Нажми выключатель перед барьером. Перепрыгни через воду.',
  ],
  sparks: [
    'Five sparks|Пять искр',
    'First Veyra script|Первая программа',
    'A small board with one script. Add a sixth light, change the hit area or make your own rule for the last move.|Одна доска и один файл кода. Добавь шестой огонёк, измени размер кнопки или придумай условие последнего хода.',
  ],
}
const stamps = {
  orchard: [
    '#9edcd0',
    '<path fill="#573421" d="M22 13h5v27h-5z"/><path fill="#d45727" d="m7 19 6-10 14-4 12 8 3 12-10 7-14-2-9-5z"/><path fill="#ff8851" d="m7 19 6-10 14-4-7 11 2 15-11-6z"/><path fill="#235440" d="m4 41 16-6 23 3v10H4z"/><circle fill="#ffdf73" cx="30" cy="21" r="4"/>',
  ],
  tidepost: [
    '#25747d',
    '<path d="M4 35q8 6 20 1t20-3M4 42q8 6 20 1t20-3" stroke="#90d5db" fill="none" stroke-width="2"/><path d="M23 4 38 36 23 30 9 36Z" fill="#ffffec"/><circle cx="23" cy="21" r="5" fill="#e94c2b"/>',
  ],
  prism: [
    '#173a43',
    '<path d="M0 37H18V14H48" stroke="#ff9764" stroke-width="3" fill="none"/><path d="M35 48V14H16" stroke="#65f8da" stroke-width="3" fill="none"/><path d="M11 45 26 30M10 22 26 6M28 6 42 21" stroke="#fff4e0" stroke-width="4" fill="none"/>',
  ],
  midnight: [
    '#273358',
    '<circle cx="34" cy="12" r="7" fill="#fadb99"/><path d="M5 26H43L35 35H13Z" fill="#b05638"/><path d="M16 25V16H30V25" fill="#f1ca7e"/><path fill="#638be6" d="M1 38 22 34 47 39V48H1Z"/><path d="M2 41H21" stroke="#b3d3ee" stroke-width="2"/>',
  ],
  crossing: [
    '#ddd0ae',
    '<path fill="#234337" d="M10 43V7H38V43H32V13H16V43Z"/><path fill="#fcf1d6" d="M5 19H43V29H5Z"/><path fill="#dc4f2d" d="M7 29 14 19H22L15 29ZM24 29 31 19H39L32 29Z"/>',
  ],
  sparks: [
    '#72502e',
    '<path fill="#f4a938" d="M24 3 28 20 45 24 28 28 24 45 20 28 3 24 20 20Z"/><circle cx="24" cy="24" r="7" fill="#fff5a8"/>',
  ],
}
const viewport = $('view'),
  outer = viewport.parentElement,
  reduce = matchMedia('(prefers-reduced-motion: reduce)')
const problem = error => {
  running = false
  $('status').hidden = false
  text('status', String(error))
  update()
}
let game,
  vm,
  module,
  tick = 0,
  commands,
  best,
  stage,
  painter,
  canvas,
  controls
let linkedTick = null
let running = false,
  live = false,
  ended = false,
  dirty = false,
  delay = 0
const href = (stage, id) => (stage ? 'index.html' : 'play.html') + '#' + id + '/' + lang()
function writeLink() {
  const position = linkedTick === null ? '' : '/tick/' + linkedTick
  try {
    history.replaceState(null, '', '#' + game.id + '/' + lang() + position)
  } catch {}
}
function reset() {
  vm = instantiate(module)
  vm.call(game.stage ? 'start' : 'playReset')
  if (stage) stage.setup({ level: game.project, objects: ordered(game.project), vm })
  tick = 0
  ended = false
  dirty = true
  delay = 0
}
function call(word) {
  vm.exports.$fuel.value = 300000
  vm.call(game.stage ? 'advance' : 'playStep', word)
  tick++
  if (game.stage) ended = !!vm.exports.won.value
  else {
    const goal = game.project.outcome
    const code = goal && vm.exports[goal.read].value
    ended = !!goal && (goal.win === code || goal.lose === code)
  }
  dirty = true
}
function next() {
  if (ended) {
    if (live) {
      running = false
      update()
      return
    }
    if (++delay > game.hz * 1.7) {
      reset()
      update()
    }
    return
  }
  if (live) {
    if (tick >= 36000) {
      running = false
      update()
      return
    }
    const word = game.stage ? controls.mask : controls.read(true)
    commands[tick] = word
    call(word)
    if (tick === 1) $('take').hidden = false
    best = tick
  } else if (tick < game.max) call(commands[tick])
  else {
    running = false
    update()
  }
  if (ended) update()
}
// Keep the goal and counters outside the canvas. A player can rewind a
// live attempt to see when a pickup, collision or turn changed the result.
function showProgress() {
  const e = vm.exports
  if (game.stage) {
    text('objective', tr('Reach the gate|Доберись до ворот'))
    text('progress', tr('Lights |Огоньки ') + e.lights.value + '/' + e.required.value)
  } else if (game.id === 'tidepost') {
    text('objective', tr('Time left |До финиша ') + e.seconds.value + tr(' s| с'))
    text('progress', tr('Mail |Письма ') + e.mail.value + '/' + e.target.value)
    text('condition', tr('Hull |Корпус ') + e.hearts.value)
    text('charge', tr('Boost |Рывок ') + e.charge.value + '%')
  } else if (game.id === 'prism') {
    text('objective', tr('Match colours|Совмести цвета'))
    text('progress', tr('Receivers |Приёмники ') + e.locked.value + '/' + e.required.value)
    text('condition', tr('Turns |Ходы ') + e.moves.value)
  } else {
    text('objective', tr('Light every stud|Зажги все кнопки'))
    text('progress', tr('Lit |Горит ') + e.lit.value + '/' + e.playObjects.value)
  }
}
function draw() {
  if (!dirty || document.hidden || !game) return
  dirty = false
  const frame = stage ? null : readFrame(game.project, vm)
  if (stage) stage.render({ follow: false, time: tick / game.hz })
  else painter.draw(frame, { language: lang() })
  if (live) showProgress()
  const span = $('seek')
  span.max = String(Math.max(best, 1))
  span.value = String(tick)
  span.disabled = !best
  span.style.setProperty('--play', (tick / Math.max(1, best)) * 100 + '%')
  text('time', (tick / game.hz).toFixed(2) + tr(' s| с'))
  text('ticks', tr('Tick |Шаг ') + tick)
  if (ended) {
    const won = stage ? !!vm.exports.won.value : frame.result === 'won'
    text('state', tr(won ? 'Completed|Успех' : 'Try again|Ещё попытка'))
  }
}
function update() {
  if (!game) return
  const playing = live && running && !ended
  outer.dataset.live = String(playing)
  outer.dataset.running = String(running && !ended)
  outer.dataset.square = String(game.project.width === game.project.height && !game.stage)
  $('touch').hidden = !game.stage || !playing
  const pad = $('pad')
  outer.dataset.panel = game.stage ? 'stage' : pad.querySelector('button') ? 'controls' : 'pointer'
  pad.hidden = outer.dataset.panel !== 'controls' || !playing
  $('interact').hidden = live && running && !ended
  text('interact', tr(live ? 'New attempt|С начала' : 'Take control|Играть самому'))
  $('take').hidden = !live || tick === 0
  if (live) showProgress()
  $('mission').hidden = !live
  $('mission').dataset.game = game.id
  $('condition').hidden = game.id !== 'prism' && game.id !== 'tidepost'
  $('charge').hidden = game.id !== 'tidepost'
  viewport.setAttribute('aria-describedby', live ? 'mission hint' : 'hint')
  const copy = strings[game.id]
  text('name', tr(copy[0]))
  const atLink = !live && !running && linkedTick !== null
  const linkedHint =
    tr('Tick |Шаг ') +
    tick +
    tr(
      ended
        ? '. Press Enter to inspect this finish.|. Нажми Enter, чтобы разобрать финиш.'
        : '. Press Enter to take control from here.|. Нажми Enter, чтобы продолжить с этого момента.',
    )
  text('hint', atLink ? linkedHint : tr(live ? (copy[3] ?? game.project.instructions) : copy[2]))
  text(
    'state',
    tr(
      live
        ? running
          ? 'Your run|Моя попытка'
          : 'Paused|Пауза'
        : running
          ? 'Replay|Повтор'
          : 'Paused|Пауза',
    ),
  )
  $('pause').replaceChildren(icon(running ? 'pause' : 'play'))
  const title = tr(running ? 'Pause|Пауза' : 'Continue|Продолжить')
  $('pause').setAttribute('aria-label', title)
  $('pause').title = title
  $('edit').href = href(game.stage, game.id)
  $('blank2').href = href(false, 'empty')
  $('blank3').href = href(true, 'empty')
  $('make-map').href = href(true, 'chart')
  $('rollback').href = 'rollback.html#' + lang()
  $('manual').href =
    'https://veyra-lang.github.io/veyra/guide/' + (game.stage ? 'studio' : 'game-editor') + '.html'
  viewport.setAttribute('aria-label', tr(copy[0]))
  for (const b of $('examples').children)
    b.setAttribute('aria-pressed', String(b.dataset.key === game.id))
  dirty = true
}
function jump(value) {
  const limit = Math.min(best, Math.max(0, value))
  running = false
  if (limit < tick || ended) reset()
  while (tick < limit && !ended) call(commands[tick])
  controls.clear()
  update()
}
function bind() {
  controls?.dispose()
  const enabled = () => live && running && !ended && !$('projects').open
  if (stage) {
    controls = bindInputs($('touch'), { active: enabled, side: game.project.mode === '2d', ru })
  } else {
    controls = bindControls({
      project: game.project,
      painter,
      canvas,
      controls: $('pad'),
      tr,
      enabled,
      changed: () => {},
      rotate: false,
    })
  }
}
function choose(nextGame, position = null) {
  try {
    $('status').hidden = true
    controls?.dispose()
    controls = null
    painter?.dispose()
    painter = null
    stage?.dispose()
    stage = null
    viewport.replaceChildren()
    game = nextGame
    live = false
    linkedTick = null
    running = position === null && !reduce.matches
    best = game.max
    commands = new Int32Array(36000)
    let offset = 0
    for (const [code, n] of game.input) {
      commands.fill(code, offset, offset + n)
      offset += n
    }
    module = new WebAssembly.Module(Uint8Array.from(atob(game.wasm), s => s.charCodeAt(0)))
    if (game.stage) {
      stage = new StageView(viewport, {
        label: tr(strings[game.id][0]),
        quality: 2,
        onLost: () => {
          dirty = true
        },
      })
    } else {
      canvas = document.createElement('canvas')
      viewport.append(canvas)
      canvas.tabIndex = -1
      painter = createPainter(canvas, game.project, {
        language: lang(),
        letterbox: '#111b20',
        reducedMotion: reduce.matches,
      })
    }
    reset()
    bind()
    // Seek before the first draw. Do not silently clamp a profiler link to
    // a different frame, or start the clock while restoring its prefix.
    if (position !== null && /^\d{1,5}$/.test(position) && Number(position) <= best) {
      linkedTick = Number(position)
      jump(linkedTick)
    } else {
      if (position !== null) {
        $('status').hidden = false
        text(
          'status',
          tr('Use a whole tick from 0 to |Укажи целый номер шага от 0 до ') + best + '.',
        )
      }
      update()
    }
    draw()
    writeLink()
  } catch (error) {
    problem(error)
  }
}
function populate() {
  document.documentElement.lang = lang()
  $('locale').textContent = ru ? 'EN' : 'RU'
  $('locale').title = ru ? 'English' : 'Русский'
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = tr(el.dataset.t)
  for (const el of document.querySelectorAll('[data-title]')) {
    const name = tr(el.dataset.title)
    el.title = name
    el.setAttribute('aria-label', name)
  }
  $('again').replaceChildren(icon('reset'))
  $('examples').replaceChildren()
  for (const game of games) {
    const [bg, art] = stamps[game.id]
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'choice'
    b.dataset.key = game.id
    b.innerHTML =
      '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="' +
      bg +
      '"/>' +
      art +
      '</svg>'
    const block = document.createElement('span')
    for (const [i, tag] of ['strong', 'small'].entries()) {
      const line = document.createElement(tag)
      line.textContent = tr(strings[game.id][i])
      block.append(line)
    }
    b.append(block)
    b.onclick = () => choose(game)
    $('examples').append(b)
  }
}
$('locale').onclick = () => {
  ru = !ru
  try {
    localStorage.setItem('veyra-studio-lang', lang())
  } catch {}
  writeLink()
  populate()
  bind()
  update()
}
$('pause').onclick = () => {
  if (ended || tick >= 36000) {
    reset()
    if (live) best = 0
    running = true
  } else running = !running
  controls.clear()
  update()
}
$('again').onclick = () => choose(game)
function takeControl() {
  // At the last tick the recording is already complete. Let the player
  // inspect that exact finish before starting a new attempt.
  if (live || (ended && linkedTick === null)) reset()
  live = true
  best = tick
  running = !ended
  controls.clear()
  update()
  viewport.focus({ preventScroll: true })
  const bounds = outer.getBoundingClientRect()
  if ($('playback').getBoundingClientRect().bottom > innerHeight || bounds.top < 0)
    outer.scrollIntoView({ block: 'start' })
}
$('interact').onclick = takeControl
$('seek').oninput = e => {
  jump(+e.target.value)
  if (linkedTick !== null && !live) linkedTick = tick
}
$('seek').onchange = () => {
  if (linkedTick !== null && !live) writeLink()
}
$('take').onclick = () => {
  try {
    const token = sendTake(game.id, commands.subarray(0, tick))
    location.assign(href(game.stage, game.id) + '/run/' + token)
  } catch (error) {
    problem(error)
  }
}
const stores = ['stage', 'game'].map(kind => library(kind))
$('recent').onclick = async () => {
  running = false
  controls.clear()
  update()
  const list = $('saved')
  list.replaceChildren()
  $('projects').showModal()
  try {
    const db = await Promise.all(stores)
    const files = (await Promise.all(db.map(store => store.list())))
      .flat()
      .sort((a, b) => b.time - a.time)
    for (const file of files) {
      const a = document.createElement('a')
      a.href = href(file.kind === 'stage', 'draft/' + file.id)
      const title = document.createElement('strong')
      title.textContent = tr(file.name)
      const detail = document.createElement('small')
      detail.textContent =
        tr(file.kind === 'stage' ? 'Stage|Сцена' : 'Board|Поле') +
        ' · ' +
        new Date(file.time).toLocaleString(lang()) +
        ' · ' +
        file.id.slice(0, 6) +
        (file.draft ? tr(' · code draft| · черновик кода') : '')
      a.append(title, detail)
      list.append(a)
    }
    if (!files.length)
      list.textContent = tr(
        'Your first edit will appear here. Download a copy to move it to another device.|Здесь появится твой первый проект. Чтобы перенести его на другое устройство, скачай копию.',
      )
  } catch (error) {
    list.textContent = String(error)
  }
}
$('close').onclick = () => $('projects').close()
$('open').onclick = () => $('pick').click()
$('pick').onchange = async e => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    if (file.size > prefabLimits.projectBytes)
      throw Error(tr('Choose a project under 8 MiB.|Выбери проект до 8 МиБ.'))
    const { data, draft } = unpackCopy(JSON.parse(await file.text()))
    if (data.format === 'veyra.scene.1' && file.size > prefabLimits.fileBytes)
      throw Error(tr('Choose a scene under 6 MiB.|Выбери сцену до 6 МиБ.'))
    const linked = data.format === projectFormat
    const stage = data.format === 'veyra.scene.1' || linked
    if (!stage && data.format !== 'veyra.game.1')
      throw Error(
        tr(
          'Open a scene or game JSON file. Import recordings inside the editor.|Открой JSON сцены или игры. Записи открываются в редакторе.',
        ),
      )
    const project = linked ? readProject(data) : stage ? readScene(data) : readGame(data)
    const shelf = await stores[stage ? 0 : 1]
    shelf.activate()
    shelf.save(project, draft)
    if (!(await shelf.flush()))
      throw Error(
        tr(
          'Unable to store this file. Open it in the editor directly.|Хранилище недоступно. Открой файл в редакторе.',
        ),
      )
    location.assign(href(stage, 'draft/' + shelf.id))
  } catch (error) {
    problem(error)
  }
}
document.addEventListener('keydown', e => {
  if (
    linkedTick !== null &&
    !live &&
    !running &&
    !e.repeat &&
    !e.defaultPrevented &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey &&
    !$('projects').open &&
    (e.target === document.body || viewport.contains(e.target))
  ) {
    // The window input listener sees the same first movement key. Controls
    // such as the scrubber keep their normal keyboard behaviour.
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault()
      takeControl()
      return
    }
    const movement = game.stage
      ? /^(?:Key[WASD]|Arrow(?:Left|Right|Up|Down)|Space)$/.test(e.code)
      : game.project.actions.some(a => a.keys.includes(e.code)) && !e.code.startsWith('Shift')
    if (movement && !ended) takeControl()
  }
  if (e.code === 'Escape' && !$('projects').open && running) {
    running = false
    controls.clear()
    update()
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && live) {
    running = false
    controls.clear()
    update()
  }
})
new ResizeObserver(() => {
  dirty = true
}).observe(viewport)
function openLink(parts) {
  const [id, locale, action, number] = parts
  if (locale === 'en' || locale === 'ru') ru = locale === 'ru'
  const selected = games.find(sample => sample.id === id)
  const valid = selected && parts.length === 4 && ['ru', 'en'].includes(locale)
  populate()
  choose(selected ?? games[0], action === 'tick' ? (valid ? number : '') : null)
  // All six projects fit in the selector. Keep the viewport steady on
  // launch so narrow screens start at the header and language switch.
}
openLink(args)
window.addEventListener('hashchange', () => openLink(location.hash.slice(1).split('/')))
startClock({
  active: () => running && !document.hidden,
  frequency: () => game.hz,
  step: next,
  render: draw,
  error: problem,
})
