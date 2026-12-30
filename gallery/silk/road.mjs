// The long road and the daily road. The Veyra program draws the valleys,
// proves that they can be crossed and keeps the score.
import { runFrame, runMode } from '../run.mjs'
import { passport } from '../passport.mjs'

export const dailyValleys = 4
export const roadMarks = [2, 5, 10]
export const dailyMarks = best => [0.35, 0.65, 0.88].map(k => Math.round((best * k) / 50) * 50)
// Time runs slowly while a cue is lit. Each valley gives less of that help.
export const helpFor = valley => Math.min(1, 0.24 + 0.075 * (valley - 1))

export function longRoad(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get } = app,
    daily = mode === 'daily'
  const run = runFrame(app, {
    mode,
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' valley crossed' : ' valleys crossed')),
    mark: n => (daily ? n + ' pt' : n + ' valleys'),
    marks: roadMarks,
    retry: () => trip.retry(),
  })
  if (daily) run.marks = dailyMarks(e.roadRun(run.seed, dailyValleys, 0))
  const pace = 1.5
  let turn = 0,
    step = null,
    over = false
  const trip = {
    daily,
    run,
    retry: () => {},
    get valley() {
      return get('roadValley')
    },
    get wipe() {
      return turn / pace
    },
    get over() {
      return over
    },
    get moving() {
      return turn > 0 || over
    },
    get lamps() {
      return { all: get('roadLamps'), lit: get('roadLit') }
    },
    lamp: i => [a['lamp.x'][i], a['lamp.y'][i], a['lamp.lit'][i]],
    open() {
      over = false
      turn = 0
      step = null
      run.cancel()
      e.openRoad(run.seed)
      e.nextValley()
    },
    // Called once after a crossing or a fall.
    end(won) {
      if (step || over) return
      const done = won ? daily && get('roadCrossed') === dailyValleys : get('roadThreads') <= 0
      if (won && get('roadLongest') >= 12) passport.report('silk', 'feat', { id: 'chain' })
      if (done) {
        over = true
        run.finish(daily ? get('roadPoints') : get('roadCrossed'), {
          title: won && get('roadThreads') === 3 ? 'A clean road' : '',
          note:
            (daily ? 'Longest chain ' : get('roadPoints') + ' points · longest chain ') +
            get('roadLongest') +
            ' · ' +
            get('roadWhole') +
            ' full lantern lines.',
          wait: 1100,
        })
        return
      }
      step = won ? e.nextValley : e.roadAgain
    },
    // Returns true in the frame when the new valley is under the ink.
    tick(dt, wait) {
      if (!step && !turn) return false
      if (wait > 0 && !turn) return false
      const before = turn
      turn += dt
      if (turn >= pace) turn = 0
      if (step && before < pace / 2 && turn >= pace / 2) {
        step()
        step = null
        return true
      }
      return false
    },
  }
  return trip
}
