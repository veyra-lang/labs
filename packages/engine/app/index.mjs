// The page around a game. It owns the clock, the devices, sound and the
// small interface. Rules stay in the Veyra program, pictures in the view.
import { createAudio } from '../audio.mjs'
import { createPainter } from '../paint/index.mjs'
import { compactCommands, expandCommands } from '../play/source.mjs'
import { gameLimits } from '../play/format.mjs'
import { Simulation } from './simulation.mjs'
import { bindInput } from './input.mjs'
export { Simulation, stateHash } from './simulation.mjs'

const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const decode = data =>
  typeof data === 'string' ? Uint8Array.from(atob(data), c => c.charCodeAt(0)) : data
const icons = {
  pause: 'M7 5v14M17 5v14',
  restart: 'M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4',
  sound: 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11',
  mute: 'M4 10v4h4l5 4V6L8 10zM16 10l5 5M21 10l-5 5',
}
function icon(name, label) {
  const button = make('button', { type: 'button', title: label })
  button.setAttribute('aria-label', label)
  const draw = key => {
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[key]}"/></svg>`
  }
  draw(name)
  return { button, draw }
}

/** Draw the `graphics` of a 2D project with the engine's own painter. */
export function paintView({ canvas, project, reducedMotion }) {
  const painter = createPainter(canvas, project, { reducedMotion, letterbox: project.background })
  return {
    resize() {},
    draw: ({ sim }) => painter.draw(sim.frame()),
    point: (x, y) => painter.point(x, y, true),
    dispose: () => painter.dispose(),
  }
}

/**
 * Run a game in this page. `game` comes from the module `veyra:game`,
 * which the command line compiles from game.json and rules.vey.
 */
export function startGame(game, { view: createView = paintView, root = document.body } = {}) {
  const { project } = game
  const capture = globalThis.veyraCapture ?? null
  const sim = new Simulation(project, decode(game.wasm), { fuel: game.fuel })
  const motion = matchMedia('(prefers-reduced-motion: reduce)')

  const canvas = make('canvas', { id: 'screen', tabIndex: 0 })
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', project.name)
  const values = make('dl', { id: 'values' })
  const tools = make('div', { id: 'tools' })
  const pad = make('div', { id: 'pad' })
  const heading = make('h1'),
    goal = make('p', { className: 'goal' }),
    notes = make('p', { className: 'notes' }),
    play = make('button', { type: 'button', className: 'play' })
  const card = make('section', { id: 'card' }, heading, goal, notes, play)
  const toast = make('output', { id: 'toast', hidden: true })
  root.append(canvas, values, tools, pad, card, toast)
  document.title = project.name

  let mode = 'ready',
    commands = [],
    carry = 0,
    idle = 0,
    before = null,
    frame = 0,
    disposed = false,
    muted = false
  const audio = project.sounds && !capture ? createAudio(project) : null
  const view = createView({
    canvas,
    project,
    sim,
    capture: !!capture,
    reducedMotion: motion.matches,
  })
  if (typeof view?.draw !== 'function') throw TypeError('A view needs a draw(frame) function.')

  function resize() {
    const box = canvas.getBoundingClientRect()
    view.resize?.(
      Math.max(1, box.width),
      Math.max(1, box.height),
      capture ? 1 : Math.min(2, devicePixelRatio || 1),
    )
  }
  const watcher = new ResizeObserver(() => {
    resize()
    draw()
  })
  const normal = (x, y) => {
    const box = canvas.getBoundingClientRect()
    return { u: (x - box.left) / box.width, v: (y - box.top) / box.height }
  }
  const input = bindInput({
    project,
    canvas,
    pad,
    pointer: !!game.pointer,
    enabled: () => mode === 'run',
    point: (x, y) => (view.point ?? normal)(x, y),
  })

  const rows = sim.values.map(v => {
    const number = make('dd')
    values.append(make('div', {}, make('dt', { textContent: v.label }), number))
    return number
  })
  function readouts() {
    for (const [i, v] of sim.values.entries()) {
      const text = v.value.toFixed(v.digits) + (v.unit ? ' ' + v.unit : '')
      if (rows[i].textContent !== text) rows[i].textContent = text
    }
  }
  function fail(error) {
    mode = 'error'
    console.error(error)
    heading.textContent = 'The game stopped'
    goal.textContent = String(error?.message ?? error)
    goal.setAttribute('role', 'alert')
    notes.textContent = 'Tick ' + sim.tick
    play.textContent = 'Start again'
    card.hidden = false
  }
  function show(next) {
    mode = next
    root.dataset.mode = next
    const running = next === 'run'
    card.hidden = running
    input.clear()
    if (running) {
      if (!muted) void audio?.resume()
      canvas.focus({ preventScroll: true })
      return
    }
    audio?.pause()
    const ended = next === 'won' || next === 'lost'
    heading.textContent =
      next === 'won'
        ? 'You won'
        : next === 'lost'
          ? 'Not this time'
          : next === 'paused'
            ? 'Paused'
            : project.name
    goal.removeAttribute('role')
    goal.textContent = ended
      ? sim.values
          .map(v => v.label + ' ' + v.value.toFixed(v.digits) + (v.unit ? ' ' + v.unit : ''))
          .join(' · ')
      : project.goal
    notes.textContent = ended ? '' : project.instructions
    play.textContent = ended ? 'Play again' : next === 'paused' ? 'Continue' : 'Play'
    if (!capture) play.focus({ preventScroll: true })
  }
  // One simulation tick. The view may keep the previous pose for smoothing.
  function step(command) {
    view.before?.(sim)
    if (!sim.step(command)) return false
    if (commands.length < gameLimits.commands) commands.push(command)
    audio?.step(sim.vm)
    if (sim.result !== 'running') show(sim.result)
    return true
  }
  function draw() {
    if (disposed || mode === 'error') return
    try {
      readouts()
      const alpha = Math.min(1, carry)
      view.draw({
        sim,
        vm: sim.vm,
        project,
        tick: sim.tick,
        alpha,
        time: (sim.tick + alpha) / project.hz + idle,
        result: sim.result,
        events: sim.events,
      })
    } catch (error) {
      fail(error)
    }
  }
  function reset() {
    sim.reset()
    commands = []
    carry = idle = 0
    audio?.sync(sim.vm)
    view.reset?.(sim)
  }
  function start() {
    if (mode !== 'paused' && mode !== 'ready') reset()
    show('run')
  }
  function loop(now) {
    if (disposed) return
    frame = requestAnimationFrame(loop)
    const dt = before === null ? 0 : Math.min(0.1, (now - before) / 1000)
    before = now
    if (mode === 'error' || document.hidden) return
    if (mode === 'run') {
      carry += dt * project.hz
      try {
        while (carry >= 1 && mode === 'run') {
          carry -= 1
          step(input.read())
        }
      } catch (error) {
        fail(error)
        return
      }
      if (mode !== 'run') carry = 0
    } else idle += dt
    draw()
  }

  function recording() {
    return {
      commands: compactCommands(commands),
      tick: sim.tick,
      outcome: sim.result,
      hash: sim.hash,
      state: sim.state,
    }
  }
  const pause = icon('pause', 'Pause'),
    again = icon('restart', 'Restart'),
    sound = icon('sound', 'Mute')
  if (audio) tools.append(sound.button)
  tools.append(again.button, pause.button)
  const toggle = () => {
    if (mode === 'run') show('paused')
    else if (mode === 'paused') show('run')
  }
  pause.button.onclick = toggle
  again.button.onclick = () => {
    reset()
    show('run')
  }
  sound.button.onclick = () => {
    muted = !muted
    sound.draw(muted ? 'mute' : 'sound')
    if (muted) audio.pause()
    else if (mode === 'run') void audio.resume()
  }
  play.onclick = start
  const keydown = e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    if (e.code === 'Escape' || e.code === 'KeyP') toggle()
    else if (e.code === 'KeyR' && !project.actions.some(a => a.keys.includes('KeyR'))) {
      reset()
      show('run')
    }
  }
  const hide = () => {
    if (document.hidden && mode === 'run' && !capture) show('paused')
  }
  window.addEventListener('keydown', keydown)
  document.addEventListener('visibilitychange', hide)

  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', keydown)
    document.removeEventListener('visibilitychange', hide)
    watcher.disconnect()
    input.dispose()
    audio?.dispose()
    view.dispose?.()
    for (const node of [canvas, values, tools, pad, card, toast]) node.remove()
  }

  const app = {
    sim,
    get mode() {
      return mode
    },
    start,
    reset,
    draw,
    recording,
    pause: () => mode === 'run' && show('paused'),
    dispose,
  }
  show('ready')
  resize()
  watcher.observe(canvas)
  if (capture) {
    // Frames follow the simulation clock. The wall clock never takes part,
    // so a slow machine records the same film as a fast one.
    root.dataset.capture = capture.ui === false ? 'bare' : 'full'
    globalThis.veyraGame = {
      ...app,
      // The state at `ticks`, a real number. Fractions blend two ticks.
      seek(ticks, tape) {
        if (mode === 'ready') show('run')
        const whole = Math.floor(ticks + 1e-9)
        while (sim.tick < whole && step(tape[sim.tick] ?? 0));
        carry = sim.result === 'running' ? Math.max(0, ticks - whole) : 0
        idle = Math.max(0, ticks - sim.tick) / project.hz
        draw()
        if (mode === 'error') throw Error(goal.textContent)
        return { tick: sim.tick, outcome: sim.result, hash: sim.hash }
      },
    }
    draw()
    return app
  }
  if (game.live) connect()
  frame = requestAnimationFrame(loop)
  return app

  // The development server announces each save. The page reloads and runs
  // the recorded buttons through the new rules to return to the same tick.
  function connect() {
    const key = 'veyra:' + location.pathname
    let timer
    const say = text => {
      toast.textContent = text
      toast.hidden = !text
      clearTimeout(timer)
      timer = setTimeout(() => (toast.hidden = true), 2600)
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(key))
      sessionStorage.removeItem(key)
      if (saved?.commands?.length) {
        const tape = expandCommands(saved.commands),
          limit = performance.now() + 1500
        show('run')
        for (const command of tape) if (performance.now() > limit || !step(command)) break
        if (mode === 'run' && saved.mode === 'paused') show('paused')
        say('Reloaded at tick ' + sim.tick)
      }
    } catch (error) {
      fail(error)
    }
    const source = new EventSource('/_veyra/events')
    source.addEventListener('reload', () => {
      if (mode !== 'ready' && commands.length && commands.length < gameLimits.commands)
        sessionStorage.setItem(key, JSON.stringify({ commands: compactCommands(commands), mode }))
      location.reload()
    })
    source.addEventListener('problem', e => {
      const { message, file, line, column, excerpt } = JSON.parse(e.data)
      if (mode === 'run') show('paused')
      heading.textContent = 'Fix this and save'
      goal.textContent = [file, line, column].filter(Boolean).join(':') + '  ' + message
      goal.setAttribute('role', 'alert')
      notes.textContent = excerpt ?? ''
      play.textContent = 'Keep playing the last good build'
      card.hidden = false
    })
    window.addEventListener('keydown', async e => {
      if (e.code !== 'F9' || !commands.length) return
      e.preventDefault()
      const reply = await fetch('/_veyra/replay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recording()),
      })
      say(reply.ok ? 'Saved ' + (await reply.json()).file : 'The replay was not saved.')
    })
  }
}
