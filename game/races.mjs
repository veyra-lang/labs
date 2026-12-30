// Daily flight and Endless sky. marathon.vey keeps the shield and the score
// from leg to leg. This file picks the courses and shows the result.
import { runFrame, runMode } from '../gallery/run.mjs'
import { passport } from '../gallery/passport.mjs'
import { tones } from '../gallery/tones.mjs'

export const dailyMarks = [20000, 55000, 75000]
export const skyMarks = [45, 100, 160]
export const dailyLegs = 2
export const dailyFirst = 2
export const courseOf = (seed, leg) => 1 + (((seed ^ ((leg + 1) * 104729)) >>> 0) % 65535)
const number = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

export function races(sim, { start, board }) {
  const mode = runMode()
  if (!mode) return null
  const daily = mode === 'daily'
  const run = runFrame(
    { meta: { id: 'play', name: 'Skyline Rush' } },
    {
      mode,
      base: '../',
      words: n => (daily ? number(n) + ' points' : n + (n === 1 ? ' gate' : ' gates')),
      mark: n => (daily ? number(n) : n + ' gates'),
      marks: daily ? dailyMarks : skyMarks,
      retry: start,
      back: board,
    },
  )
  const call = document.createElement('div')
  call.id = 'legCall'
  call.className = 'on-play'
  call.setAttribute('role', 'status')
  call.innerHTML = '<b></b><span></span>'
  document.getElementById('hud').append(call)
  let leg = 0,
    over = false
  function announce(text, note) {
    call.firstChild.textContent = text
    call.lastChild.textContent = note
    call.classList.remove('go')
    void call.offsetWidth
    call.classList.add('go')
  }
  return {
    daily,
    label: run.label,
    get leg() {
      return leg
    },
    open() {
      run.cancel()
      leg = 0
      over = false
      sim.marathon(courseOf(run.seed, 0), daily ? dailyFirst : 0)
      announce(daily ? 'Leg 1 of ' + dailyLegs : 'Leg 1', 'Four misses end the flight.')
    },
    // True when another leg follows the finish line.
    next() {
      if (over || (daily && leg + 1 >= dailyLegs)) return false
      if (!sim.nextLeg(courseOf(run.seed, leg + 1))) return false
      leg++
      if (leg === 2 && !daily) passport.report('play', 'feat', { id: 'thirdleg' })
      announce(daily ? 'Last leg' : 'Leg ' + (leg + 1), 'Faster ship. Smaller gates.')
      tones.play('level')
      return true
    },
    end(s) {
      if (over) return
      over = true
      if (daily)
        run.finish(s.score, {
          wait: 900,
          note: s.outcome < 0 ? 'The shield broke on leg ' + (leg + 1) + '.' : '',
        })
      else run.finish(sim.f.marathonGates(), { wait: 900, note: number(s.score) + ' points.' })
    },
    hud(s) {
      return [
        'LEG ' + String(leg + 1).padStart(2, '0') + (daily ? ' / 0' + dailyLegs : ''),
        daily
          ? 'Gate ' + (leg * 24 + Math.min(24, s.gate + 1)) + ' / ' + dailyLegs * 24
          : sim.f.marathonGates() + ' gates',
      ]
    },
  }
}
