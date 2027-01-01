import { createAudio } from '@veyra-lang/engine/audio'
import { instantiate } from '@veyra-lang/veyra'
import { readGame, readFrame, gameLimits } from '@veyra-lang/engine/play'
import { createPainter } from '@veyra-lang/engine/paint'
import { bindControls, startClock, updateMeters, portrait } from './device.mjs'

const $ = id => document.getElementById(id)
// A saved project can contain a secondary caption. Preserve the source data.
const tr = word => String(word).split('|', 1)[0]
let mode = 'ready'
function failure(error) {
  mode = 'error'
  $('shade').hidden = false
  $('pause').hidden = $('play').hidden = $('restart').hidden = true
  $('heading').textContent = 'Stopped'
  $('goal').textContent = String(error)
  $('goal').setAttribute('role', 'alert')
  $('instructions').textContent = ''
}
function start() {
  const data = JSON.parse($('data').textContent)
  const project = readGame(data.scene)
  const audio = project.sounds ? createAudio(project) : null
  let muted = false
  if (audio) {
    $('mute').hidden = false
    $('mute').onclick = () => {
      muted = !muted
      if (muted) audio.pause()
      else if (mode === 'run') void audio.resume()
      $('mute').textContent = muted ? 'Unmute' : 'Mute'
    }
  }
  const module = new WebAssembly.Module(Uint8Array.from(atob(data.wasm), s => s.charCodeAt(0)))
  const canvas = $('screen')
  const title = tr(project.name)
  document.title = $('name').textContent = title
  canvas.setAttribute('aria-label', title)
  const painter = createPainter(canvas, project, {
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
  $('pause').textContent = 'Pause'
  $('restart').textContent = 'Restart'
  let vm,
    dirty = true
  function call(name, ...args) {
    vm.exports.$fuel.value = gameLimits.budget
    vm.call(name, ...args)
  }
  function reset() {
    vm = instantiate(module)
    call('playReset')
    audio?.sync(vm)
    dirty = true
  }
  function status(next, frame) {
    mode = next
    const running = mode === 'run',
      paused = mode === 'paused'
    if (paused) audio?.pause()
    $('shade').hidden = running
    $('pause').hidden = !running
    $('restart').hidden = !paused
    $('heading').textContent =
      mode === 'won' ? 'You won' : mode === 'lost' ? 'Try again' : paused ? 'Paused' : title
    $('goal').textContent = tr(project.goal)
    $('instructions').textContent = frame
      ? frame.values.map(v => tr(v.label) + ' ' + v.value.toFixed(v.digits)).join(' · ')
      : tr(project.instructions)
    $('play').textContent = paused ? 'Resume' : mode === 'ready' ? 'Play' : 'Play again'
    inputs.clear()
    dirty = true
    if (running) canvas.focus({ preventScroll: true })
    else $('play').focus({ preventScroll: true })
  }
  function step() {
    call('playStep', inputs.read(true))
    audio?.step(vm)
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
      if (!muted) void audio?.resume()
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
