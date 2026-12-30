// The night express in the classic view. The Veyra program owns the
// timetable, the offers and the score. This file shows them.
import { runFrame, runMode } from '../run.mjs'
import { tones } from '../tones.mjs'
import { offerSheet } from '../offer.mjs'
import { passport } from '../passport.mjs'

const dt = 1 / 60
export const dailyHours = 4
export const expressMarks = [20, 50, 90]
// One mistake breaks a combo and costs about four parts in a hundred.
export const dailyMarks = best => [0.45, 0.75, 0.95].map(k => Math.round((best * k) / 50) * 50)

const twists = [
  ['Clear night', 'Set the points before each engine arrives.'],
  ['Fog', 'A sign is readable after the platform stop.'],
  ['Mail trains', 'Trains marked ✉ pay double.'],
  ['Fast trains', 'Trains marked » run ahead of the clock.'],
  ['Pairs', 'Every second train follows closely.'],
]
const perks = [
  ['Spare brake', 'One more brake every hour'],
  ['Repair', 'One mistake is forgiven'],
  ['Lantern', 'Read every sign in the fog'],
  ['Extra carriage', 'Three more riders on every train'],
  ['Steady hand', 'The first mistake of an hour keeps the combo'],
  ['Longer gaps', 'More time between trains'],
]
const art = [
  'M12 4a8 8 0 1 0 .01 0M8 12h8M4 6 2 8M20 6l2 2',
  'M14 6a4 4 0 0 1 5-3l-3 3 2 2 3-3a4 4 0 0 1-5 5L8 20l-4-4 8-8',
  'M9 3h6M8 6h8l1 12H7ZM12 9v6M9 21h6',
  'M3 7h18v9H3zM7 19a1 1 0 1 0 .01 0M17 19a1 1 0 1 0 .01 0M3 11h18',
  'M12 2 3 5.500V10q0 7 9 12 9-5 9-12V5.500ZM8 11l3 3 5-6',
  'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2',
]

export function nightExpress(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get, extra } = app
  const daily = mode === 'daily'
  let best = 0
  const run = runFrame(app, {
    mode,
    unit: 'trains',
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' train home' : ' trains home')),
    mark: n => (daily ? n + ' pt' : n + ' trains'),
    marks: expressMarks,
    retry: () => app.restartNight(),
  })
  if (daily) {
    best = e.nightRun(run.seed, dailyHours, 0.3)
    run.marks = dailyMarks(best)
  }
  const sign = document.createElement('div')
  sign.className = 'nightSign'
  sign.setAttribute('role', 'status')
  extra.append(sign)
  const shop = offerSheet('nightBreak')
  let over = false,
    signTimer = 0
  const api = {
    night: false,
    express: true,
    daily,
    run,
    ticks: 0,
    inputs: [],
    get: name => e[name].value,
    get fog() {
      return get('nightTwist') === 1 && !a.nightPerk[2]
    },
    get twist() {
      return get('nightTwist')
    },
    mail: i => !!a['nightTrain.mail'][i],
    fast: i => !!a['nightTrain.fast'][i],
    command(bit) {
      const phase = get('phase')
      if (phase !== 0 && phase !== 1) return false
      if (bit === 1 || bit === 2) return !!e.flip(bit - 1)
      if (bit === 8) e.start()
      if (bit === 16) e.brake()
      return true
    },
    step() {
      if (get('phase') !== 1) return false
      e.nightTick(dt)
      api.ticks++
      return true
    },
    reset() {
      over = false
      run.cancel()
      shop.close()
      e.openNight(run.seed)
      begin()
    },
    // Called once when an hour ends or the third mistake is made.
    end(refresh) {
      if (over) return
      const home = get('nightHome'),
        lost = get('phase') === -1
      if (lost || (daily && get('nightHour') === dailyHours)) {
        over = true
        run.finish(daily ? get('score') : home, {
          title: daily && !lost && !get('misses') ? 'A perfect night' : '',
          note:
            'Hour ' +
            get('nightHour') +
            ' · ' +
            home +
            ' trains home' +
            (lost ? ' · three wrong turns.' : '.'),
          wait: lost ? 900 : 1300,
        })
        return
      }
      over = true
      if (get('nightHour') >= 5) passport.report('rail', 'feat', { id: 'latehour' })
      const go = () => {
        over = false
        begin()
        refresh()
        e.start()
      }
      if (daily) setTimeout(go, 1500)
      else setTimeout(() => offer(go), 1100)
    },
  }
  function begin() {
    e.nextHour()
    api.ticks = 0
    const [title, text] = twists[get('nightTwist')]
    sign.innerHTML = '<small></small><b></b><span></span>'
    sign.children[0].textContent = 'Hour ' + get('nightHour') + (daily ? ' / ' + dailyHours : '')
    sign.children[1].textContent = title
    sign.children[2].textContent = text
    sign.classList.remove('gone')
    clearTimeout(signTimer)
    signTimer = setTimeout(() => sign.classList.add('gone'), 3600)
  }
  function offer(go) {
    e.nightBreak()
    tones.play('win')
    shop.show({
      label: 'Hour ' + get('nightHour') + ' done · ' + get('nightHome') + ' trains home',
      title: 'Pick one for the next hour',
      cards: [0, 1, 2].map(i => [art[a.nightChoice[i]], ...perks[a.nightChoice[i]]]),
      pick(i) {
        if (!e.nightTake(i)) return false
        go()
      },
    })
  }
  return api
}
