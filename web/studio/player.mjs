import { createAudio } from '@veyra-lang/engine/audio'
import { instantiate } from '@veyra-lang/veyra'
import { ordered, readScene } from '@veyra-lang/engine/scene'
import { StageView } from '@veyra-lang/engine/view'
import { bindInputs, gameClock } from './inputs.mjs'

const $ = id => document.getElementById(id)
const data = JSON.parse($('data').textContent)
const level = readScene(data.scene)
const audio = level.sounds ? createAudio(level) : null
let muted = false
if (audio) {
  const unlock = () => {
    if (!muted && !audio.enabled) void audio.resume()
  }
  $('mute').hidden = false
  $('mute').onclick = () => {
    muted = !muted
    if (muted) audio.pause()
    else unlock()
    $('mute').textContent = muted ? 'Unmute' : 'Mute'
  }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.pause()
    else unlock()
  })
}
const bytes = Uint8Array.from(atob(data.wasm), v => v.charCodeAt(0))
const module = new WebAssembly.Module(bytes)
document.title = level.name
$('name').textContent = level.name
$('restart').textContent = 'Restart'
$('again').textContent = 'Play again'
$('end').textContent = 'Course complete'
$('pad').setAttribute('aria-label', 'Controls')
$('tip').textContent =
  'Move with ' +
  (level.mode === '2d' ? 'A and D' : 'W A S D') +
  '. Space to jump. Collect the lights and enter the gate.'
let vm,
  run = false,
  dirty = true,
  inputs
const view = new StageView($('game'), { label: level.name })
function score() {
  const e = vm.exports
  $('score').textContent = e.waitingForRoom?.value
    ? 'Waiting for space at the checkpoint'
    : 'Lights ' + e.lights.value + ' / ' + e.required.value + ' · ' + e.score.value + ' pts'
}
function reset() {
  vm = instantiate(module)
  vm.call('start')
  audio?.sync(vm)
  view.setup({ vm, level, objects: ordered(level) })
  inputs?.clear()
  $('finish').hidden = true
  $('tip').hidden = false
  $('pad').hidden = false
  $('error').hidden = true
  run = true
  dirty = true
  score()
  $('game').focus({ preventScroll: true })
}
function step() {
  try {
    vm.exports.$fuel.value = 300000
    vm.call('advance', inputs.mask)
    audio?.step(vm)
    dirty = true
    const e = vm.exports
    if (e.tick.value > 620) $('tip').hidden = true
    if (e.won.value) {
      run = false
      $('pad').hidden = true
      $('finish').hidden = false
      $('result').textContent =
        e.score.value +
        ' points · ' +
        (e.tick.value / 120).toFixed(2) +
        ' s · ' +
        e.falls.value +
        ' falls'
      $('again').focus({ preventScroll: true })
    }
  } catch (error) {
    run = false
    audio?.pause()
    $('error').hidden = false
    $('error').textContent = String(error)
  }
}
function draw() {
  if (!dirty) return
  dirty = false
  score()
  view.render({ follow: level.shot?.mode !== 'fixed' })
}
inputs = bindInputs($('pad'), { active: () => run, side: level.mode === '2d' })
$('restart').onclick = $('again').onclick = reset
window.addEventListener('keydown', e => {
  if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) reset()
})
window.addEventListener('resize', () => {
  dirty = true
})
reset()
gameClock(step, draw, () => run && !document.hidden)
