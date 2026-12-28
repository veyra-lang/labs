import { instantiate } from '@veyra-lang/veyra'
import { readGame, readFrame, gameLimits } from '@veyra-lang/engine/play'
import { createPainter } from '@veyra-lang/engine/paint'
import { bindControls, startClock, updateMeters, portrait } from './device.mjs'

const $ = id => document.getElementById(id)
const ru = navigator.language.startsWith('ru')
const tr = word => String(word).split('|')[+ru] ?? String(word).split('|')[0]
document.documentElement.lang = ru ? 'ru' : 'en'
let mode = 'ready'
function failure(error) {
  mode = 'error'
  $('shade').hidden = false
  $('pause').hidden = $('play').hidden = $('restart').hidden = true
  $('heading').textContent = tr('Stopped|Игра остановлена')
  $('goal').textContent = String(error)
  $('goal').setAttribute('role', 'alert')
  $('instructions').textContent = ''
}
function start() {
  const data = JSON.parse($('data').textContent)
  const project = readGame(data.scene)
  const module = new WebAssembly.Module(Uint8Array.from(atob(data.wasm), s => s.charCodeAt(0)))
  const canvas = $('screen')
  const lang = ru ? 'ru' : 'en'
  const title = tr(project.name)
  document.title = $('name').textContent = title
  canvas.setAttribute('aria-label', title)
  const painter = createPainter(canvas, project, {
    language: lang,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  })
  const inputs = bindControls({
    canvas,
    project,
    painter,
    controls: $('controls'),
    tr,
    enabled: () => mode === 'run',
  })
  $('pause').textContent = tr('Pause|Пауза')
  $('restart').textContent = tr('Restart|Сначала')
  let vm,
    dirty = true
  function call(name, ...args) {
    vm.exports.$fuel.value = gameLimits.budget
    vm.call(name, ...args)
  }
  function reset() {
    vm = instantiate(module)
    call('playReset')
    dirty = true
  }
  function status(next, frame) {
    mode = next
    const running = mode === 'run',
      paused = mode === 'paused'
    $('shade').hidden = running
    $('pause').hidden = !running
    $('restart').hidden = !paused
    $('heading').textContent =
      mode === 'won'
        ? tr('You won|Победа')
        : mode === 'lost'
          ? tr('Try again|Ещё попытка')
          : paused
            ? tr('Paused|Пауза')
            : title
    $('goal').textContent = tr(project.goal)
    $('instructions').textContent = frame
      ? frame.values.map(v => tr(v.label) + ' ' + v.value.toFixed(v.digits)).join(' · ')
      : tr(project.instructions)
    $('play').textContent = paused
      ? tr('Resume|Продолжить')
      : mode === 'ready'
        ? tr('Play|Играть')
        : tr('Play again|Ещё раз')
    inputs.clear()
    dirty = true
    if (running) canvas.focus({ preventScroll: true })
    else $('play').focus({ preventScroll: true })
  }
  function step() {
    call('playStep', inputs.read(true))
    dirty = true
    if (project.outcome) {
      const o = project.outcome,
        code = vm.exports[o.read].value
      if (code === o.win || code === o.lose) {
        const final = readFrame(project, vm)
        status(final.result, final)
      }
    }
  }
  function render() {
    if (!dirty || mode === 'error') return
    const frame = readFrame(project, vm)
    painter.draw(frame, { rotate: portrait(project, canvas) })
    updateMeters($('meters'), frame.values, tr)
    dirty = false
  }
  const clock = startClock({
    step,
    render,
    frequency: () => project.hz,
    active: () => mode === 'run' && !document.hidden,
    error: failure,
  })
  function run(again) {
    try {
      if (again) reset()
      clock.reset()
      status('run')
    } catch (error) {
      failure(error)
    }
  }
  $('play').onclick = () => run(mode !== 'paused' && mode !== 'ready')
  $('restart').onclick = () => run(true)
  $('pause').onclick = () => status('paused')
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'run') status('paused')
  })
  window.addEventListener('keydown', e => {
    if (e.code === 'Escape' && mode === 'run') status('paused')
  })
  new ResizeObserver(() => {
    dirty = true
  }).observe(canvas)
  reset()
  status('ready')
  render()
}
try {
  start()
} catch (error) {
  failure(error)
}
