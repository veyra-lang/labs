// The page dispatches buttons, keys and elapsed time. The compiled flight
// owns the measurements, all mode changes, steering and the two recordings.
import { instantiate } from '../../src/index.mjs'

const $ = id => document.getElementById(id)
const READY = 0,
  FLY = 1,
  RECORD = 2,
  TRAIN = 3,
  TEST = 4,
  REPORT = 5
const markStatus = { 0: 'ahead', 1: 'passed', '-1': 'too low', '-2': 'too high' }
const digits = n => String(n).padStart(2, '0')
function text(id, value) {
  const box = $(id)
  const next = String(value)
  if (box.textContent !== next) box.textContent = next
}
const show = (id, visible) => $(id).toggleAttribute('hidden', !visible)

export function flight(bytes, source, art) {
  const vm = instantiate(bytes)
  const { exports: e, arrays: a } = vm
  const screen = $('pilot'),
    opener = $('launch-pilot'),
    sky = $('pilot-view')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const settings = $('pilot-code')
  const first = $('pilot-goal').textContent
  const sensorKeys = new Set(['Space', 'ArrowUp'])
  const pressed = new Set()
  let request = 0,
    last = 0,
    seen = '',
    scores = '',
    inView = false
  const active = () => !e.waiting.value && [FLY, TRAIN, TEST].includes(e.phase.value)
  const human = () =>
    (e.phase.value === FLY && !e.tutor.value) ||
    (e.phase.value === TEST && !!e.racing.value && !e.replaying.value)
  const holdable = () => e.phase.value === READY || human()
  const frozen = () => !!e.paused.value
  function handsOff() {
    pressed.clear()
    $('pilot-fly').classList.remove('held')
  }
  function card(id, name, track, n) {
    text('key-' + id, name)
    text('score-' + id, n + ' / 6')
    const row = $('gates-' + id)
    const lane = a['gate.' + track]
    Array.from(row.children).forEach((item, i) => {
      const state = lane[i]
      item.dataset.pass = state
      item.textContent = state === 1 ? '✓' : state < 0 ? '×' : i + 1
      item.title = 'Gate ' + (i + 1) + ' · ' + markStatus[state]
      item.setAttribute('aria-label', item.title)
    })
  }
  function linkInputs() {
    const completed = e.phase.value === REPORT
    const flights = e.tutor.value ? 0 : e.lessons.value
    const racing = completed && !!e.racing.value
    const args = [e.course.value, e.trial.value, e.rateCode.value, flights]
    if (racing) args.push(...a.raceButtons)
    args.push(...a.tape.slice(0, flights * 6))
    const home = 'lab/index.html#pilot'
    const route = (racing ? '/duel/' : '/') + args.join('/')
    $('open-pilot').href = $('pilot-lab').href = home + route
    $('trace-pilot').href = home + '/trace' + route
    const call = (racing ? 'duel(' : 'main(') + args.join(', ') + ')'
    $('ask-pilot').dataset.copy = [
      'Edit the Veyra flight school below. Keep the existing tests, controls and public entry points.',
      'This run uses ' + call + '.',
      completed
        ? 'First reproduce the recorded result of ' +
          e.pilotScore.value +
          ' gates for the pilot and ' +
          e.replayScore.value +
          (racing ? ' for the player.' : ' for the same buttons.') +
          ' Add a test for this run.'
        : 'First run it and add a test for the observed number of gates passed.',
      'Add a pilot that can look one gate ahead. Reuse the learned speed predictions. Do not copy the lesson controller or read future wind samples.',
      'Compare both pilots on winds 1 through 8 at the same learning rate. Report every miss and state exactly which tests ran.',
      'Return one file. Use veyra test pilot.vey --both when available.',
      'Language guide: https://veyra-lang.github.io/veyra/llms.txt',
      '',
      source,
    ].join('\n')
  }
  function missing() {
    return e.missing.value === 1
      ? 'Try holding longer. The pilot has too few examples of lift.'
      : e.missing.value === -1
        ? 'Release sometimes to glide. The pilot has too few examples of gliding.'
        : ''
  }
  function heading() {
    const mode = e.phase.value
    const tutoring = !!e.tutor.value
    const lessons = e.captured.value
    const cold = e.rateCode.value === 0
    const noun = lessons === 180 ? 'flight' : 'last two flights'
    switch (mode) {
      case READY:
        return ['Teach a pilot', first]
      case FLY:
        return tutoring
          ? [
              'A sample flight',
              'Watch the glider climb and glide. Each move gives the pilot a new lesson.',
            ]
          : [
              'Fly the course',
              'Hold Space or touch the sky to climb. Release to glide. Aim for the centre of each gate.',
            ]
      case RECORD:
        return [
          'Flight recorded',
          missing() ||
            'Train on ' +
              lessons +
              ' moments from your ' +
              noun +
              '. Then race the same controls in a different wind.',
        ]
      case TRAIN:
        return [
          cold ? 'Weights frozen' : 'Learning to steer',
          cold
            ? 'At a rate of zero the model stays at its starting weights.'
            : 'The pilot learns how lift and wind change its speed from ' + lessons + ' examples.',
        ]
      case TEST:
        if (e.racing.value) {
          if (e.replaying.value)
            return [
              'Race replay',
              'Watch your recorded flight in red. The dashed path is the trained pilot.',
            ]
          return [
            e.waiting.value ? 'Race the pilot' : 'Your race',
            'You’re red. Hold Space or press the sky to climb. Release to glide. Beat the dashed glider.',
          ]
        }
        return [
          'Wind test ' + digits(e.trial.value),
          'Both gliders face the same new wind. Only the pilot can change its moves.',
        ]
      case REPORT: {
        if (e.racing.value) {
          const title =
            e.winner.value === 0 ? 'A tie' : e.winner.value > 0 ? 'You win' : 'Pilot wins'
          return [
            title,
            'The glider with more gates wins. Ties go to the one that flew closer to the centres.',
          ]
        }
        const n = e.pilotScore.value
        const title = n === 6 ? 'All six gates' : n === 5 ? 'One gate missed' : n + ' of 6 gates'
        if (cold)
          return [
            'No learning',
            'The rate is zero. Open How it learns to try 0.035 on this same flight.',
          ]
        return [
          title,
          missing() ||
            'The dashed path repeats the ' +
              (tutoring ? 'sample' : 'last flight’s') +
              ' controls. The pilot reacts to the wind it feels now.',
        ]
      }
    }
  }
  function refresh() {
    const mode = e.phase.value
    const running = active()
    const saved = mode === RECORD || mode === REPORT
    const test = mode === TEST || mode === REPORT
    const sample = !!e.tutor.value
    const duel = !!e.racing.value
    const stopped = frozen()
    screen.dataset.phase = ['ready', 'flight', 'recorded', 'training', 'trial', 'result'][mode]
    screen.dataset.paused = String(stopped)
    screen.dataset.race = String(duel)
    screen.dataset.wait = String(!!e.waiting.value)
    screen.dataset.lesson = sample ? 'sample' : 'personal'
    const [title, description] = heading()
    text('pilot-title', stopped ? 'Flight paused' : title)
    text(
      'pilot-goal',
      stopped
        ? 'Resume when you’re ready. The gliders and training stay at this step.'
        : description,
    )
    text('route-name', 'Course ' + digits(e.course.value))
    show('new-course', !running)
    show('pilot-pause', running || !!e.waiting.value)
    text('pilot-pause', e.waiting.value ? 'Cancel race' : stopped ? 'Resume' : 'Pause')
    show('pilot-fly', mode === READY || human() || saved)
    $('pilot-fly').disabled = stopped
    $('pilot-fly').classList.toggle('secondary', saved)
    text(
      'pilot-fly',
      saved
        ? sample
          ? 'Fly yourself'
          : 'Fly again'
        : e.waiting.value
          ? 'Hold to start'
          : 'Hold to climb',
    )
    show('pilot-show', mode === READY)
    show('pilot-train', mode === RECORD)
    text('pilot-train', e.rateCode.value === 0 ? 'Test at zero' : 'Train my pilot')
    show('pilot-race', mode === REPORT)
    text('pilot-race', duel ? 'Race again' : 'Race the pilot')
    show('pilot-replay', mode === REPORT)
    show('pilot-next', mode === REPORT)
    show('pilot-start', running && sample && !duel)
    show('flight-progress', running)
    show('line-repeat', test)
    show('line-lead', mode !== TRAIN)
    show('pilot-metric', mode === TRAIN || mode === REPORT)
    $('pilot-feedback').setAttribute('aria-live', mode === TRAIN ? 'off' : 'polite')
    for (const id of ['trace-pilot', 'open-pilot', 'ask-pilot']) show(id, !running)
    if (!running && !e.waiting.value) linkInputs()
    if (!holdable()) handsOff()
    if (document.activeElement === document.body && running) sky.focus({ preventScroll: true })
    sky.dataset.fly = String(holdable() && !stopped)
    sky.setAttribute(
      'aria-label',
      holdable()
        ? 'Fly the glider. Hold Space to climb, release to glide.'
        : 'Flight paths and six gates',
    )
    scores = ''
  }
  function observe() {
    const mode = e.phase.value,
      test = mode === TEST || mode === REPORT
    const n = e.gatesSeen.value
    const scoreKey = mode + '-' + n
    if (scores !== scoreKey) {
      if (test && e.racing.value) {
        card('lead', 'You', 'repeatMove', e.replayScore.value)
        card('repeat', e.rateCode.value ? 'Pilot' : 'Untrained', 'trained', e.pilotScore.value)
      } else if (test) {
        card('lead', e.rateCode.value ? 'Pilot' : 'Untrained', 'trained', e.pilotScore.value)
        card('repeat', 'Same moves', 'repeatMove', e.replayScore.value)
      } else card('lead', e.tutor.value ? 'Sample' : 'Your flight', 'manual', e.completed.value)
      scores = scoreKey
    }
    const epoch = e.epoch.value
    if (mode === REPORT && e.racing.value) {
      text('metric-label', 'Mean distance from centre')
      text(
        'metric-value',
        'You ' + e.humanGap.value.toFixed(1) + ' · Pilot ' + e.pilotGap.value.toFixed(1),
      )
      show('error-graph', false)
      $('pilot-metric').title = 'Average vertical offset over all six gates, in flight units.'
    } else if (mode === TRAIN || mode === REPORT) {
      show('error-graph', true)
      $('pilot-metric').title =
        'Mean absolute error in predicted speed changes on the lesson data. Lower is better.'
      text('metric-label', 'Training error')
      text('metric-value', a.error[0].toFixed(3) + ' to ' + a.error[epoch].toFixed(3))
      const x = a['curvePoint.x'],
        y = a['curvePoint.y']
      $('loss-curve').setAttribute(
        'points',
        Array.from(x.slice(0, epoch + 1), (v, i) => v + ',' + y[i]).join(' '),
      )
      $('loss-now').setAttribute('cx', x[epoch])
      $('loss-now').setAttribute('cy', y[epoch])
    }
    if (active()) {
      const training = mode === TRAIN
      const bar = $('flight-bar')
      bar.max = training ? a.error.length - 1 : a['flight.manual'].length - 1
      bar.value = training ? epoch : e.tick.value
      text(
        'progress-label',
        training
          ? 'Pass ' + epoch + ' / ' + bar.max
          : human()
            ? e.tick.value + ' / ' + bar.max + ' steps'
            : test
              ? 'Test wind ' + digits(e.trial.value)
              : 'Sample flight',
      )
    }
    const direction = e.wind.value
    text(
      'pilot-wind',
      mode === TRAIN
        ? 'Rate ' + e.rate.value.toFixed(3)
        : mode === REPORT
          ? 'Wind ' + digits(e.trial.value)
          : mode === RECORD
            ? 'Flight ' + digits(e.attempt.value)
            : mode === READY
              ? 'Practice wind'
              : Math.abs(direction) < 0.05
                ? 'Calm'
                : (direction < 0 ? 'Downdraft ' : 'Updraft ') + Math.abs(direction).toFixed(1),
    )
    text(
      'pilot-feedback',
      mode === READY
        ? e.flightSeconds().toFixed(1) + ' s per flight'
        : mode === TRAIN
          ? e.updates.value.toLocaleString('en-US') + ' training steps'
          : mode === REPORT
            ? e.racing.value
              ? 'Race finished'
              : e.updates.value.toLocaleString('en-US') + ' training steps'
            : e.waiting.value
              ? 'Hold to start'
              : mode === RECORD
                ? e.captured.value + ' examples'
                : e.recent.value
                  ? 'Gate ' + n + ' · ' + markStatus[e.recent.value]
                  : e.motion.value > 0
                    ? 'Climbing'
                    : 'Gliding',
    )
  }
  function draw() {
    const key = [
      e.phase.value,
      e.paused.value,
      e.course.value,
      e.rateCode.value,
      e.trial.value,
      e.tutor.value,
      e.racing.value,
      e.waiting.value,
      e.replaying.value,
    ].join(',')
    if (seen !== key) {
      seen = key
      refresh()
    }
    observe()
    art.frame(vm, reduced.matches)
  }
  function frame(now) {
    request = 0
    if (screen.hidden || document.hidden || !inView || frozen() || settings.open) return
    if (last) e.advance((now - last) / 1000, pressed.size > 0)
    last = now
    draw()
    if (
      active() ||
      (!reduced.matches && e.phase.value === READY) ||
      (!reduced.matches && e.elapsed.value < 0.6)
    )
      request = requestAnimationFrame(frame)
  }
  function schedule() {
    cancelAnimationFrame(request)
    last = 0
    if (screen.hidden) return
    draw()
    request = requestAnimationFrame(frame)
  }
  function rest() {
    handsOff()
    e.pause(true)
    schedule()
  }
  function action(call) {
    handsOff()
    call()
    schedule()
  }
  function opened(open) {
    if (open === !screen.hidden) return
    if (!open) rest()
    screen.hidden = !open
    $('home-island').hidden = $('home-text').hidden = open
    $('teach').classList.toggle('teaching', open)
    opener.setAttribute('aria-expanded', String(open))
    if (open) {
      art.resize()
      schedule()
      $('pilot-title').focus({ preventScroll: true })
      if (location.hash !== '#teach') history.replaceState(null, '', '#teach')
      if (innerWidth <= 770 || innerHeight < 680)
        window.scrollTo({
          top: window.scrollY + $('teach').getBoundingClientRect().top,
          behavior: 'instant',
        })
    } else {
      art.release()
      opener.focus({ preventScroll: true })
      if (location.hash === '#teach')
        history.replaceState(null, '', location.pathname + location.search)
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }
  function down(input) {
    if (frozen() || settings.open) return
    const wasFlying = human() && !e.waiting.value
    if (!holdable()) return
    pressed.add(input)
    e.press()
    $('pilot-fly').classList.add('held')
    if (!wasFlying) schedule()
  }
  function up(input) {
    pressed.delete(input)
    if (!pressed.size) $('pilot-fly').classList.remove('held')
  }
  let steeringClick = false
  for (const control of [sky, $('pilot-fly')]) {
    control.addEventListener('pointerdown', event => {
      if (event.button !== 0 || frozen()) return
      if (control !== sky) steeringClick = holdable()
      // A regular "Fly again" starts on click, after the finger is up.
      // Shrinking a result panel on touch-down can retarget the synthetic
      // click to an unrelated link below it in WebKit.
      if (!holdable()) return
      event.preventDefault()
      control.focus({ preventScroll: true })
      control.setPointerCapture(event.pointerId)
      down(event.pointerId)
    })
    for (const name of ['pointerup', 'lostpointercapture', 'pointercancel'])
      control.addEventListener(name, event => up(event.pointerId))
    control.addEventListener('contextmenu', event => {
      if (holdable()) event.preventDefault()
    })
    control.addEventListener(
      'touchstart',
      event => {
        if (holdable() && !frozen() && event.cancelable) event.preventDefault()
      },
      { passive: false },
    )
  }
  $('pilot-fly').onclick = event => {
    if (event.detail > 0 && steeringClick) return
    if (!holdable() && !frozen()) {
      action(() => e.fly(false))
      sky.focus({ preventScroll: true })
    } else if (event.detail === 0 && !pressed.size) {
      down('activation')
      up('activation')
    }
  }
  screen.addEventListener('keydown', event => {
    if (
      settings.open ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.isComposing ||
      event.target.closest('input,textarea,select,[contenteditable=true]')
    )
      return
    if (event.repeat && ['Space', 'Enter'].includes(event.code) && event.target.closest('button')) {
      event.preventDefault()
      return
    }
    const flyingKey = sensorKeys.has(event.code)
    const other = event.target.closest('button,a,input') && event.target !== $('pilot-fly')
    if (flyingKey && !other && holdable()) {
      event.preventDefault()
      if (!event.repeat) down(event.code)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      if (e.waiting.value) action(() => e.cancelRace())
      else if (active() && !frozen()) rest()
      else opened(false)
    } else if (event.code === 'KeyP' && active() && !event.repeat && !other) {
      event.preventDefault()
      $('pilot-pause').click()
    }
  })
  window.addEventListener('keyup', event => up(event.code))
  window.addEventListener('blur', () => {
    if (!screen.hidden && active()) rest()
  })
  document.addEventListener('visibilitychange', () => {
    if (screen.hidden) return
    if (document.hidden) rest()
    else schedule()
  })
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting
    if (screen.hidden) return
    if (!inView && active()) rest()
    else schedule()
  }).observe(sky)
  new ResizeObserver(() => {
    if (!screen.hidden) {
      art.resize()
      schedule()
    }
  }).observe(sky)
  reduced.addEventListener('change', schedule)
  opener.onclick = () => opened(true)
  $('close-pilot').onclick = () => opened(false)
  $('new-course').onclick = () => action(() => e.nextCourse())
  $('pilot-show').onclick = () => action(() => e.fly(true))
  $('pilot-train').onclick = () => action(() => e.train())
  $('pilot-start').onclick = () => {
    action(() => e.fly(false))
    sky.focus({ preventScroll: true })
  }
  $('pilot-race').onclick = () => {
    action(() => e.lineUp())
    sky.focus({ preventScroll: true })
  }
  $('pilot-replay').onclick = () => action(() => e.retest(false))
  $('pilot-next').onclick = () => action(() => e.retest(true))
  $('pilot-pause').onclick = () => {
    if (e.waiting.value) action(() => e.cancelRace())
    else if (!frozen()) rest()
    else {
      action(() => e.pause(false))
      sky.focus({ preventScroll: true })
    }
  }
  const dial = $('pilot-rate')
  function rateLabel() {
    text('pilot-setting', (+dial.value / 1000).toFixed(3))
    dial.setAttribute('aria-valuetext', $('pilot-setting').textContent)
  }
  dial.oninput = rateLabel
  $('pilot-default').onclick = () => {
    dial.value = '35'
    rateLabel()
  }
  $('pilot-off').onclick = () => {
    dial.value = '0'
    rateLabel()
  }
  $('pilot-explain').onclick = () => {
    if (active()) rest()
    dial.value = String(e.rateCode.value)
    rateLabel()
    show('pilot-tuning', !active() && !e.waiting.value)
    text('pilot-apply', e.phase.value === REPORT ? 'Retrain & test' : 'Set rate')
    settings.showModal()
    settings.scrollTop = 0
  }
  $('pilot-apply').onclick = () => {
    settings.close()
    action(() => e.tune(+dial.value))
  }
  settings.onclose = schedule
  window.addEventListener('hashchange', () => opened(location.hash === '#teach'))
  e.reset(1)
  opener.hidden = false
  if (location.hash === '#teach') opened(true)
}
