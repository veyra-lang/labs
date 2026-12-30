// The night shift and the daily floors. The Veyra program owns the battery,
// the floors and the watcher. This file shows them and makes the noise.
import { runFrame, runMode } from '../run.mjs'
import { passport } from '../passport.mjs'
import { tones } from '../tones.mjs'

export const dailyFloors = 3
export const shiftMarks = [4, 8, 14]
// Steps, so less is better. par is the shortest walk with every answer known.
export const dailyMarks = par => [4, 2.7, 2.1].map(k => Math.round(par * k))
export const guidedCost = 3

export function nightShift(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, get, $ } = app,
    daily = mode === 'daily'
  const run = runFrame(app, {
    mode,
    low: daily,
    words: n => (daily ? n + ' steps' : n + (n === 1 ? ' tape' : ' tapes') + ' recovered'),
    mark: n => (daily ? n + ' steps' : n + ' tapes'),
    marks: shiftMarks,
    retry: () => shift.retry(),
  })
  if (daily) run.marks = dailyMarks(e.shiftWalk(run.seed, dailyFloors))
  const hud = document.createElement('div')
  hud.id = 'shiftHud'
  hud.innerHTML =
    (daily
      ? ''
      : '<div id="battery" role="img"><svg viewBox="0 0 46 22" aria-hidden="true"><rect x="1.500" y="1.500" width="38" height="19" rx="3" fill="none" stroke="currentColor" stroke-width="2.500"/><path d="M42 7v8" stroke="currentColor" stroke-width="4"/><rect id="charge" x="5" y="5" width="31" height="12" fill="currentColor"/></svg><b></b></div>') +
    '<div id="signalMeter" role="img"><span>Signal</span><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>'
  $('camTop').after(hud)
  const flash = document.createElement('div')
  flash.id = 'shiftFlash'
  flash.setAttribute('role', 'status')
  $('camcorder').append(flash)
  let guided = 0,
    over = false,
    beat = 0,
    beep = 0,
    fading = 0,
    startled = 0,
    lit = -1
  const shown = $('shiftHud').querySelectorAll('#signalMeter i')
  function say(text, tone = '') {
    flash.textContent = text
    flash.dataset.tone = tone
    flash.classList.remove('go')
    void flash.offsetWidth
    flash.classList.add('go')
  }
  function finish(note) {
    over = true
    run.finish(daily ? get('shiftSteps') + guided * (guidedCost - 1) : get('shiftTapes'), {
      title: '',
      note,
      wait: daily ? 500 : 1300,
    })
  }
  const shift = {
    daily,
    run,
    retry: () => {},
    say,
    get over() {
      return over
    },
    get startled() {
      return startled
    },
    // 0 far away, 1 in the next room.
    get dread() {
      const near = daily ? 99 : e.watcherNear()
      return near > 6 ? 0 : (7 - near) / 6
    },
    get dark() {
      return daily ? 0 : fading
    },
    get goal() {
      const n = get('found'),
        next = n === 3 ? 'Back to the lift' : 'Tape ' + (n + 1) + ' of 3'
      return daily
        ? 'Floor ' +
            get('shiftFloor') +
            ' of ' +
            dailyFloors +
            ' · ' +
            next +
            ' · ' +
            shift.steps +
            ' steps'
        : 'Floor ' + get('shiftFloor') + ' · ' + next + ' · ' + get('shiftTapes') + ' saved'
    },
    get warning() {
      const near = daily ? 99 : e.watcherNear()
      return near < 4
        ? 'It is ' + near + (near === 1 ? ' room' : ' rooms') + ' away. Keep moving.'
        : ''
    },
    get steps() {
      return get('shiftSteps') + guided * (guidedCost - 1)
    },
    open() {
      run.cancel()
      e.shiftOpen(run.seed)
      guided = fading = startled = beat = 0
      over = false
      lit = -1
      say(daily ? 'Three floors. Few steps.' : 'Follow the signal', '')
    },
    step(action, route) {
      const kind = e.shiftStep(action)
      if (kind && action === 0 && route) guided++
      if (kind === 2) {
        tones.play('level')
        if (!daily) say('+' + get('shiftGain') + ' battery', 'good')
      }
      return kind
    },
    // The lift was reached. Returns true when a new floor is ready.
    lift() {
      if (daily && get('shiftFloor') === dailyFloors) {
        finish(guided ? 'A guided step counts as three.' : 'No guided steps.')
        return false
      }
      const gain = get('shiftGain')
      if (get('shiftFloor') === 3) passport.report('maze', 'feat', { id: 'thirdfloor' })
      e.shiftNext()
      lit = -1
      say(
        'Floor ' +
          get('shiftFloor') +
          (daily ? '' : ' · +' + gain + ' battery') +
          (!daily && get('shiftFloor') === 2 ? '. You are not alone' : ''),
        !daily && get('shiftFloor') === 2 ? 'bad' : 'good',
      )
      return true
    },
    tick(dt, route) {
      const range = get('remaining')
      const level = Math.max(0, Math.min(8, 9 - Math.ceil(range * 0.75)))
      if (level !== lit) {
        lit = level
        shown.forEach((n, i) => n.classList.toggle('on', i < level))
        shown[0].parentNode.setAttribute('aria-label', 'Signal ' + level + ' of 8')
      }
      if (over) return 0
      // A radio tick that grows quick and high next to a tape.
      beep -= dt
      if (beep <= 0) {
        beep = 0.16 + range * 0.13
        tones.note(520 + level * 90, { dur: 0.04, gain: 0.028 + level * 0.004, wet: 0.5 })
      }
      startled = Math.max(0, startled - dt * 1.4)
      if (daily) return 0
      const news = e.shiftTick(dt, route ? 3 : 1)
      const left = get('battery')
      $('charge').setAttribute('width', ((31 * left) / 99).toFixed(1))
      const text = Math.ceil(left) + (route ? ' ×3' : '')
      if ($('battery').lastElementChild.textContent !== text) {
        $('battery').lastElementChild.textContent = text
        $('battery').setAttribute('aria-label', 'Battery ' + text)
        $('battery').classList.toggle('low', left < 20)
      }
      fading = left < 15 ? 1 - left / 15 : 0
      const dread = shift.dread
      beat -= dt
      if (dread > 0 && beat <= 0) {
        beat = 1.15 - 0.7 * dread
        tones.note(58, { dur: 0.16, gain: 0.2 + 0.25 * dread, to: 40, wet: 0.1 })
        tones.note(52, { dur: 0.14, gain: 0.14 + 0.2 * dread, to: 36, after: 0.17, wet: 0.1 })
      }
      if (news & 2) {
        startled = 1
        say('−20 battery', 'bad')
        tones.noise({ dur: 0.7, gain: 0.34, from: 2600, to: 300, q: 0.4 })
        tones.note(92, { type: 'sawtooth', dur: 0.7, gain: 0.3, to: 45 })
      }
      if (news & 1) {
        tones.note(160, { type: 'sawtooth', dur: 1.1, gain: 0.12, to: 30 })
        finish(
          'The lamp went out on floor ' +
            get('shiftFloor') +
            '. ' +
            (get('caughtBy')
              ? 'The watcher took ' + 20 * get('caughtBy') + ' battery.'
              : 'The watcher never reached you.'),
        )
      }
      return news
    },
  }
  return shift
}
